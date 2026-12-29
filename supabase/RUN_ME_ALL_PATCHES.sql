-- ═══════════════════════════════════════════════════════
-- SmartBiz — ALL PATCHES IN ONE FILE (06 → 13, correct order)
-- Safe to run more than once. Run this ONE file in Supabase → SQL Editor.
-- ═══════════════════════════════════════════════════════


-- ################ 06_admin_edit_delete.sql ################
-- ═══════════════════════════════════════════════════════
-- SmartBiz — PATCH 06  (run AFTER 05)
--  • Super Admin: edit restaurant info
--  • Super Admin: secure delete restaurant (+ audit log)
--  • admin_list_tenants now also returns address
-- ═══════════════════════════════════════════════════════

ALTER TABLE tenants ADD COLUMN IF NOT EXISTS features JSONB DEFAULT '{}'::jsonb;

-- 1. Audit log (no direct access; written only by functions)
CREATE TABLE IF NOT EXISTS admin_audit_log (
  id               BIGSERIAL PRIMARY KEY,
  admin_auth_id    UUID,
  action           TEXT NOT NULL,
  target_tenant_id UUID,
  snapshot         JSONB,
  created_at       TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE admin_audit_log ENABLE ROW LEVEL SECURITY;

-- 2. List (adds address)
CREATE OR REPLACE FUNCTION admin_list_tenants()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', t.id, 'name', t.name, 'slug', t.slug, 'plan', t.plan, 'active', t.active,
      'phone', t.phone, 'email', t.email, 'address', t.address, 'logo_url', t.logo_url,
      'features', t.features, 'created_at', t.created_at,
      'staff_count',  (SELECT count(*) FROM staff  s WHERE s.tenant_id = t.id),
      'orders_count', (SELECT count(*) FROM orders o WHERE o.tenant_id = t.id),
      'last_order_at',(SELECT max(created_at) FROM orders o WHERE o.tenant_id = t.id)
    ) ORDER BY t.created_at DESC) FROM tenants t), '[]'::jsonb);
END $$;

-- 3. Edit info
CREATE OR REPLACE FUNCTION admin_update_tenant_info(
  p_id UUID, p_name TEXT, p_slug TEXT, p_email TEXT, p_phone TEXT, p_address TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_slug TEXT;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF length(trim(COALESCE(p_name,''))) < 2 THEN RAISE EXCEPTION 'Restaurant name required'; END IF;

  v_slug := trim(both '-' from regexp_replace(lower(trim(COALESCE(p_slug,''))), '[^a-z0-9]+', '-', 'g'));
  IF v_slug = '' THEN RAISE EXCEPTION 'Short ID required'; END IF;
  IF EXISTS (SELECT 1 FROM tenants WHERE slug = v_slug AND id <> p_id) THEN
    RAISE EXCEPTION 'Short ID "%" already taken', v_slug;
  END IF;

  UPDATE tenants SET
    name    = trim(p_name),
    slug    = v_slug,
    email   = NULLIF(trim(COALESCE(p_email,'')), ''),
    phone   = NULLIF(trim(COALESCE(p_phone,'')), ''),
    address = NULLIF(trim(COALESCE(p_address,'')), '')
  WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Restaurant not found'; END IF;

  INSERT INTO admin_audit_log (admin_auth_id, action, target_tenant_id, snapshot)
  VALUES (auth.uid(), 'edit_tenant', p_id,
          jsonb_build_object('name', p_name, 'slug', v_slug, 'email', p_email, 'phone', p_phone, 'address', p_address));
END $$;

-- 4. Secure delete
--    server rules: platform admin only · tenant must be suspended · slug must match
--    · cannot delete the admin's own restaurant · snapshot saved to audit log
CREATE OR REPLACE FUNCTION admin_delete_tenant(p_id UUID, p_confirm_slug TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t       tenants%ROWTYPE;
  r       RECORD;
  pass    INT := 0;
  left_n  INT;
  did     BOOLEAN;
  snap    JSONB;
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;

  SELECT * INTO t FROM tenants WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Restaurant not found'; END IF;
  IF t.active THEN RAISE EXCEPTION 'Suspend the restaurant (and save) before deleting'; END IF;
  IF lower(trim(COALESCE(p_confirm_slug,''))) <> lower(t.slug) THEN
    RAISE EXCEPTION 'Short ID does not match';
  END IF;
  IF EXISTS (SELECT 1 FROM staff WHERE auth_id = auth.uid() AND tenant_id = p_id) THEN
    RAISE EXCEPTION 'You cannot delete your own restaurant';
  END IF;

  snap := jsonb_build_object(
    'tenant', to_jsonb(t),
    'staff_count',  (SELECT count(*) FROM staff  WHERE tenant_id = p_id),
    'orders_count', (SELECT count(*) FROM orders WHERE tenant_id = p_id)
  );
  INSERT INTO admin_audit_log (admin_auth_id, action, target_tenant_id, snapshot)
  VALUES (auth.uid(), 'delete_tenant', p_id, snap);

  -- Delete child rows of every table that has tenant_id.
  -- Repeats passes so FK ordering resolves itself (a failed delete is retried next pass).
  LOOP
    pass := pass + 1; did := FALSE; left_n := 0;
    FOR r IN
      SELECT c.table_name
      FROM information_schema.columns c
      JOIN information_schema.tables  x ON x.table_schema = c.table_schema AND x.table_name = c.table_name
      WHERE c.table_schema = 'public' AND c.column_name = 'tenant_id'
        AND x.table_type = 'BASE TABLE' AND c.table_name <> 'tenants'
    LOOP
      BEGIN
        EXECUTE format('DELETE FROM public.%I WHERE tenant_id = $1', r.table_name) USING p_id;
        did := TRUE;
      EXCEPTION WHEN foreign_key_violation THEN
        left_n := left_n + 1;
      END;
    END LOOP;
    EXIT WHEN left_n = 0 OR pass >= 8;
  END LOOP;

  DELETE FROM tenants WHERE id = p_id;

  RETURN jsonb_build_object('deleted', p_id, 'slug', t.slug);
END $$;

GRANT EXECUTE ON FUNCTION admin_list_tenants(),
  admin_update_tenant_info(UUID,TEXT,TEXT,TEXT,TEXT,TEXT),
  admin_delete_tenant(UUID,TEXT) TO authenticated;


-- ################ 07_menu_extras.sql ################
-- ═══════════════════════════════════════════════════════
-- SmartBiz — PATCH 07  (run any time after 02)
--  Menu extras: badge (Best Seller…), calories, Sinhala name/description
--  (get_qr_menu already returns all item columns, no change needed)
-- ═══════════════════════════════════════════════════════
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS badge          TEXT;
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS calories       INT;
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS name_si        TEXT;
ALTER TABLE menu_items ADD COLUMN IF NOT EXISTS description_si TEXT;


-- ################ 08_fix_tenant_rls.sql ################
-- ═══════════════════════════════════════════════════════
-- SmartBiz — PATCH 08  (safe to run any time, any number of times)
-- 1) Fixes tenant-isolation (RLS) policies
--    Bug: schema.sql tried to add a tenant_id policy to order_item_modifiers
--    (no tenant_id column) → block failed → modifier_groups, modifiers, voids,
--    cash_shifts, cash_movements, split_bills had RLS ON but NO policy.
-- 2) Role-based protection in the DATABASE (not only the UI):
--    only owner/manager can change staff, menu, categories, modifiers.
-- ═══════════════════════════════════════════════════════

-- role of the current user inside their own restaurant
CREATE OR REPLACE FUNCTION my_role()
RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT role FROM staff WHERE auth_id = auth.uid() AND tenant_id = get_tenant_id() LIMIT 1;
$$;
GRANT EXECUTE ON FUNCTION my_role() TO authenticated;

-- 1. Open tables: any staff of the restaurant (tenant isolation only)
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'rooms','restaurant_tables','customers','reservations','orders','order_items','bills',
    'inventory_items','inventory_log','sync_queue','voids','cash_shifts','cash_movements','split_bills']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_tenant_policy" ON %I', tbl, tbl);
    EXECUTE format('CREATE POLICY "%s_tenant_policy" ON %I
                    USING (tenant_id = get_tenant_id())
                    WITH CHECK (tenant_id = get_tenant_id())', tbl, tbl);
  END LOOP;
END $$;

-- 2. Protected tables: everyone in the restaurant can READ, only owner/manager can WRITE
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['staff','menu_categories','menu_items','modifier_groups','modifiers']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_tenant_policy" ON %I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_read" ON %I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS "%s_write" ON %I', tbl, tbl);
    EXECUTE format('CREATE POLICY "%s_read" ON %I FOR SELECT USING (tenant_id = get_tenant_id())', tbl, tbl);
    EXECUTE format('CREATE POLICY "%s_write" ON %I FOR ALL
                    USING      (tenant_id = get_tenant_id() AND my_role() IN (''owner'',''manager''))
                    WITH CHECK (tenant_id = get_tenant_id() AND my_role() IN (''owner'',''manager''))', tbl, tbl);
  END LOOP;
END $$;

-- 3. menu_item_modifier_groups (no tenant_id) → via menu_items
ALTER TABLE menu_item_modifier_groups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "mimgs_policy" ON menu_item_modifier_groups;
DROP POLICY IF EXISTS "mimgs_read"   ON menu_item_modifier_groups;
DROP POLICY IF EXISTS "mimgs_write"  ON menu_item_modifier_groups;
CREATE POLICY "mimgs_read" ON menu_item_modifier_groups FOR SELECT
  USING (menu_item_id IN (SELECT id FROM menu_items WHERE tenant_id = get_tenant_id()));
CREATE POLICY "mimgs_write" ON menu_item_modifier_groups FOR ALL
  USING      (my_role() IN ('owner','manager') AND menu_item_id IN (SELECT id FROM menu_items WHERE tenant_id = get_tenant_id()))
  WITH CHECK (my_role() IN ('owner','manager') AND menu_item_id IN (SELECT id FROM menu_items WHERE tenant_id = get_tenant_id()));

-- 4. order_item_modifiers (no tenant_id) → via order_items
ALTER TABLE order_item_modifiers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "order_item_modifiers_tenant_policy" ON order_item_modifiers;
DROP POLICY IF EXISTS "oim_policy" ON order_item_modifiers;
CREATE POLICY "oim_policy" ON order_item_modifiers
  USING      (order_item_id IN (SELECT id FROM order_items WHERE tenant_id = get_tenant_id()))
  WITH CHECK (order_item_id IN (SELECT id FROM order_items WHERE tenant_id = get_tenant_id()));


-- ################ 09_subscription_and_logins.sql ################
-- ═══════════════════════════════════════════════════════
-- SmartBiz — PATCH 09  (run AFTER 06 and 08; safe to re-run)
--  A. Subscription: paid-until date, monthly fee, grace days, AUTO-LOCK
--  B. Staff logins: created by Super Admin (or by the owner IF Super Admin allows it)
--  C. Self-registration of new restaurants is closed (Super Admin only)
--  D. Disabled staff cannot use the system
-- ═══════════════════════════════════════════════════════

-- A1. billing table (no direct access; only via functions below)
CREATE TABLE IF NOT EXISTS tenant_billing (
  tenant_id          UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  paid_until         DATE,                       -- NULL = no billing rule (never locks)
  monthly_fee        NUMERIC(10,2) DEFAULT 0,
  grace_days         INT DEFAULT 3,
  allow_staff_logins BOOLEAN DEFAULT false,      -- may the OWNER create staff logins?
  notes              TEXT,
  updated_at         TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE tenant_billing ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION lk_today() RETURNS DATE LANGUAGE sql STABLE AS $$
  SELECT (now() AT TIME ZONE 'Asia/Colombo')::date;
$$;

-- locked = paid_until + grace days has passed
CREATE OR REPLACE FUNCTION tenant_is_locked(p_tid UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE((SELECT b.paid_until IS NOT NULL AND lk_today() > b.paid_until + COALESCE(b.grace_days, 3)
                   FROM tenant_billing b WHERE b.tenant_id = p_tid), false);
$$;

-- tenant of the current user — NULL when the restaurant is locked or the staff member is disabled
CREATE OR REPLACE FUNCTION get_tenant_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.tenant_id FROM staff s
  WHERE s.auth_id = auth.uid() AND s.active IS NOT FALSE AND NOT tenant_is_locked(s.tenant_id)
  LIMIT 1;
$$;

-- A2. what the app needs to know about the current user's subscription
CREATE OR REPLACE FUNCTION my_subscription()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE s staff; t tenants; b tenant_billing; dl INT; lk BOOLEAN;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO s FROM staff WHERE auth_id = auth.uid() LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('has_restaurant', false); END IF;
  SELECT * INTO t FROM tenants WHERE id = s.tenant_id;
  SELECT * INTO b FROM tenant_billing WHERE tenant_id = s.tenant_id;
  dl := CASE WHEN b.paid_until IS NULL THEN NULL ELSE (b.paid_until - lk_today()) END;
  lk := b.paid_until IS NOT NULL AND lk_today() > b.paid_until + COALESCE(b.grace_days, 3);
  RETURN jsonb_build_object(
    'has_restaurant', true, 'name', t.name, 'role', s.role,
    'staff_active', COALESCE(s.active, true),
    'paid_until', b.paid_until, 'days_left', dl,
    'monthly_fee', COALESCE(b.monthly_fee, 0), 'grace_days', COALESCE(b.grace_days, 3),
    'locked', COALESCE(lk, false),
    'allow_staff_logins', COALESCE(b.allow_staff_logins, false));
END $$;
GRANT EXECUTE ON FUNCTION my_subscription() TO authenticated;

-- A3. QR menu / QR orders stop working for a locked restaurant
CREATE OR REPLACE FUNCTION get_qr_menu(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t restaurant_tables; ten tenants;
BEGIN
  SELECT * INTO t FROM restaurant_tables WHERE qr_code = p_token LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO ten FROM tenants WHERE id = t.tenant_id AND active AND NOT tenant_is_locked(t.tenant_id);
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'table', to_jsonb(t),
    'tenant', jsonb_build_object('id',ten.id,'name',ten.name,'currency',ten.currency,
              'service_charge',ten.service_charge,'tax_rate',ten.tax_rate,'logo_url',ten.logo_url),
    'categories', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.sort_order)
                  FROM menu_categories c WHERE c.tenant_id = t.tenant_id AND c.active), '[]'::jsonb),
    'items', COALESCE((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.sort_order)
                  FROM menu_items i WHERE i.tenant_id = t.tenant_id AND i.is_available), '[]'::jsonb)
  );
END $$;

CREATE OR REPLACE FUNCTION place_qr_order(p_token TEXT, p_guest TEXT, p_items JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t restaurant_tables; ten tenants; o_id UUID; o_no TEXT;
        sub NUMERIC := 0; sc NUMERIC; tx NUMERIC; it JSONB; mi menu_items; q INT;
BEGIN
  SELECT * INTO t FROM restaurant_tables WHERE qr_code = p_token LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid QR'; END IF;
  SELECT * INTO ten FROM tenants WHERE id = t.tenant_id AND active AND NOT tenant_is_locked(t.tenant_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'Inactive tenant'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Empty order'; END IF;

  INSERT INTO orders (tenant_id, order_number, type, table_id, status, guest_count, notes, subtotal, service_charge, tax, total)
  VALUES (t.tenant_id, '', 'dine_in', t.id, 'pending', 1,
          CASE WHEN COALESCE(p_guest,'') <> '' THEN 'Guest: ' || left(p_guest,60) ELSE '' END, 0,0,0,0)
  RETURNING id, order_number INTO o_id, o_no;

  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    q := LEAST(GREATEST(COALESCE((it->>'qty')::INT,1),1),50);
    SELECT * INTO mi FROM menu_items
      WHERE id = (it->>'id')::UUID AND tenant_id = t.tenant_id AND is_available;
    IF FOUND THEN
      INSERT INTO order_items (tenant_id, order_id, menu_item_id, name, price, quantity, notes, status)
      VALUES (t.tenant_id, o_id, mi.id, mi.name, mi.price, q, NULLIF(left(COALESCE(it->>'note',''),200),''), 'pending');
      sub := sub + mi.price * q;
    END IF;
  END LOOP;
  IF sub = 0 THEN RAISE EXCEPTION 'No valid items'; END IF;

  sc := sub * COALESCE(ten.service_charge,0) / 100;
  tx := (sub + sc) * COALESCE(ten.tax_rate,0) / 100;
  UPDATE orders SET subtotal = sub, service_charge = sc, tax = tx, total = sub + sc + tx, status = 'confirmed'
   WHERE id = o_id;
  UPDATE restaurant_tables SET status = 'occupied' WHERE id = t.id AND status = 'available';
  RETURN jsonb_build_object('order_id', o_id, 'order_number', o_no, 'total', sub + sc + tx);
END $$;
GRANT EXECUTE ON FUNCTION get_qr_menu(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION place_qr_order(TEXT, TEXT, JSONB) TO anon, authenticated;

-- A4. Super Admin: list (superset of patch 06 + billing)
CREATE OR REPLACE FUNCTION admin_list_tenants()
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', t.id, 'name', t.name, 'slug', t.slug, 'plan', t.plan, 'active', t.active,
      'phone', t.phone, 'email', t.email, 'address', t.address, 'logo_url', t.logo_url,
      'features', t.features, 'created_at', t.created_at,
      'staff_count',  (SELECT count(*) FROM staff  s WHERE s.tenant_id = t.id),
      'orders_count', (SELECT count(*) FROM orders o WHERE o.tenant_id = t.id),
      'last_order_at',(SELECT max(created_at) FROM orders o WHERE o.tenant_id = t.id),
      'paid_until', b.paid_until, 'monthly_fee', COALESCE(b.monthly_fee, 0),
      'grace_days', COALESCE(b.grace_days, 3), 'allow_staff_logins', COALESCE(b.allow_staff_logins, false),
      'billing_notes', b.notes,
      'days_left', CASE WHEN b.paid_until IS NULL THEN NULL ELSE (b.paid_until - lk_today()) END,
      'locked', COALESCE(b.paid_until IS NOT NULL AND lk_today() > b.paid_until + COALESCE(b.grace_days, 3), false)
    ) ORDER BY t.created_at DESC)
    FROM tenants t LEFT JOIN tenant_billing b ON b.tenant_id = t.id), '[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION admin_set_billing(
  p_id UUID, p_paid_until DATE, p_monthly_fee NUMERIC, p_grace INT, p_allow BOOLEAN, p_notes TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF NOT EXISTS (SELECT 1 FROM tenants WHERE id = p_id) THEN RAISE EXCEPTION 'Restaurant not found'; END IF;
  INSERT INTO tenant_billing (tenant_id, paid_until, monthly_fee, grace_days, allow_staff_logins, notes, updated_at)
  VALUES (p_id, p_paid_until, COALESCE(p_monthly_fee, 0), GREATEST(COALESCE(p_grace, 3), 0), COALESCE(p_allow, false),
          NULLIF(trim(COALESCE(p_notes, '')), ''), now())
  ON CONFLICT (tenant_id) DO UPDATE SET
    paid_until = EXCLUDED.paid_until, monthly_fee = EXCLUDED.monthly_fee, grace_days = EXCLUDED.grace_days,
    allow_staff_logins = EXCLUDED.allow_staff_logins, notes = EXCLUDED.notes, updated_at = now();
  INSERT INTO admin_audit_log (admin_auth_id, action, target_tenant_id, snapshot)
  VALUES (auth.uid(), 'set_billing', p_id,
          jsonb_build_object('paid_until', p_paid_until, 'monthly_fee', p_monthly_fee, 'grace_days', p_grace, 'allow_staff_logins', p_allow));
END $$;

-- B1. Super Admin: staff list of one restaurant
CREATE OR REPLACE FUNCTION admin_list_staff(p_tenant UUID)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', s.id, 'name', s.name, 'email', s.email, 'role', s.role,
      'active', COALESCE(s.active, true), 'has_login', s.auth_id IS NOT NULL
    ) ORDER BY s.role, s.name) FROM staff s WHERE s.tenant_id = p_tenant), '[]'::jsonb);
END $$;

-- B2. Create a staff LOGIN (the auth user is created by the app with a temporary client,
--     this function links it to the restaurant). Allowed: Super Admin, or the OWNER when
--     Super Admin switched "allow staff logins" ON for that restaurant.
CREATE OR REPLACE FUNCTION create_staff_login(
  p_tenant_id UUID, p_user_id UUID, p_name TEXT, p_email TEXT, p_role TEXT, p_phone TEXT DEFAULT NULL)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ok BOOLEAN := false; u auth.users%ROWTYPE; v_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not logged in'; END IF;
  IF p_role NOT IN ('owner','manager','cashier','waiter','kitchen','receptionist') THEN RAISE EXCEPTION 'Bad role'; END IF;
  IF length(trim(COALESCE(p_name,''))) < 2 THEN RAISE EXCEPTION 'Name required'; END IF;

  IF is_platform_admin() THEN
    ok := true;
  ELSE
    ok := EXISTS (SELECT 1 FROM staff s JOIN tenant_billing b ON b.tenant_id = s.tenant_id
                  WHERE s.auth_id = auth.uid() AND s.tenant_id = p_tenant_id
                    AND s.role = 'owner' AND COALESCE(s.active, true) AND b.allow_staff_logins);
    IF ok AND p_role = 'owner' THEN RAISE EXCEPTION 'Only SmartBiz admin can create owner logins'; END IF;
  END IF;
  IF NOT ok THEN RAISE EXCEPTION 'Not allowed to create logins. Contact SmartBiz.'; END IF;

  IF NOT EXISTS (SELECT 1 FROM tenants WHERE id = p_tenant_id) THEN RAISE EXCEPTION 'Restaurant not found'; END IF;
  SELECT * INTO u FROM auth.users WHERE id = p_user_id;
  IF NOT FOUND OR lower(u.email) <> lower(trim(p_email)) THEN RAISE EXCEPTION 'Login user not found'; END IF;
  IF u.created_at < now() - interval '15 minutes' THEN RAISE EXCEPTION 'This account is not new'; END IF;
  IF EXISTS (SELECT 1 FROM staff WHERE auth_id = p_user_id) THEN RAISE EXCEPTION 'This login already belongs to a restaurant'; END IF;

  INSERT INTO staff (tenant_id, auth_id, name, email, phone, role)
  VALUES (p_tenant_id, p_user_id, trim(p_name), lower(trim(p_email)), NULLIF(trim(COALESCE(p_phone,'')),''), p_role)
  RETURNING id INTO v_id;

  INSERT INTO admin_audit_log (admin_auth_id, action, target_tenant_id, snapshot)
  VALUES (auth.uid(), 'create_staff_login', p_tenant_id, jsonb_build_object('email', lower(trim(p_email)), 'role', p_role));
  RETURN v_id;
END $$;

-- C. Only Super Admin can open a new restaurant
CREATE OR REPLACE FUNCTION register_restaurant(
  p_name TEXT, p_slug TEXT, p_owner_name TEXT, p_phone TEXT DEFAULT NULL, p_address TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_slug TEXT; v_tid UUID; v_email TEXT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not logged in'; END IF;
  IF NOT is_platform_admin() THEN
    RAISE EXCEPTION 'New restaurants are created by SmartBiz only. Contact info.smartbizsoftwares@gmail.com';
  END IF;
  IF EXISTS (SELECT 1 FROM staff WHERE auth_id = auth.uid()) THEN RAISE EXCEPTION 'This account already belongs to a restaurant'; END IF;
  IF length(trim(COALESCE(p_name,''))) < 2 THEN RAISE EXCEPTION 'Restaurant name required'; END IF;

  v_slug := regexp_replace(lower(trim(COALESCE(NULLIF(p_slug,''), p_name))), '[^a-z0-9]+', '-', 'g');
  v_slug := trim(both '-' from v_slug);
  IF v_slug = '' THEN v_slug := 'restaurant-' || substr(md5(random()::text),1,6); END IF;
  IF EXISTS (SELECT 1 FROM tenants WHERE slug = v_slug) THEN RAISE EXCEPTION 'Slug "%" already taken', v_slug; END IF;

  SELECT email INTO v_email FROM auth.users WHERE id = auth.uid();
  INSERT INTO tenants (name, slug, phone, address, email, currency, service_charge, tax_rate, plan)
  VALUES (trim(p_name), v_slug, p_phone, p_address, v_email, 'LKR', 10, 0, 'free')
  RETURNING id INTO v_tid;
  INSERT INTO staff (tenant_id, auth_id, name, email, role)
  VALUES (v_tid, auth.uid(), COALESCE(NULLIF(trim(p_owner_name),''), 'Owner'), v_email, 'owner');
  RETURN jsonb_build_object('tenant_id', v_tid, 'slug', v_slug);
END $$;

GRANT EXECUTE ON FUNCTION lk_today(), tenant_is_locked(UUID), get_tenant_id(),
  admin_list_tenants(), admin_set_billing(UUID,DATE,NUMERIC,INT,BOOLEAN,TEXT),
  admin_list_staff(UUID), create_staff_login(UUID,UUID,TEXT,TEXT,TEXT,TEXT),
  register_restaurant(TEXT,TEXT,TEXT,TEXT,TEXT) TO authenticated;


-- ################ 10_kot_vat_inventory_payments.sql ################
-- ═══════════════════════════════════════════════════════
-- SmartBiz — PATCH 10  (run AFTER 08; safe to re-run)
--  1. Kitchen / Bar order tickets (KOT) — station per menu category
--  2. VAT on/off per restaurant (+ VAT number, prices incl. VAT)
--  3. Inventory modes: off | simple | recipe | issue-to-kitchen  (+ recipes)
--  4. Payments: tip, payment references, more methods, payment QR image
-- ═══════════════════════════════════════════════════════

-- 1. KOT ─────────────────────────────────────────────
ALTER TABLE menu_categories ADD COLUMN IF NOT EXISTS station TEXT DEFAULT 'kitchen';   -- kitchen | bar | none
ALTER TABLE order_items     ADD COLUMN IF NOT EXISTS kot_printed_at TIMESTAMPTZ;
-- items that already exist must never be printed again
UPDATE order_items SET kot_printed_at = now() WHERE kot_printed_at IS NULL;

-- 2. VAT ─────────────────────────────────────────────
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS vat_enabled        BOOLEAN DEFAULT false;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS vat_number         TEXT;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS prices_include_vat BOOLEAN DEFAULT false;

-- 3. Inventory ───────────────────────────────────────
ALTER TABLE tenants         ADD COLUMN IF NOT EXISTS inventory_mode   TEXT DEFAULT 'simple';   -- off | simple | recipe | issue
ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS kitchen_quantity NUMERIC(10,3) DEFAULT 0;

CREATE TABLE IF NOT EXISTS recipe_lines (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id         UUID REFERENCES tenants(id) ON DELETE CASCADE,
  menu_item_id      UUID REFERENCES menu_items(id) ON DELETE CASCADE,
  inventory_item_id UUID REFERENCES inventory_items(id) ON DELETE CASCADE,
  quantity          NUMERIC(12,4) NOT NULL DEFAULT 0,      -- per 1 portion, in the inventory item's unit
  created_at        TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS recipe_lines_menu_item_idx ON recipe_lines(menu_item_id);
ALTER TABLE recipe_lines ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "recipe_lines_read"  ON recipe_lines;
DROP POLICY IF EXISTS "recipe_lines_write" ON recipe_lines;
CREATE POLICY "recipe_lines_read" ON recipe_lines FOR SELECT USING (tenant_id = get_tenant_id());
CREATE POLICY "recipe_lines_write" ON recipe_lines FOR ALL
  USING      (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager'))
  WITH CHECK (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager'));

-- stock movement types: add issue / return / waste / sale
DO $$ DECLARE c RECORD; BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'inventory_log'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%type%'
  LOOP EXECUTE format('ALTER TABLE inventory_log DROP CONSTRAINT %I', c.conname); END LOOP;
END $$;
ALTER TABLE inventory_log ADD CONSTRAINT inventory_log_type_check
  CHECK (type IN ('in','out','adjustment','issue','return','waste','sale'));

-- 4. Payments ────────────────────────────────────────
ALTER TABLE bills   ADD COLUMN IF NOT EXISTS tip      NUMERIC(10,2) DEFAULT 0;
ALTER TABLE bills   ADD COLUMN IF NOT EXISTS payments JSONB;                 -- [{method, amount, ref, cash_given, change}]
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS pay_qr_url TEXT;                -- LankaQR / wallet QR image shown at payment

DO $$ DECLARE c RECORD; BEGIN
  FOR c IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'bills'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%payment_method%'
  LOOP EXECUTE format('ALTER TABLE bills DROP CONSTRAINT %I', c.conname); END LOOP;
END $$;
ALTER TABLE bills ADD CONSTRAINT bills_payment_method_check
  CHECK (payment_method IN ('cash','card','mobile','split','qr','bank'));


-- ################ 11_order_accept.sql ################
-- ═══════════════════════════════════════════════════════
-- SmartBiz — PATCH 11  (run AFTER 10; safe to re-run)
--  Order acceptance:  tenants.order_accept_mode
--     'auto'    → every order (waiter / QR) goes straight to Kitchen / Bar
--     'cashier' → new orders wait on the CASHIER screen (with a reminder tone);
--                 after Accept they go to Kitchen / Bar displays and order tickets
--  Orders entered by the cashier / owner / manager themselves are accepted automatically.
-- ═══════════════════════════════════════════════════════
ALTER TABLE tenants     ADD COLUMN IF NOT EXISTS order_accept_mode TEXT DEFAULT 'auto';
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS accepted_at TIMESTAMPTZ;
-- everything that already exists counts as accepted
UPDATE order_items SET accepted_at = COALESCE(created_at, now()) WHERE accepted_at IS NULL;

CREATE OR REPLACE FUNCTION order_items_accept_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.accepted_at IS NULL THEN
      SELECT order_accept_mode INTO m FROM tenants WHERE id = NEW.tenant_id;
      IF COALESCE(m, 'auto') <> 'cashier' THEN NEW.accepted_at := now(); END IF;
    END IF;
  ELSE
    -- a stale offline copy must never "un-accept" or "un-print" an item
    IF OLD.accepted_at    IS NOT NULL AND NEW.accepted_at    IS NULL THEN NEW.accepted_at    := OLD.accepted_at;    END IF;
    IF OLD.kot_printed_at IS NOT NULL AND NEW.kot_printed_at IS NULL THEN NEW.kot_printed_at := OLD.kot_printed_at; END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_order_items_accept ON order_items;
CREATE TRIGGER trg_order_items_accept BEFORE INSERT OR UPDATE ON order_items
  FOR EACH ROW EXECUTE FUNCTION order_items_accept_guard();

-- QR menu / QR order (same as patch 09 + VAT-aware tax + accept mode for the guest screen)
CREATE OR REPLACE FUNCTION get_qr_menu(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t restaurant_tables; ten tenants;
BEGIN
  SELECT * INTO t FROM restaurant_tables WHERE qr_code = p_token LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO ten FROM tenants WHERE id = t.tenant_id AND active AND NOT tenant_is_locked(t.tenant_id);
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'table', to_jsonb(t),
    'tenant', jsonb_build_object('id',ten.id,'name',ten.name,'currency',ten.currency,
              'service_charge',ten.service_charge,'tax_rate',ten.tax_rate,'logo_url',ten.logo_url,
              'vat_enabled',COALESCE(ten.vat_enabled,false),'order_accept_mode',COALESCE(ten.order_accept_mode,'auto')),
    'categories', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.sort_order)
                  FROM menu_categories c WHERE c.tenant_id = t.tenant_id AND c.active), '[]'::jsonb),
    'items', COALESCE((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.sort_order)
                  FROM menu_items i WHERE i.tenant_id = t.tenant_id AND i.is_available), '[]'::jsonb)
  );
END $$;

CREATE OR REPLACE FUNCTION place_qr_order(p_token TEXT, p_guest TEXT, p_items JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t restaurant_tables; ten tenants; o_id UUID; o_no TEXT;
        sub NUMERIC := 0; sc NUMERIC; tx NUMERIC; it JSONB; mi menu_items; q INT;
BEGIN
  SELECT * INTO t FROM restaurant_tables WHERE qr_code = p_token LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid QR'; END IF;
  SELECT * INTO ten FROM tenants WHERE id = t.tenant_id AND active AND NOT tenant_is_locked(t.tenant_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'Inactive tenant'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Empty order'; END IF;

  INSERT INTO orders (tenant_id, order_number, type, table_id, status, guest_count, notes, subtotal, service_charge, tax, total)
  VALUES (t.tenant_id, '', 'dine_in', t.id, 'pending', 1,
          CASE WHEN COALESCE(p_guest,'') <> '' THEN 'Guest: ' || left(p_guest,60) ELSE '' END, 0,0,0,0)
  RETURNING id, order_number INTO o_id, o_no;

  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    q := LEAST(GREATEST(COALESCE((it->>'qty')::INT,1),1),50);
    SELECT * INTO mi FROM menu_items
      WHERE id = (it->>'id')::UUID AND tenant_id = t.tenant_id AND is_available;
    IF FOUND THEN
      INSERT INTO order_items (tenant_id, order_id, menu_item_id, name, price, quantity, notes, status)
      VALUES (t.tenant_id, o_id, mi.id, mi.name, mi.price, q, NULLIF(left(COALESCE(it->>'note',''),200),''), 'pending');
      sub := sub + mi.price * q;
    END IF;
  END LOOP;
  IF sub = 0 THEN RAISE EXCEPTION 'No valid items'; END IF;

  sc := sub * COALESCE(ten.service_charge,0) / 100;
  tx := CASE WHEN COALESCE(ten.vat_enabled,false) AND NOT COALESCE(ten.prices_include_vat,false)
             THEN (sub + sc) * COALESCE(ten.tax_rate,0) / 100 ELSE 0 END;
  UPDATE orders SET subtotal = sub, service_charge = sc, tax = tx, total = sub + sc + tx, status = 'confirmed'
   WHERE id = o_id;
  UPDATE restaurant_tables SET status = 'occupied' WHERE id = t.id AND status = 'available';
  RETURN jsonb_build_object('order_id', o_id, 'order_number', o_no, 'total', sub + sc + tx);
END $$;

GRANT EXECUTE ON FUNCTION get_qr_menu(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION place_qr_order(TEXT, TEXT, JSONB) TO anon, authenticated;


-- ################ 13_security.sql ################
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS idle_logout_minutes INT DEFAULT 15;


-- ################################################################################
-- PATCH 14 — scalable settings: Kitchen/Bar screen mode, KDS timers, business type,
--            tourist currencies, extra levies (TDL / SSCL …).   Safe to re-run.
-- ################################################################################
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS kds_kitchen_touch BOOLEAN DEFAULT true;   -- false = Kitchen screen is view-only (cashier updates status)
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS kds_bar_touch     BOOLEAN DEFAULT true;   -- false = Bar screen is view-only
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS kds_warn_min      INT     DEFAULT 10;     -- ticket turns orange after N minutes
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS kds_urgent_min    INT     DEFAULT 20;     -- ticket turns red after N minutes
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS business_type     TEXT    DEFAULT 'restaurant';
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS display_currencies JSONB  DEFAULT '[]'::jsonb;  -- [{"code":"USD","rate":300}]  rate = LKR per 1 unit
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS extra_levies      JSONB   DEFAULT '[]'::jsonb;  -- [{"name":"TDL","rate":1,"compound":true}]
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS currencies_updated_at TIMESTAMPTZ;


-- ################################################################################
-- PATCH 15 — Online ordering (pickup / delivery) — public page /order/<slug>, tracking /track/<token>.   Safe to re-run.
--            Payment choices: cash, or card machine at the door (online card payment = later, needs a gateway account)
-- ################################################################################
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS online_enabled      BOOLEAN       DEFAULT false;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS online_pickup       BOOLEAN       DEFAULT true;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS online_delivery     BOOLEAN       DEFAULT true;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS online_delivery_fee NUMERIC(10,2) DEFAULT 0;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS online_min_order    NUMERIC(10,2) DEFAULT 0;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS online_prep_min     INT           DEFAULT 30;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS online_card_ok      BOOLEAN       DEFAULT true;   -- card machine at pickup / delivery

ALTER TABLE orders ADD COLUMN IF NOT EXISTS source           TEXT DEFAULT 'pos';   -- pos | qr | online
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_name    TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_phone   TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_address TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_fee     NUMERIC(10,2) DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_pref     TEXT;                 -- cash | card_on_delivery
ALTER TABLE orders ADD COLUMN IF NOT EXISTS track_token      TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS orders_track_token_idx ON orders(track_token) WHERE track_token IS NOT NULL;

-- the module is only live when Super Admin switched "Online Orders" ON for this restaurant AND the owner enabled it in Settings
CREATE OR REPLACE FUNCTION tenant_online_ok(ten tenants)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT ten.active AND COALESCE(ten.online_enabled,false)
     AND COALESCE((ten.features->>'online')::boolean, ten.plan = 'enterprise')   -- key missing → only the top plan has it by default
$$;

CREATE OR REPLACE FUNCTION get_online_menu(p_slug TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ten tenants;
BEGIN
  SELECT * INTO ten FROM tenants WHERE slug = lower(trim(p_slug)) LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF tenant_is_locked(ten.id) OR NOT tenant_online_ok(ten) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'tenant', jsonb_build_object('id',ten.id,'name',ten.name,'currency',ten.currency,'logo_url',ten.logo_url,
              'tax_rate',ten.tax_rate,'vat_enabled',COALESCE(ten.vat_enabled,false),
              'prices_include_vat',COALESCE(ten.prices_include_vat,false),
              'pickup',COALESCE(ten.online_pickup,true),'delivery',COALESCE(ten.online_delivery,true),
              'delivery_fee',COALESCE(ten.online_delivery_fee,0),'min_order',COALESCE(ten.online_min_order,0),
              'prep_min',COALESCE(ten.online_prep_min,30),'card_ok',COALESCE(ten.online_card_ok,true)),
    'categories', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.sort_order)
                  FROM menu_categories c WHERE c.tenant_id = ten.id AND c.active), '[]'::jsonb),
    'items', COALESCE((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.sort_order)
                  FROM menu_items i WHERE i.tenant_id = ten.id AND i.is_available), '[]'::jsonb)
  );
END $$;

CREATE OR REPLACE FUNCTION place_online_order(p_slug TEXT, p_name TEXT, p_phone TEXT, p_type TEXT, p_address TEXT,
                                              p_pay TEXT, p_notes TEXT, p_items JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ten tenants; o_id UUID; o_no TEXT; tok TEXT; sub NUMERIC := 0; tx NUMERIC := 0; fee NUMERIC := 0;
        it JSONB; mi menu_items; q INT; nm TEXT; ph TEXT; recent INT; summary TEXT;
BEGIN
  SELECT * INTO ten FROM tenants WHERE slug = lower(trim(p_slug)) LIMIT 1;
  IF NOT FOUND OR tenant_is_locked(ten.id) OR NOT tenant_online_ok(ten) THEN RAISE EXCEPTION 'Online ordering is not available'; END IF;
  nm := left(trim(COALESCE(p_name,'')), 60);  ph := left(regexp_replace(COALESCE(p_phone,''), '[^0-9+]', '', 'g'), 20);
  IF length(nm) < 2 THEN RAISE EXCEPTION 'Name required'; END IF;
  IF length(ph) < 7 THEN RAISE EXCEPTION 'Phone required'; END IF;
  IF p_type NOT IN ('takeaway','delivery') THEN RAISE EXCEPTION 'Invalid order type'; END IF;
  IF p_type = 'takeaway' AND NOT COALESCE(ten.online_pickup,true)   THEN RAISE EXCEPTION 'Pickup is not available'; END IF;
  IF p_type = 'delivery' AND NOT COALESCE(ten.online_delivery,true) THEN RAISE EXCEPTION 'Delivery is not available'; END IF;
  IF p_type = 'delivery' AND length(trim(COALESCE(p_address,''))) < 5 THEN RAISE EXCEPTION 'Address required'; END IF;
  IF p_pay NOT IN ('cash','card_on_delivery') THEN RAISE EXCEPTION 'Invalid payment'; END IF;
  IF p_pay = 'card_on_delivery' AND NOT COALESCE(ten.online_card_ok,true) THEN RAISE EXCEPTION 'Card payment is not available'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Empty order'; END IF;
  SELECT count(*) INTO recent FROM orders WHERE tenant_id = ten.id AND source = 'online'
     AND customer_phone = ph AND created_at > now() - interval '10 minutes';
  IF recent >= 3 THEN RAISE EXCEPTION 'Too many orders, please wait a few minutes'; END IF;

  tok := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
  summary := 'ONLINE ' || upper(p_type) || ' | ' || nm || ' | ' || ph
          || CASE WHEN p_type = 'delivery' THEN ' | ' || left(trim(p_address), 160) ELSE '' END
          || ' | ' || CASE WHEN p_pay = 'cash' THEN 'CASH' ELSE 'CARD at door' END
          || CASE WHEN COALESCE(p_notes,'') <> '' THEN ' | ' || left(p_notes, 200) ELSE '' END;

  INSERT INTO orders (tenant_id, order_number, type, status, guest_count, notes, subtotal, service_charge, tax, total,
                      source, customer_name, customer_phone, delivery_address, payment_pref, track_token)
  VALUES (ten.id, '', p_type, 'pending', 1, summary, 0,0,0,0,
          'online', nm, ph, CASE WHEN p_type = 'delivery' THEN left(trim(p_address), 250) END, p_pay, tok)
  RETURNING id, order_number INTO o_id, o_no;

  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    q := LEAST(GREATEST(COALESCE((it->>'qty')::INT,1),1),50);
    SELECT * INTO mi FROM menu_items WHERE id = (it->>'id')::UUID AND tenant_id = ten.id AND is_available;
    IF FOUND THEN
      INSERT INTO order_items (tenant_id, order_id, menu_item_id, name, price, quantity, notes, status)
      VALUES (ten.id, o_id, mi.id, mi.name, mi.price, q, NULLIF(left(COALESCE(it->>'note',''),200),''), 'pending');
      sub := sub + mi.price * q;
    END IF;
  END LOOP;
  IF sub = 0 THEN RAISE EXCEPTION 'No valid items'; END IF;
  IF sub < COALESCE(ten.online_min_order,0) THEN RAISE EXCEPTION 'Minimum order is %', ten.online_min_order; END IF;

  fee := CASE WHEN p_type = 'delivery' THEN COALESCE(ten.online_delivery_fee,0) ELSE 0 END;
  tx  := CASE WHEN COALESCE(ten.vat_enabled,false) AND NOT COALESCE(ten.prices_include_vat,false)
              THEN sub * COALESCE(ten.tax_rate,0) / 100 ELSE 0 END;
  UPDATE orders SET subtotal = sub, service_charge = 0, tax = tx, delivery_fee = fee, total = sub + tx + fee, status = 'confirmed'
   WHERE id = o_id;
  RETURN jsonb_build_object('order_id', o_id, 'order_number', o_no, 'token', tok, 'total', sub + tx + fee);
END $$;

CREATE OR REPLACE FUNCTION get_online_order(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders; ten tenants;
BEGIN
  SELECT * INTO o FROM orders WHERE track_token = p_token LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO ten FROM tenants WHERE id = o.tenant_id;
  RETURN jsonb_build_object(
    'order_number', o.order_number, 'status', o.status, 'type', o.type, 'total', o.total, 'delivery_fee', COALESCE(o.delivery_fee,0),
    'payment_pref', o.payment_pref, 'customer_name', o.customer_name, 'created_at', o.created_at,
    'restaurant', ten.name, 'slug', ten.slug, 'currency', ten.currency, 'prep_min', COALESCE(ten.online_prep_min,30),
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', oi.name, 'quantity', oi.quantity, 'price', oi.price) ORDER BY oi.created_at)
                       FROM order_items oi WHERE oi.order_id = o.id), '[]'::jsonb));
END $$;

GRANT EXECUTE ON FUNCTION get_online_menu(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION place_online_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION get_online_order(TEXT) TO anon, authenticated;


-- ################################################################################
-- PATCH 16 — Service charge on/off, corkage type (per bottle / flat / %).   Safe to re-run.
-- ################################################################################
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS service_charge_enabled BOOLEAN DEFAULT true;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS corkage_type TEXT DEFAULT 'bottle';      -- bottle | flat | percent
-- a service charge above 100 % is always a typing mistake (e.g. 150) → back to the default 10; check Settings afterwards
UPDATE tenants SET service_charge = 10 WHERE service_charge > 100 OR service_charge < 0;


-- ################################################################################
-- PATCH 17 — Online orders: 4 payment choices (cash / card at door / bank transfer / QR pay), customer GPS location,
--            online orders always wait for ACCEPT (own alarm tone + 1 minute target).   Safe to re-run.
-- ################################################################################
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS online_bank_ok      BOOLEAN DEFAULT false;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS online_qr_ok        BOOLEAN DEFAULT false;     -- uses the payment QR image from Settings (pay_qr_url)
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS online_bank_details TEXT;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS online_accept_sec   INT     DEFAULT 60;
ALTER TABLE orders  ADD COLUMN IF NOT EXISTS customer_lat NUMERIC(9,6);
ALTER TABLE orders  ADD COLUMN IF NOT EXISTS customer_lng NUMERIC(9,6);
ALTER TABLE orders  ADD COLUMN IF NOT EXISTS pay_ref      TEXT;                             -- bank / QR payment reference typed by the customer

-- online orders are NOT auto-accepted (even in "auto" mode): the cashier / owner must press Accept (alarm rings until then)
CREATE OR REPLACE FUNCTION order_items_accept_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m TEXT; src TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.accepted_at IS NULL THEN
      SELECT order_accept_mode INTO m FROM tenants WHERE id = NEW.tenant_id;
      SELECT source INTO src FROM orders WHERE id = NEW.order_id;
      IF COALESCE(src, '') = 'online' THEN
        NULL;   -- stays waiting
      ELSIF COALESCE(m, 'auto') <> 'cashier' THEN
        NEW.accepted_at := now();
      END IF;
    END IF;
  ELSE
    IF OLD.accepted_at    IS NOT NULL AND NEW.accepted_at    IS NULL THEN NEW.accepted_at    := OLD.accepted_at;    END IF;
    IF OLD.kot_printed_at IS NOT NULL AND NEW.kot_printed_at IS NULL THEN NEW.kot_printed_at := OLD.kot_printed_at; END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION get_online_menu(p_slug TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ten tenants;
BEGIN
  SELECT * INTO ten FROM tenants WHERE slug = lower(trim(p_slug)) LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF tenant_is_locked(ten.id) OR NOT tenant_online_ok(ten) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'tenant', jsonb_build_object('id',ten.id,'name',ten.name,'currency',ten.currency,'logo_url',ten.logo_url,
              'tax_rate',ten.tax_rate,'vat_enabled',COALESCE(ten.vat_enabled,false),
              'prices_include_vat',COALESCE(ten.prices_include_vat,false),
              'pickup',COALESCE(ten.online_pickup,true),'delivery',COALESCE(ten.online_delivery,true),
              'delivery_fee',COALESCE(ten.online_delivery_fee,0),'min_order',COALESCE(ten.online_min_order,0),
              'prep_min',COALESCE(ten.online_prep_min,30),'card_ok',COALESCE(ten.online_card_ok,true),
              'bank_ok',COALESCE(ten.online_bank_ok,false),
              'bank_details',CASE WHEN COALESCE(ten.online_bank_ok,false) THEN ten.online_bank_details END,
              'qr_ok',(COALESCE(ten.online_qr_ok,false) AND COALESCE(ten.pay_qr_url,'') <> ''),
              'pay_qr_url',CASE WHEN COALESCE(ten.online_qr_ok,false) THEN ten.pay_qr_url END),
    'categories', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.sort_order)
                  FROM menu_categories c WHERE c.tenant_id = ten.id AND c.active), '[]'::jsonb),
    'items', COALESCE((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.sort_order)
                  FROM menu_items i WHERE i.tenant_id = ten.id AND i.is_available), '[]'::jsonb)
  );
END $$;

DROP FUNCTION IF EXISTS place_online_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB);
CREATE OR REPLACE FUNCTION place_online_order(p_slug TEXT, p_name TEXT, p_phone TEXT, p_type TEXT, p_address TEXT,
                                              p_pay TEXT, p_notes TEXT, p_items JSONB,
                                              p_lat NUMERIC DEFAULT NULL, p_lng NUMERIC DEFAULT NULL, p_pay_ref TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ten tenants; o_id UUID; o_no TEXT; tok TEXT; sub NUMERIC := 0; tx NUMERIC := 0; fee NUMERIC := 0;
        it JSONB; mi menu_items; q INT; nm TEXT; ph TEXT; recent INT; summary TEXT; lat NUMERIC := NULL; lng NUMERIC := NULL; pref TEXT;
BEGIN
  SELECT * INTO ten FROM tenants WHERE slug = lower(trim(p_slug)) LIMIT 1;
  IF NOT FOUND OR tenant_is_locked(ten.id) OR NOT tenant_online_ok(ten) THEN RAISE EXCEPTION 'Online ordering is not available'; END IF;
  nm := left(trim(COALESCE(p_name,'')), 60);  ph := left(regexp_replace(COALESCE(p_phone,''), '[^0-9+]', '', 'g'), 20);
  IF length(nm) < 2 THEN RAISE EXCEPTION 'Name required'; END IF;
  IF length(ph) < 7 THEN RAISE EXCEPTION 'Phone required'; END IF;
  IF p_type NOT IN ('takeaway','delivery') THEN RAISE EXCEPTION 'Invalid order type'; END IF;
  IF p_type = 'takeaway' AND NOT COALESCE(ten.online_pickup,true)   THEN RAISE EXCEPTION 'Pickup is not available'; END IF;
  IF p_type = 'delivery' AND NOT COALESCE(ten.online_delivery,true) THEN RAISE EXCEPTION 'Delivery is not available'; END IF;
  IF p_type = 'delivery' AND length(trim(COALESCE(p_address,''))) < 5 THEN RAISE EXCEPTION 'Address required'; END IF;
  IF p_pay NOT IN ('cash','card_on_delivery','bank_transfer','qr_pay') THEN RAISE EXCEPTION 'Invalid payment'; END IF;
  IF p_pay = 'card_on_delivery' AND NOT COALESCE(ten.online_card_ok,true) THEN RAISE EXCEPTION 'Card payment is not available'; END IF;
  IF p_pay = 'bank_transfer' AND NOT COALESCE(ten.online_bank_ok,false) THEN RAISE EXCEPTION 'Bank transfer is not available'; END IF;
  IF p_pay = 'qr_pay' AND NOT (COALESCE(ten.online_qr_ok,false) AND COALESCE(ten.pay_qr_url,'') <> '') THEN RAISE EXCEPTION 'QR payment is not available'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Empty order'; END IF;
  SELECT count(*) INTO recent FROM orders WHERE tenant_id = ten.id AND source = 'online'
     AND customer_phone = ph AND created_at > now() - interval '10 minutes';
  IF recent >= 3 THEN RAISE EXCEPTION 'Too many orders, please wait a few minutes'; END IF;

  IF p_type = 'delivery' AND p_lat IS NOT NULL AND p_lng IS NOT NULL AND p_lat BETWEEN -90 AND 90 AND p_lng BETWEEN -180 AND 180 THEN
    lat := round(p_lat, 6); lng := round(p_lng, 6);
  END IF;
  pref := NULLIF(left(trim(COALESCE(p_pay_ref,'')), 60), '');

  tok := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
  summary := 'ONLINE ' || upper(p_type) || ' | ' || nm || ' | ' || ph
          || CASE WHEN p_type = 'delivery' THEN ' | ' || left(trim(p_address), 160) ELSE '' END
          || ' | ' || CASE p_pay WHEN 'cash' THEN 'CASH' WHEN 'card_on_delivery' THEN 'CARD at door'
                                 WHEN 'bank_transfer' THEN 'BANK TRANSFER' ELSE 'QR PAY' END
          || CASE WHEN pref IS NOT NULL THEN ' (ref ' || pref || ')' ELSE '' END
          || CASE WHEN COALESCE(p_notes,'') <> '' THEN ' | ' || left(p_notes, 200) ELSE '' END;

  INSERT INTO orders (tenant_id, order_number, type, status, guest_count, notes, subtotal, service_charge, tax, total,
                      source, customer_name, customer_phone, delivery_address, payment_pref, track_token, customer_lat, customer_lng, pay_ref)
  VALUES (ten.id, '', p_type, 'pending', 1, summary, 0,0,0,0,
          'online', nm, ph, CASE WHEN p_type = 'delivery' THEN left(trim(p_address), 250) END, p_pay, tok, lat, lng, pref)
  RETURNING id, order_number INTO o_id, o_no;

  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    q := LEAST(GREATEST(COALESCE((it->>'qty')::INT,1),1),50);
    SELECT * INTO mi FROM menu_items WHERE id = (it->>'id')::UUID AND tenant_id = ten.id AND is_available;
    IF FOUND THEN
      INSERT INTO order_items (tenant_id, order_id, menu_item_id, name, price, quantity, notes, status)
      VALUES (ten.id, o_id, mi.id, mi.name, mi.price, q, NULLIF(left(COALESCE(it->>'note',''),200),''), 'pending');
      sub := sub + mi.price * q;
    END IF;
  END LOOP;
  IF sub = 0 THEN RAISE EXCEPTION 'No valid items'; END IF;
  IF sub < COALESCE(ten.online_min_order,0) THEN RAISE EXCEPTION 'Minimum order is %', ten.online_min_order; END IF;

  fee := CASE WHEN p_type = 'delivery' THEN COALESCE(ten.online_delivery_fee,0) ELSE 0 END;
  tx  := CASE WHEN COALESCE(ten.vat_enabled,false) AND NOT COALESCE(ten.prices_include_vat,false)
              THEN sub * COALESCE(ten.tax_rate,0) / 100 ELSE 0 END;
  UPDATE orders SET subtotal = sub, service_charge = 0, tax = tx, delivery_fee = fee, total = sub + tx + fee, status = 'confirmed'
   WHERE id = o_id;
  RETURN jsonb_build_object('order_id', o_id, 'order_number', o_no, 'token', tok, 'total', sub + tx + fee);
END $$;

CREATE OR REPLACE FUNCTION get_online_order(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders; ten tenants;
BEGIN
  SELECT * INTO o FROM orders WHERE track_token = p_token LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO ten FROM tenants WHERE id = o.tenant_id;
  RETURN jsonb_build_object(
    'order_number', o.order_number, 'status', o.status, 'type', o.type, 'total', o.total, 'delivery_fee', COALESCE(o.delivery_fee,0),
    'payment_pref', o.payment_pref, 'customer_name', o.customer_name, 'created_at', o.created_at,
    'restaurant', ten.name, 'slug', ten.slug, 'currency', ten.currency, 'prep_min', COALESCE(ten.online_prep_min,30),
    'restaurant_phone', ten.phone,
    'accepted', EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.accepted_at IS NOT NULL),
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', oi.name, 'quantity', oi.quantity, 'price', oi.price) ORDER BY oi.created_at)
                       FROM order_items oi WHERE oi.order_id = o.id), '[]'::jsonb));
END $$;

GRANT EXECUTE ON FUNCTION get_online_menu(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION place_online_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, NUMERIC, NUMERIC, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION get_online_order(TEXT) TO anon, authenticated;


-- ################################################################################
-- PATCH 18 — Delivery riders (link per rider, no login), delivered + payment-collected status, customer review.   Safe to re-run.
-- ################################################################################
CREATE TABLE IF NOT EXISTS delivery_riders (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  phone      TEXT,
  token      TEXT NOT NULL UNIQUE DEFAULT (replace(gen_random_uuid()::text,'-','') || substr(replace(gen_random_uuid()::text,'-',''),1,8)),
  active     BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);
ALTER TABLE delivery_riders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "riders_staff" ON delivery_riders;
CREATE POLICY "riders_staff" ON delivery_riders FOR ALL
  USING      (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager','cashier'))
  WITH CHECK (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager','cashier'));

ALTER TABLE orders ADD COLUMN IF NOT EXISTS rider_id           UUID REFERENCES delivery_riders(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS rider_assigned_at  TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_status    TEXT;            -- assigned | picked | delivered
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivered_at       TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cash_collected     BOOLEAN DEFAULT false;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS collected_amount   NUMERIC(10,2);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS review_stars       INT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS review_comment     TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS reviewed_at        TIMESTAMPTZ;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS google_review_url TEXT;
CREATE INDEX IF NOT EXISTS orders_rider_idx ON orders(rider_id) WHERE rider_id IS NOT NULL;

-- rider page (/rider/<token>) — the token is the rider's secret link
CREATE OR REPLACE FUNCTION rider_get_orders(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r delivery_riders; ten tenants;
BEGIN
  SELECT * INTO r FROM delivery_riders WHERE token = p_token AND active LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO ten FROM tenants WHERE id = r.tenant_id;
  IF NOT ten.active OR tenant_is_locked(ten.id) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'rider', r.name, 'restaurant', ten.name, 'restaurant_phone', ten.phone, 'currency', ten.currency,
    'orders', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', o.id, 'order_number', o.order_number, 'customer_name', o.customer_name, 'phone', o.customer_phone,
        'address', o.delivery_address, 'lat', o.customer_lat, 'lng', o.customer_lng,
        'total', o.total, 'delivery_fee', COALESCE(o.delivery_fee,0), 'payment_pref', o.payment_pref, 'pay_ref', o.pay_ref,
        'delivery_status', o.delivery_status, 'assigned_at', o.rider_assigned_at, 'delivered_at', o.delivered_at,
        'cash_collected', COALESCE(o.cash_collected,false), 'collected_amount', o.collected_amount,
        'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', oi.name, 'quantity', oi.quantity) ORDER BY oi.created_at)
                           FROM order_items oi WHERE oi.order_id = o.id AND oi.status <> 'cancelled'), '[]'::jsonb)
      ) ORDER BY o.rider_assigned_at DESC)
      FROM orders o
      WHERE o.rider_id = r.id AND o.status <> 'cancelled'
        AND (o.delivery_status IS DISTINCT FROM 'delivered' OR o.delivered_at > now() - interval '12 hours')
    ), '[]'::jsonb));
END $$;

-- p_status: 'picked' | 'delivered';  p_collected = amount of cash / card money the rider collected (NULL = nothing collected)
CREATE OR REPLACE FUNCTION rider_update_order(p_token TEXT, p_order UUID, p_status TEXT, p_collected NUMERIC DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r delivery_riders; o orders;
BEGIN
  SELECT * INTO r FROM delivery_riders WHERE token = p_token AND active LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid rider link'; END IF;
  SELECT * INTO o FROM orders WHERE id = p_order AND rider_id = r.id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not assigned to you'; END IF;
  IF o.status = 'cancelled' THEN RAISE EXCEPTION 'Order was cancelled'; END IF;
  IF p_status = 'picked' THEN
    IF o.delivery_status = 'delivered' THEN RAISE EXCEPTION 'Already delivered'; END IF;
    UPDATE orders SET delivery_status = 'picked' WHERE id = o.id;
  ELSIF p_status = 'delivered' THEN
    IF o.delivery_status = 'delivered' THEN RETURN jsonb_build_object('ok', true); END IF;
    UPDATE orders SET delivery_status = 'delivered', delivered_at = now(),
           cash_collected = (p_collected IS NOT NULL AND p_collected > 0), collected_amount = CASE WHEN p_collected > 0 THEN round(p_collected, 2) END,
           status = CASE WHEN status IN ('billed','completed','paid') THEN status ELSE 'served' END
     WHERE id = o.id;
  ELSE
    RAISE EXCEPTION 'Invalid status';
  END IF;
  RETURN jsonb_build_object('ok', true);
END $$;

-- customer review (once per order, after the food arrived)
CREATE OR REPLACE FUNCTION rate_online_order(p_token TEXT, p_stars INT, p_comment TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders;
BEGIN
  SELECT * INTO o FROM orders WHERE track_token = p_token LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF p_stars IS NULL OR p_stars < 1 OR p_stars > 5 THEN RAISE EXCEPTION 'Rating 1-5'; END IF;
  IF o.reviewed_at IS NOT NULL THEN RAISE EXCEPTION 'Already reviewed'; END IF;
  IF NOT (o.delivered_at IS NOT NULL OR (o.status IN ('served','completed','paid') OR (o.status = 'billed' AND o.type <> 'delivery'))) THEN RAISE EXCEPTION 'You can rate after your order arrives'; END IF;
  UPDATE orders SET review_stars = p_stars, review_comment = NULLIF(left(trim(COALESCE(p_comment,'')), 500), ''), reviewed_at = now() WHERE id = o.id;
  RETURN jsonb_build_object('ok', true);
END $$;

-- tracking page: rider, delivery status, review state, Google review link
CREATE OR REPLACE FUNCTION get_online_order(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders; ten tenants; rd delivery_riders;
BEGIN
  SELECT * INTO o FROM orders WHERE track_token = p_token LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO ten FROM tenants WHERE id = o.tenant_id;
  IF o.rider_id IS NOT NULL THEN SELECT * INTO rd FROM delivery_riders WHERE id = o.rider_id; END IF;
  RETURN jsonb_build_object(
    'order_number', o.order_number, 'status', o.status, 'type', o.type, 'total', o.total, 'delivery_fee', COALESCE(o.delivery_fee,0),
    'payment_pref', o.payment_pref, 'customer_name', o.customer_name, 'created_at', o.created_at,
    'restaurant', ten.name, 'slug', ten.slug, 'currency', ten.currency, 'prep_min', COALESCE(ten.online_prep_min,30),
    'restaurant_phone', ten.phone,
    'accepted', EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.accepted_at IS NOT NULL),
    'delivery_status', o.delivery_status, 'delivered_at', o.delivered_at,
    'rider_name', rd.name, 'rider_phone', rd.phone,
    'review_stars', o.review_stars, 'review_comment', o.review_comment,
    'google_review_url', ten.google_review_url,
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', oi.name, 'quantity', oi.quantity, 'price', oi.price) ORDER BY oi.created_at)
                       FROM order_items oi WHERE oi.order_id = o.id), '[]'::jsonb));
END $$;

GRANT EXECUTE ON FUNCTION rider_get_orders(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION rider_update_order(TEXT, UUID, TEXT, NUMERIC) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION rate_online_order(TEXT, INT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION get_online_order(TEXT) TO anon, authenticated;


-- ################################################################################
-- PATCH 19 — Customer review on/off per restaurant (Settings → Online ordering).   Safe to re-run.
-- ################################################################################
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS online_review_enabled BOOLEAN DEFAULT true;

CREATE OR REPLACE FUNCTION get_online_order(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders; ten tenants; rd delivery_riders;
BEGIN
  SELECT * INTO o FROM orders WHERE track_token = p_token LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO ten FROM tenants WHERE id = o.tenant_id;
  IF o.rider_id IS NOT NULL THEN SELECT * INTO rd FROM delivery_riders WHERE id = o.rider_id; END IF;
  RETURN jsonb_build_object(
    'order_number', o.order_number, 'status', o.status, 'type', o.type, 'total', o.total, 'delivery_fee', COALESCE(o.delivery_fee,0),
    'payment_pref', o.payment_pref, 'customer_name', o.customer_name, 'created_at', o.created_at,
    'restaurant', ten.name, 'slug', ten.slug, 'currency', ten.currency, 'prep_min', COALESCE(ten.online_prep_min,30),
    'restaurant_phone', ten.phone,
    'accepted', EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.accepted_at IS NOT NULL),
    'delivery_status', o.delivery_status, 'delivered_at', o.delivered_at,
    'rider_name', rd.name, 'rider_phone', rd.phone,
    'review_stars', o.review_stars, 'review_comment', o.review_comment,
    'google_review_url', ten.google_review_url,
    'review_enabled', COALESCE(ten.online_review_enabled, true),
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', oi.name, 'quantity', oi.quantity, 'price', oi.price) ORDER BY oi.created_at)
                       FROM order_items oi WHERE oi.order_id = o.id), '[]'::jsonb));
END $$;
GRANT EXECUTE ON FUNCTION get_online_order(TEXT) TO anon, authenticated;


-- ################################################################################
-- PATCH 20 — Rider PIN (+ lock after 5 wrong tries), refreshable links, Web Push subscription for riders.   Safe to re-run.
-- ################################################################################
ALTER TABLE delivery_riders ADD COLUMN IF NOT EXISTS pin              TEXT;
ALTER TABLE delivery_riders ADD COLUMN IF NOT EXISTS pin_fails        INT DEFAULT 0;
ALTER TABLE delivery_riders ADD COLUMN IF NOT EXISTS pin_locked_until TIMESTAMPTZ;
ALTER TABLE delivery_riders ADD COLUMN IF NOT EXISTS push_sub         JSONB;
UPDATE delivery_riders SET pin = lpad((floor(random() * 10000))::int::text, 4, '0') WHERE pin IS NULL;

CREATE OR REPLACE FUNCTION rider_pin_check(p_id UUID, p_pin TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r delivery_riders;
BEGIN
  SELECT * INTO r FROM delivery_riders WHERE id = p_id;
  IF NOT FOUND THEN RETURN 'need_pin'; END IF;
  IF COALESCE(r.pin, '') = '' THEN RETURN 'ok'; END IF;
  IF r.pin_locked_until IS NOT NULL AND r.pin_locked_until > now() THEN RETURN 'locked'; END IF;
  IF COALESCE(p_pin, '') = '' THEN RETURN 'need_pin'; END IF;
  IF p_pin = r.pin THEN
    IF COALESCE(r.pin_fails, 0) > 0 OR r.pin_locked_until IS NOT NULL THEN
      UPDATE delivery_riders SET pin_fails = 0, pin_locked_until = NULL WHERE id = r.id;
    END IF;
    RETURN 'ok';
  END IF;
  UPDATE delivery_riders
     SET pin_fails        = CASE WHEN COALESCE(pin_fails, 0) + 1 >= 5 THEN 0 ELSE COALESCE(pin_fails, 0) + 1 END,
         pin_locked_until = CASE WHEN COALESCE(pin_fails, 0) + 1 >= 5 THEN now() + interval '10 minutes' ELSE pin_locked_until END
   WHERE id = r.id;
  RETURN 'wrong_pin';
END $$;
REVOKE ALL ON FUNCTION rider_pin_check(UUID, TEXT) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS rider_get_orders(TEXT);
CREATE OR REPLACE FUNCTION rider_get_orders(p_token TEXT, p_pin TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r delivery_riders; ten tenants; st TEXT;
BEGIN
  SELECT * INTO r FROM delivery_riders WHERE token = p_token AND active LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  st := rider_pin_check(r.id, p_pin);
  IF st <> 'ok' THEN RETURN jsonb_build_object('error', st); END IF;
  SELECT * INTO ten FROM tenants WHERE id = r.tenant_id;
  IF NOT ten.active OR tenant_is_locked(ten.id) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'rider', r.name, 'restaurant', ten.name, 'restaurant_phone', ten.phone, 'currency', ten.currency,
    'orders', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', o.id, 'order_number', o.order_number, 'customer_name', o.customer_name, 'phone', o.customer_phone,
        'address', o.delivery_address, 'lat', o.customer_lat, 'lng', o.customer_lng,
        'total', o.total, 'delivery_fee', COALESCE(o.delivery_fee,0), 'payment_pref', o.payment_pref, 'pay_ref', o.pay_ref,
        'delivery_status', o.delivery_status, 'assigned_at', o.rider_assigned_at, 'delivered_at', o.delivered_at,
        'cash_collected', COALESCE(o.cash_collected,false), 'collected_amount', o.collected_amount,
        'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', oi.name, 'quantity', oi.quantity) ORDER BY oi.created_at)
                           FROM order_items oi WHERE oi.order_id = o.id AND oi.status <> 'cancelled'), '[]'::jsonb)
      ) ORDER BY o.rider_assigned_at DESC)
      FROM orders o
      WHERE o.rider_id = r.id AND o.status <> 'cancelled'
        AND (o.delivery_status IS DISTINCT FROM 'delivered' OR o.delivered_at > now() - interval '12 hours')
    ), '[]'::jsonb));
END $$;

DROP FUNCTION IF EXISTS rider_update_order(TEXT, UUID, TEXT, NUMERIC);
CREATE OR REPLACE FUNCTION rider_update_order(p_token TEXT, p_order UUID, p_status TEXT, p_collected NUMERIC DEFAULT NULL, p_pin TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r delivery_riders; o orders; st TEXT;
BEGIN
  SELECT * INTO r FROM delivery_riders WHERE token = p_token AND active LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid rider link'; END IF;
  st := rider_pin_check(r.id, p_pin);
  IF st <> 'ok' THEN RETURN jsonb_build_object('ok', false, 'error', st); END IF;
  SELECT * INTO o FROM orders WHERE id = p_order AND rider_id = r.id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not assigned to you'; END IF;
  IF o.status = 'cancelled' THEN RAISE EXCEPTION 'Order was cancelled'; END IF;
  IF p_status = 'picked' THEN
    IF o.delivery_status = 'delivered' THEN RAISE EXCEPTION 'Already delivered'; END IF;
    UPDATE orders SET delivery_status = 'picked' WHERE id = o.id;
  ELSIF p_status = 'delivered' THEN
    IF o.delivery_status = 'delivered' THEN RETURN jsonb_build_object('ok', true); END IF;
    UPDATE orders SET delivery_status = 'delivered', delivered_at = now(),
           cash_collected = (p_collected IS NOT NULL AND p_collected > 0), collected_amount = CASE WHEN p_collected > 0 THEN round(p_collected, 2) END,
           status = CASE WHEN status IN ('billed','completed','paid') THEN status ELSE 'served' END
     WHERE id = o.id;
  ELSE
    RAISE EXCEPTION 'Invalid status';
  END IF;
  RETURN jsonb_build_object('ok', true);
END $$;

-- the rider's phone gives us its push-notification address (after the rider taps "Turn on delivery alerts")
CREATE OR REPLACE FUNCTION rider_save_push(p_token TEXT, p_pin TEXT, p_sub JSONB)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r delivery_riders; st TEXT;
BEGIN
  SELECT * INTO r FROM delivery_riders WHERE token = p_token AND active LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid'); END IF;
  st := rider_pin_check(r.id, p_pin);
  IF st <> 'ok' THEN RETURN jsonb_build_object('ok', false, 'error', st); END IF;
  IF p_sub IS NULL OR COALESCE(p_sub->>'endpoint', '') = '' THEN RETURN jsonb_build_object('ok', false, 'error', 'bad_subscription'); END IF;
  UPDATE delivery_riders SET push_sub = p_sub WHERE id = r.id;
  RETURN jsonb_build_object('ok', true);
END $$;

GRANT EXECUTE ON FUNCTION rider_get_orders(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION rider_update_order(TEXT, UUID, TEXT, NUMERIC, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION rider_save_push(TEXT, TEXT, JSONB) TO anon, authenticated;


-- ################################################################################
-- PATCH 21 — Delivery "arrived at the door" status, rider cash hand-over tracking, location required for delivery,
--            find-my-order, ordering-software feedback (no rating gating, one per order).   Safe to re-run.
-- ################################################################################
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS software_feedback_enabled BOOLEAN DEFAULT true;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS online_require_location    BOOLEAN DEFAULT true;
ALTER TABLE orders  ADD COLUMN IF NOT EXISTS rider_cash_received_at TIMESTAMPTZ;
ALTER TABLE orders  ADD COLUMN IF NOT EXISTS rider_cash_received_by UUID;

CREATE TABLE IF NOT EXISTS software_feedback (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id      UUID NOT NULL REFERENCES orders(id)  ON DELETE CASCADE,
  tenant_id     UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  ordering_mode TEXT NOT NULL CHECK (ordering_mode IN ('delivery','pickup','qr')),
  rating        INT  NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment       TEXT,
  is_test       BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS software_feedback_one_real ON software_feedback(order_id) WHERE NOT is_test;
CREATE UNIQUE INDEX IF NOT EXISTS software_feedback_one_test ON software_feedback(order_id) WHERE is_test;
ALTER TABLE software_feedback ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "sf_admin_read" ON software_feedback;
CREATE POLICY "sf_admin_read" ON software_feedback FOR SELECT USING (is_platform_admin());   -- customers write only through the RPC below

CREATE OR REPLACE FUNCTION submit_software_feedback(p_token TEXT, p_rating INT, p_comment TEXT DEFAULT NULL, p_test BOOLEAN DEFAULT false)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders; ten tenants; n INT;
BEGIN
  SELECT * INTO o FROM orders WHERE track_token = p_token LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  SELECT * INTO ten FROM tenants WHERE id = o.tenant_id;
  IF NOT COALESCE(ten.software_feedback_enabled, true) THEN RAISE EXCEPTION 'Not available'; END IF;
  IF p_rating IS NULL OR p_rating < 1 OR p_rating > 5 THEN RAISE EXCEPTION 'Rating 1-5'; END IF;
  IF NOT COALESCE(p_test, false) AND NOT (o.delivered_at IS NOT NULL OR (o.status IN ('served','completed','paid') OR (o.status = 'billed' AND o.type <> 'delivery'))) THEN
    RAISE EXCEPTION 'You can rate after your order arrives';
  END IF;
  INSERT INTO software_feedback (order_id, tenant_id, ordering_mode, rating, comment, is_test)
  VALUES (o.id, o.tenant_id, CASE WHEN o.type = 'delivery' THEN 'delivery' ELSE 'pickup' END, p_rating,
          NULLIF(left(trim(COALESCE(p_comment, '')), 500), ''), COALESCE(p_test, false))
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN jsonb_build_object('ok', true, 'duplicate', n = 0);
END $$;

CREATE OR REPLACE FUNCTION reset_test_software_feedback(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders;
BEGIN
  SELECT * INTO o FROM orders WHERE track_token = p_token LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  DELETE FROM software_feedback WHERE order_id = o.id AND is_test;     -- only test rows can ever be removed here
  RETURN jsonb_build_object('ok', true);
END $$;

-- customer lost the tracking page: order number + the phone number used for the order
CREATE OR REPLACE FUNCTION find_online_order(p_slug TEXT, p_phone TEXT, p_number TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE tok TEXT; ph TEXT; num TEXT;
BEGIN
  ph  := right(regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g'), 9);
  num := regexp_replace(COALESCE(p_number, ''), '[^0-9A-Za-z]', '', 'g');
  IF length(ph) < 7 OR length(num) < 2 THEN RETURN NULL; END IF;
  SELECT o.track_token INTO tok FROM orders o JOIN tenants t ON t.id = o.tenant_id
   WHERE t.slug = lower(trim(p_slug)) AND o.source = 'online'
     AND right(regexp_replace(COALESCE(o.customer_phone, ''), '[^0-9]', '', 'g'), 9) = ph
     AND regexp_replace(COALESCE(o.order_number, ''), '[^0-9A-Za-z]', '', 'g') ILIKE num
   ORDER BY o.created_at DESC LIMIT 1;
  RETURN tok;
END $$;

CREATE OR REPLACE FUNCTION get_online_menu(p_slug TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ten tenants;
BEGIN
  SELECT * INTO ten FROM tenants WHERE slug = lower(trim(p_slug)) LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF tenant_is_locked(ten.id) OR NOT tenant_online_ok(ten) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'tenant', jsonb_build_object('id',ten.id,'name',ten.name,'currency',ten.currency,'logo_url',ten.logo_url,
              'tax_rate',ten.tax_rate,'vat_enabled',COALESCE(ten.vat_enabled,false),
              'prices_include_vat',COALESCE(ten.prices_include_vat,false),
              'pickup',COALESCE(ten.online_pickup,true),'delivery',COALESCE(ten.online_delivery,true),
              'delivery_fee',COALESCE(ten.online_delivery_fee,0),'min_order',COALESCE(ten.online_min_order,0),
              'prep_min',COALESCE(ten.online_prep_min,30),'card_ok',COALESCE(ten.online_card_ok,true),
              'bank_ok',COALESCE(ten.online_bank_ok,false),
              'bank_details',CASE WHEN COALESCE(ten.online_bank_ok,false) THEN ten.online_bank_details END,
              'qr_ok',(COALESCE(ten.online_qr_ok,false) AND COALESCE(ten.pay_qr_url,'') <> ''),
              'pay_qr_url',CASE WHEN COALESCE(ten.online_qr_ok,false) THEN ten.pay_qr_url END,
              'require_location',COALESCE(ten.online_require_location,true)),
    'categories', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.sort_order)
                  FROM menu_categories c WHERE c.tenant_id = ten.id AND c.active), '[]'::jsonb),
    'items', COALESCE((SELECT jsonb_agg(to_jsonb(i) ORDER BY i.sort_order)
                  FROM menu_items i WHERE i.tenant_id = ten.id AND i.is_available), '[]'::jsonb)
  );
END $$;

CREATE OR REPLACE FUNCTION place_online_order(p_slug TEXT, p_name TEXT, p_phone TEXT, p_type TEXT, p_address TEXT,
                                              p_pay TEXT, p_notes TEXT, p_items JSONB,
                                              p_lat NUMERIC DEFAULT NULL, p_lng NUMERIC DEFAULT NULL, p_pay_ref TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ten tenants; o_id UUID; o_no TEXT; tok TEXT; sub NUMERIC := 0; tx NUMERIC := 0; fee NUMERIC := 0;
        it JSONB; mi menu_items; q INT; nm TEXT; ph TEXT; recent INT; summary TEXT; lat NUMERIC := NULL; lng NUMERIC := NULL; pref TEXT;
BEGIN
  SELECT * INTO ten FROM tenants WHERE slug = lower(trim(p_slug)) LIMIT 1;
  IF NOT FOUND OR tenant_is_locked(ten.id) OR NOT tenant_online_ok(ten) THEN RAISE EXCEPTION 'Online ordering is not available'; END IF;
  nm := left(trim(COALESCE(p_name,'')), 60);  ph := left(regexp_replace(COALESCE(p_phone,''), '[^0-9+]', '', 'g'), 20);
  IF length(nm) < 2 THEN RAISE EXCEPTION 'Name required'; END IF;
  IF length(ph) < 7 THEN RAISE EXCEPTION 'Phone required'; END IF;
  IF p_type NOT IN ('takeaway','delivery') THEN RAISE EXCEPTION 'Invalid order type'; END IF;
  IF p_type = 'takeaway' AND NOT COALESCE(ten.online_pickup,true)   THEN RAISE EXCEPTION 'Pickup is not available'; END IF;
  IF p_type = 'delivery' AND NOT COALESCE(ten.online_delivery,true) THEN RAISE EXCEPTION 'Delivery is not available'; END IF;
  IF p_type = 'delivery' AND length(trim(COALESCE(p_address,''))) < 5 THEN RAISE EXCEPTION 'Address required'; END IF;
  IF p_pay NOT IN ('cash','card_on_delivery','bank_transfer','qr_pay') THEN RAISE EXCEPTION 'Invalid payment'; END IF;
  IF p_pay = 'card_on_delivery' AND NOT COALESCE(ten.online_card_ok,true) THEN RAISE EXCEPTION 'Card payment is not available'; END IF;
  IF p_pay = 'bank_transfer' AND NOT COALESCE(ten.online_bank_ok,false) THEN RAISE EXCEPTION 'Bank transfer is not available'; END IF;
  IF p_pay = 'qr_pay' AND NOT (COALESCE(ten.online_qr_ok,false) AND COALESCE(ten.pay_qr_url,'') <> '') THEN RAISE EXCEPTION 'QR payment is not available'; END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Empty order'; END IF;
  SELECT count(*) INTO recent FROM orders WHERE tenant_id = ten.id AND source = 'online'
     AND customer_phone = ph AND created_at > now() - interval '10 minutes';
  IF recent >= 3 THEN RAISE EXCEPTION 'Too many orders, please wait a few minutes'; END IF;

  IF p_type = 'delivery' AND p_lat IS NOT NULL AND p_lng IS NOT NULL AND p_lat BETWEEN -90 AND 90 AND p_lng BETWEEN -180 AND 180 THEN
    lat := round(p_lat, 6); lng := round(p_lng, 6);
  END IF;
  IF p_type = 'delivery' AND COALESCE(ten.online_require_location,true) AND lat IS NULL THEN RAISE EXCEPTION 'Please share your location for delivery'; END IF;
  pref := NULLIF(left(trim(COALESCE(p_pay_ref,'')), 60), '');

  tok := substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
  summary := 'ONLINE ' || upper(p_type) || ' | ' || nm || ' | ' || ph
          || CASE WHEN p_type = 'delivery' THEN ' | ' || left(trim(p_address), 160) ELSE '' END
          || ' | ' || CASE p_pay WHEN 'cash' THEN 'CASH' WHEN 'card_on_delivery' THEN 'CARD at door'
                                 WHEN 'bank_transfer' THEN 'BANK TRANSFER' ELSE 'QR PAY' END
          || CASE WHEN pref IS NOT NULL THEN ' (ref ' || pref || ')' ELSE '' END
          || CASE WHEN COALESCE(p_notes,'') <> '' THEN ' | ' || left(p_notes, 200) ELSE '' END;

  INSERT INTO orders (tenant_id, order_number, type, status, guest_count, notes, subtotal, service_charge, tax, total,
                      source, customer_name, customer_phone, delivery_address, payment_pref, track_token, customer_lat, customer_lng, pay_ref)
  VALUES (ten.id, '', p_type, 'pending', 1, summary, 0,0,0,0,
          'online', nm, ph, CASE WHEN p_type = 'delivery' THEN left(trim(p_address), 250) END, p_pay, tok, lat, lng, pref)
  RETURNING id, order_number INTO o_id, o_no;

  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    q := LEAST(GREATEST(COALESCE((it->>'qty')::INT,1),1),50);
    SELECT * INTO mi FROM menu_items WHERE id = (it->>'id')::UUID AND tenant_id = ten.id AND is_available;
    IF FOUND THEN
      INSERT INTO order_items (tenant_id, order_id, menu_item_id, name, price, quantity, notes, status)
      VALUES (ten.id, o_id, mi.id, mi.name, mi.price, q, NULLIF(left(COALESCE(it->>'note',''),200),''), 'pending');
      sub := sub + mi.price * q;
    END IF;
  END LOOP;
  IF sub = 0 THEN RAISE EXCEPTION 'No valid items'; END IF;
  IF sub < COALESCE(ten.online_min_order,0) THEN RAISE EXCEPTION 'Minimum order is %', ten.online_min_order; END IF;

  fee := CASE WHEN p_type = 'delivery' THEN COALESCE(ten.online_delivery_fee,0) ELSE 0 END;
  tx  := CASE WHEN COALESCE(ten.vat_enabled,false) AND NOT COALESCE(ten.prices_include_vat,false)
              THEN sub * COALESCE(ten.tax_rate,0) / 100 ELSE 0 END;
  UPDATE orders SET subtotal = sub, service_charge = 0, tax = tx, delivery_fee = fee, total = sub + tx + fee, status = 'confirmed'
   WHERE id = o_id;
  RETURN jsonb_build_object('order_id', o_id, 'order_number', o_no, 'token', tok, 'total', sub + tx + fee);
END $$;

DROP FUNCTION IF EXISTS rider_get_orders(TEXT);
CREATE OR REPLACE FUNCTION rider_get_orders(p_token TEXT, p_pin TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r delivery_riders; ten tenants; st TEXT;
BEGIN
  SELECT * INTO r FROM delivery_riders WHERE token = p_token AND active LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  st := rider_pin_check(r.id, p_pin);
  IF st <> 'ok' THEN RETURN jsonb_build_object('error', st); END IF;
  SELECT * INTO ten FROM tenants WHERE id = r.tenant_id;
  IF NOT ten.active OR tenant_is_locked(ten.id) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'rider', r.name, 'restaurant', ten.name, 'restaurant_phone', ten.phone, 'currency', ten.currency,
    'cash_held', COALESCE((SELECT sum(x.collected_amount) FROM orders x WHERE x.rider_id = r.id AND x.cash_collected AND x.rider_cash_received_at IS NULL), 0),
    'orders', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', o.id, 'order_number', o.order_number, 'customer_name', o.customer_name, 'phone', o.customer_phone,
        'address', o.delivery_address, 'lat', o.customer_lat, 'lng', o.customer_lng,
        'total', o.total, 'delivery_fee', COALESCE(o.delivery_fee,0), 'payment_pref', o.payment_pref, 'pay_ref', o.pay_ref,
        'delivery_status', o.delivery_status, 'assigned_at', o.rider_assigned_at, 'delivered_at', o.delivered_at,
        'cash_collected', COALESCE(o.cash_collected,false), 'cash_received', (o.rider_cash_received_at IS NOT NULL), 'collected_amount', o.collected_amount,
        'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', oi.name, 'quantity', oi.quantity) ORDER BY oi.created_at)
                           FROM order_items oi WHERE oi.order_id = o.id AND oi.status <> 'cancelled'), '[]'::jsonb)
      ) ORDER BY o.rider_assigned_at DESC)
      FROM orders o
      WHERE o.rider_id = r.id AND o.status <> 'cancelled'
        AND (o.delivery_status IS DISTINCT FROM 'delivered' OR o.delivered_at > now() - interval '12 hours')
    ), '[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION rider_update_order(p_token TEXT, p_order UUID, p_status TEXT, p_collected NUMERIC DEFAULT NULL, p_pin TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r delivery_riders; o orders; st TEXT;
BEGIN
  SELECT * INTO r FROM delivery_riders WHERE token = p_token AND active LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid rider link'; END IF;
  st := rider_pin_check(r.id, p_pin);
  IF st <> 'ok' THEN RETURN jsonb_build_object('ok', false, 'error', st); END IF;
  SELECT * INTO o FROM orders WHERE id = p_order AND rider_id = r.id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not assigned to you'; END IF;
  IF o.status = 'cancelled' THEN RAISE EXCEPTION 'Order was cancelled'; END IF;
  IF p_status = 'picked' THEN
    IF o.delivery_status = 'delivered' THEN RAISE EXCEPTION 'Already delivered'; END IF;
    UPDATE orders SET delivery_status = 'picked' WHERE id = o.id;
  ELSIF p_status = 'arrived' THEN
    IF o.delivery_status = 'delivered' THEN RAISE EXCEPTION 'Already delivered'; END IF;
    UPDATE orders SET delivery_status = 'arrived' WHERE id = o.id;
  ELSIF p_status = 'delivered' THEN
    IF o.delivery_status = 'delivered' THEN RETURN jsonb_build_object('ok', true); END IF;
    UPDATE orders SET delivery_status = 'delivered', delivered_at = now(),
           cash_collected = (p_collected IS NOT NULL AND p_collected > 0), collected_amount = CASE WHEN p_collected > 0 THEN round(p_collected, 2) END,
           status = CASE WHEN status IN ('billed','completed','paid') THEN status ELSE 'served' END
     WHERE id = o.id;
  ELSE
    RAISE EXCEPTION 'Invalid status';
  END IF;
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE OR REPLACE FUNCTION get_online_order(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o orders; ten tenants; rd delivery_riders;
BEGIN
  SELECT * INTO o FROM orders WHERE track_token = p_token LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO ten FROM tenants WHERE id = o.tenant_id;
  IF o.rider_id IS NOT NULL THEN SELECT * INTO rd FROM delivery_riders WHERE id = o.rider_id; END IF;
  RETURN jsonb_build_object(
    'order_number', o.order_number, 'status', o.status, 'type', o.type, 'total', o.total, 'delivery_fee', COALESCE(o.delivery_fee,0),
    'payment_pref', o.payment_pref, 'customer_name', o.customer_name, 'created_at', o.created_at,
    'restaurant', ten.name, 'slug', ten.slug, 'currency', ten.currency, 'prep_min', COALESCE(ten.online_prep_min,30),
    'restaurant_phone', ten.phone,
    'accepted', EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id AND oi.accepted_at IS NOT NULL),
    'delivery_status', o.delivery_status, 'delivered_at', o.delivered_at,
    'rider_name', rd.name, 'rider_phone', rd.phone,
    'review_stars', o.review_stars, 'review_comment', o.review_comment,
    'google_review_url', ten.google_review_url,
    'review_enabled', COALESCE(ten.online_review_enabled, true),
    'sf_enabled', COALESCE(ten.software_feedback_enabled, true),
    'sf_done', EXISTS (SELECT 1 FROM software_feedback sf WHERE sf.order_id = o.id AND NOT sf.is_test),
    'sf_test_done', EXISTS (SELECT 1 FROM software_feedback sf WHERE sf.order_id = o.id AND sf.is_test),
    'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', oi.name, 'quantity', oi.quantity, 'price', oi.price) ORDER BY oi.created_at)
                       FROM order_items oi WHERE oi.order_id = o.id), '[]'::jsonb));
END $$;

GRANT EXECUTE ON FUNCTION submit_software_feedback(TEXT, INT, TEXT, BOOLEAN) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION reset_test_software_feedback(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION find_online_order(TEXT, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION get_online_menu(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION place_online_order(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, NUMERIC, NUMERIC, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION rider_get_orders(TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION rider_update_order(TEXT, UUID, TEXT, NUMERIC, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION get_online_order(TEXT) TO anon, authenticated;


-- ################################################################################
-- PATCH 22 — "Rider COD" payment method for bills (cash the delivery rider collected) + delivery charge on the bill.   Safe to re-run.
-- ################################################################################
ALTER TABLE bills ADD COLUMN IF NOT EXISTS delivery_fee NUMERIC(10,2) DEFAULT 0;
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN SELECT conname FROM pg_constraint
            WHERE conrelid = 'bills'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%payment_method%'
  LOOP EXECUTE format('ALTER TABLE bills DROP CONSTRAINT %I', c.conname); END LOOP;
END $$;
ALTER TABLE bills ADD CONSTRAINT bills_payment_method_check
  CHECK (payment_method IN ('cash','card','mobile','split','qr','bank','rider','room'));


-- ################################################################################
-- PATCH 23 — "My orders": a customer on a new phone proves ONE order (number + phone) and gets his recent orders back.   Safe to re-run.
-- ################################################################################
CREATE OR REPLACE FUNCTION find_online_orders(p_slug TEXT, p_phone TEXT, p_number TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ph TEXT; num TEXT; tid UUID; ok BOOLEAN;
BEGIN
  ph  := right(regexp_replace(COALESCE(p_phone, ''), '[^0-9]', '', 'g'), 9);
  num := regexp_replace(COALESCE(p_number, ''), '[^0-9A-Za-z]', '', 'g');
  IF length(ph) < 7 OR length(num) < 2 THEN RETURN '[]'::jsonb; END IF;
  SELECT id INTO tid FROM tenants WHERE slug = lower(trim(p_slug)) LIMIT 1;
  IF tid IS NULL THEN RETURN '[]'::jsonb; END IF;
  SELECT EXISTS (SELECT 1 FROM orders o WHERE o.tenant_id = tid AND o.source = 'online'
                   AND right(regexp_replace(COALESCE(o.customer_phone, ''), '[^0-9]', '', 'g'), 9) = ph
                   AND regexp_replace(COALESCE(o.order_number, ''), '[^0-9A-Za-z]', '', 'g') ILIKE num) INTO ok;
  IF NOT ok THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((SELECT jsonb_agg(jsonb_build_object('token', x.track_token, 'no', x.order_number, 'at', x.created_at, 'total', x.total, 'type', x.type) ORDER BY x.created_at DESC)
                     FROM (SELECT o.track_token, o.order_number, o.created_at, o.total, o.type FROM orders o
                            WHERE o.tenant_id = tid AND o.source = 'online'
                              AND right(regexp_replace(COALESCE(o.customer_phone, ''), '[^0-9]', '', 'g'), 9) = ph
                            ORDER BY o.created_at DESC LIMIT 30) x), '[]'::jsonb);
END $$;
GRANT EXECUTE ON FUNCTION find_online_orders(TEXT, TEXT, TEXT) TO anon, authenticated;

-- ===== PATCH 24: front desk (stays + room folio) =====
CREATE TABLE IF NOT EXISTS stays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES rooms(id), reservation_id UUID REFERENCES reservations(id) ON DELETE SET NULL,
  guest_name TEXT NOT NULL, guest_phone TEXT, id_no TEXT, guests INT DEFAULT 1, rate NUMERIC(12,2) NOT NULL CHECK (rate >= 0),
  check_in TIMESTAMPTZ NOT NULL DEFAULT now(), expected_out DATE, check_out TIMESTAMPTZ, total NUMERIC(12,2),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')));
CREATE UNIQUE INDEX IF NOT EXISTS stays_one_open ON stays(room_id) WHERE status = 'open';
CREATE TABLE IF NOT EXISTS folio_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  stay_id UUID NOT NULL REFERENCES stays(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK (kind IN ('charge','payment')),
  description TEXT, amount NUMERIC(12,2) NOT NULL CHECK (amount > 0), method TEXT, created_at TIMESTAMPTZ DEFAULT now());
ALTER TABLE stays ENABLE ROW LEVEL SECURITY;
ALTER TABLE folio_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS stays_sel ON stays;
CREATE POLICY stays_sel ON stays FOR SELECT TO authenticated USING (tenant_id = get_tenant_id());
DROP POLICY IF EXISTS stays_ins ON stays;
CREATE POLICY stays_ins ON stays FOR INSERT TO authenticated WITH CHECK (tenant_id = get_tenant_id() AND status = 'open' AND my_role() IN ('owner','manager','receptionist','cashier'));
DROP POLICY IF EXISTS folio_sel ON folio_items;
CREATE POLICY folio_sel ON folio_items FOR SELECT TO authenticated USING (tenant_id = get_tenant_id());
DROP POLICY IF EXISTS folio_ins ON folio_items;
CREATE POLICY folio_ins ON folio_items FOR INSERT TO authenticated WITH CHECK (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager','receptionist','cashier'));

CREATE OR REPLACE FUNCTION stay_check_in() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE rooms SET status = 'occupied' WHERE id = NEW.room_id AND tenant_id = NEW.tenant_id AND status IN ('available','reserved');
  IF NOT FOUND THEN RAISE EXCEPTION 'Room is not available'; END IF;
  UPDATE reservations SET status = 'checked_in' WHERE id = NEW.reservation_id AND tenant_id = NEW.tenant_id;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_stay_check_in ON stays;
CREATE TRIGGER trg_stay_check_in BEFORE INSERT ON stays FOR EACH ROW EXECUTE FUNCTION stay_check_in();

CREATE OR REPLACE FUNCTION folio_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM 1 FROM stays WHERE id = NEW.stay_id AND tenant_id = NEW.tenant_id AND status = 'open' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Stay is closed'; END IF;
  IF NEW.kind = 'payment' AND NEW.method = 'cash' THEN
    INSERT INTO cash_movements (tenant_id, shift_id, type, amount, reason)
    SELECT NEW.tenant_id, id, 'sale', NEW.amount, 'Room payment' FROM cash_shifts
    WHERE tenant_id = NEW.tenant_id AND status = 'open' ORDER BY opened_at DESC LIMIT 1;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_folio_guard ON folio_items;
CREATE TRIGGER trg_folio_guard BEFORE INSERT ON folio_items FOR EACH ROW EXECUTE FUNCTION folio_guard();

CREATE OR REPLACE FUNCTION check_out_stay(p_stay UUID) RETURNS NUMERIC LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s stays; v_total NUMERIC; v_paid NUMERIC;
BEGIN
  SELECT * INTO s FROM stays WHERE id = p_stay AND tenant_id = get_tenant_id() AND status = 'open' FOR UPDATE;
  IF NOT FOUND OR COALESCE(my_role(),'') NOT IN ('owner','manager','receptionist','cashier') THEN RAISE EXCEPTION 'Not allowed'; END IF;
  SELECT s.rate * GREATEST(1, (now() AT TIME ZONE 'Asia/Colombo')::date - (s.check_in AT TIME ZONE 'Asia/Colombo')::date)
    + COALESCE(SUM(amount) FILTER (WHERE kind = 'charge'), 0), COALESCE(SUM(amount) FILTER (WHERE kind = 'payment'), 0)
    INTO v_total, v_paid FROM folio_items WHERE stay_id = s.id;
  IF v_total - v_paid > 0.009 THEN RAISE EXCEPTION 'Balance not paid: %', v_total - v_paid; END IF;
  UPDATE stays SET status = 'closed', check_out = now(), total = v_total WHERE id = s.id;
  UPDATE rooms SET status = 'cleaning' WHERE id = s.room_id;
  UPDATE reservations SET status = 'checked_out' WHERE id = s.reservation_id;
  RETURN v_total;
END $$;
GRANT EXECUTE ON FUNCTION check_out_stay(UUID) TO authenticated;

-- ===== PATCH 25: room bill with service charge / levies / VAT (same order as src/lib/pricing.js) =====
ALTER TABLE stays ADD COLUMN IF NOT EXISTS bill JSONB;
CREATE OR REPLACE FUNCTION stay_bill(p_stay UUID) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s stays; t tenants; lv JSONB; v_levies JSONB := '[]'; v_nights INT; v_charges NUMERIC; v_paid NUMERIC;
  v_sub NUMERIC; v_scr NUMERIC := 0; v_sc NUMERIC; v_run NUMERIC; v_amt NUMERIC; v_rate NUMERIC := 0; v_vat NUMERIC := 0; v_total NUMERIC;
BEGIN
  SELECT * INTO s FROM stays WHERE id = p_stay AND tenant_id = get_tenant_id();
  IF NOT FOUND THEN RAISE EXCEPTION 'Stay not found'; END IF;
  IF s.status = 'closed' AND s.bill IS NOT NULL THEN RETURN s.bill; END IF;
  SELECT * INTO t FROM tenants WHERE id = s.tenant_id;
  v_nights := GREATEST(1, (COALESCE(s.check_out, now()) AT TIME ZONE 'Asia/Colombo')::date - (s.check_in AT TIME ZONE 'Asia/Colombo')::date);
  SELECT COALESCE(SUM(amount) FILTER (WHERE kind = 'charge'), 0), COALESCE(SUM(amount) FILTER (WHERE kind = 'payment'), 0)
    INTO v_charges, v_paid FROM folio_items WHERE stay_id = s.id;
  v_sub := s.rate * v_nights + v_charges;
  IF t.service_charge_enabled IS DISTINCT FROM false AND t.service_charge > 0 AND t.service_charge <= 100 THEN v_scr := t.service_charge; END IF;
  v_sc := round(v_sub * v_scr / 100, 2);
  v_run := v_sub + v_sc;
  FOR lv IN SELECT * FROM jsonb_array_elements(COALESCE(to_jsonb(t.extra_levies), '[]'::jsonb)) LOOP
    CONTINUE WHEN COALESCE((lv->>'rate')::numeric, 0) <= 0 OR lv->>'enabled' = 'false';
    v_amt := round((CASE WHEN lv->>'compound' = 'false' THEN v_sub + v_sc ELSE v_run END) * (lv->>'rate')::numeric / 100, 2);
    v_levies := v_levies || jsonb_build_object('name', COALESCE(lv->>'name', 'Levy'), 'rate', (lv->>'rate')::numeric, 'amount', v_amt);
    v_run := v_run + v_amt;
  END LOOP;
  v_total := v_run;
  IF t.vat_enabled AND COALESCE(t.tax_rate, 0) > 0 THEN
    v_rate := t.tax_rate;
    IF t.prices_include_vat THEN v_vat := round(v_run - v_run / (1 + v_rate / 100), 2);
    ELSE v_vat := round(v_run * v_rate / 100, 2); v_total := v_run + v_vat; END IF;
  END IF;
  RETURN jsonb_build_object('nights', v_nights, 'room', s.rate * v_nights, 'sc_rate', v_scr, 'sc', v_sc, 'levies', v_levies,
    'vat_rate', v_rate, 'vat', v_vat, 'total', v_total, 'paid', v_paid);
END $$;
GRANT EXECUTE ON FUNCTION stay_bill(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION check_out_stay(p_stay UUID) RETURNS NUMERIC LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s stays; b JSONB;
BEGIN
  SELECT * INTO s FROM stays WHERE id = p_stay AND tenant_id = get_tenant_id() AND status = 'open' FOR UPDATE;
  IF NOT FOUND OR COALESCE(my_role(),'') NOT IN ('owner','manager','receptionist','cashier') THEN RAISE EXCEPTION 'Not allowed'; END IF;
  b := stay_bill(p_stay);
  IF (b->>'total')::numeric - (b->>'paid')::numeric > 0.009 THEN RAISE EXCEPTION 'Balance not paid: %', (b->>'total')::numeric - (b->>'paid')::numeric; END IF;
  UPDATE stays SET status = 'closed', check_out = now(), total = (b->>'total')::numeric, bill = b WHERE id = s.id;
  UPDATE rooms SET status = 'cleaning' WHERE id = s.room_id;
  UPDATE reservations SET status = 'checked_out' WHERE id = s.reservation_id;
  RETURN (b->>'total')::numeric;
END $$;

-- ===== PATCH 26: charge a restaurant bill to a room =====
ALTER TABLE folio_items ADD COLUMN IF NOT EXISTS taxed BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE bills ADD COLUMN IF NOT EXISTS stay_id UUID REFERENCES stays(id) ON DELETE SET NULL;
ALTER TABLE bills DROP CONSTRAINT IF EXISTS bills_payment_method_check;
ALTER TABLE bills ADD CONSTRAINT bills_payment_method_check
  CHECK (payment_method IN ('cash','card','mobile','split','qr','bank','rider','room'));
CREATE OR REPLACE FUNCTION stay_bill(p_stay UUID) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s stays; t tenants; lv JSONB; v_levies JSONB := '[]'; v_nights INT; v_charges NUMERIC; v_paid NUMERIC;
  v_sub NUMERIC; v_scr NUMERIC := 0; v_sc NUMERIC; v_run NUMERIC; v_amt NUMERIC; v_rate NUMERIC := 0; v_vat NUMERIC := 0; v_total NUMERIC; v_pre NUMERIC;
BEGIN
  SELECT * INTO s FROM stays WHERE id = p_stay AND tenant_id = get_tenant_id();
  IF NOT FOUND THEN RAISE EXCEPTION 'Stay not found'; END IF;
  IF s.status = 'closed' AND s.bill IS NOT NULL THEN RETURN s.bill; END IF;
  SELECT * INTO t FROM tenants WHERE id = s.tenant_id;
  v_nights := GREATEST(1, (COALESCE(s.check_out, now()) AT TIME ZONE 'Asia/Colombo')::date - (s.check_in AT TIME ZONE 'Asia/Colombo')::date);
  SELECT COALESCE(SUM(amount) FILTER (WHERE kind = 'charge' AND NOT taxed), 0), COALESCE(SUM(amount) FILTER (WHERE kind = 'charge' AND taxed), 0), COALESCE(SUM(amount) FILTER (WHERE kind = 'payment'), 0)
    INTO v_charges, v_pre, v_paid FROM folio_items WHERE stay_id = s.id;
  v_sub := s.rate * v_nights + v_charges;
  IF t.service_charge_enabled IS DISTINCT FROM false AND t.service_charge > 0 AND t.service_charge <= 100 THEN v_scr := t.service_charge; END IF;
  v_sc := round(v_sub * v_scr / 100, 2);
  v_run := v_sub + v_sc;
  FOR lv IN SELECT * FROM jsonb_array_elements(COALESCE(to_jsonb(t.extra_levies), '[]'::jsonb)) LOOP
    CONTINUE WHEN COALESCE((lv->>'rate')::numeric, 0) <= 0 OR lv->>'enabled' = 'false';
    v_amt := round((CASE WHEN lv->>'compound' = 'false' THEN v_sub + v_sc ELSE v_run END) * (lv->>'rate')::numeric / 100, 2);
    v_levies := v_levies || jsonb_build_object('name', COALESCE(lv->>'name', 'Levy'), 'rate', (lv->>'rate')::numeric, 'amount', v_amt);
    v_run := v_run + v_amt;
  END LOOP;
  v_total := v_run;
  IF t.vat_enabled AND COALESCE(t.tax_rate, 0) > 0 THEN
    v_rate := t.tax_rate;
    IF t.prices_include_vat THEN v_vat := round(v_run - v_run / (1 + v_rate / 100), 2);
    ELSE v_vat := round(v_run * v_rate / 100, 2); v_total := v_run + v_vat; END IF;
  END IF;
  v_total := v_total + v_pre;
  RETURN jsonb_build_object('nights', v_nights, 'room', s.rate * v_nights, 'sc_rate', v_scr, 'sc', v_sc, 'levies', v_levies,
    'vat_rate', v_rate, 'vat', v_vat, 'total', v_total, 'paid', v_paid);
END $$;

CREATE OR REPLACE FUNCTION bill_to_room() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.payment_method = 'room' THEN
    IF NEW.stay_id IS NULL THEN RAISE EXCEPTION 'Choose a room'; END IF;
    INSERT INTO folio_items (tenant_id, stay_id, kind, description, amount, taxed)
    VALUES (NEW.tenant_id, NEW.stay_id, 'charge', 'Restaurant ' || NEW.bill_number, NEW.total + COALESCE(NEW.tip, 0), true);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_bill_to_room ON bills;
CREATE TRIGGER trg_bill_to_room AFTER INSERT ON bills FOR EACH ROW EXECUTE FUNCTION bill_to_room();

-- ===== PATCH 27: suppliers, purchase orders, goods received =====
CREATE TABLE IF NOT EXISTS suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL, phone TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  po_no BIGINT GENERATED ALWAYS AS IDENTITY, supplier_id UUID NOT NULL REFERENCES suppliers(id),
  lines JSONB NOT NULL, total NUMERIC(14,2) NOT NULL DEFAULT 0, invoice_no TEXT,
  status TEXT NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered','received','cancelled')),
  created_at TIMESTAMPTZ DEFAULT now(), received_at TIMESTAMPTZ);
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchases ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS suppliers_all ON suppliers;
CREATE POLICY suppliers_all ON suppliers FOR ALL TO authenticated
  USING (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager')) WITH CHECK (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager'));
DROP POLICY IF EXISTS purchases_all ON purchases;
CREATE POLICY purchases_all ON purchases FOR ALL TO authenticated
  USING (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager')) WITH CHECK (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager'));

CREATE OR REPLACE FUNCTION receive_purchase(p_id UUID, p_lines JSONB, p_invoice TEXT DEFAULT NULL)
RETURNS NUMERIC LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE p purchases; l JSONB; q NUMERIC; c NUMERIC; v_total NUMERIC := 0;
BEGIN
  SELECT * INTO p FROM purchases WHERE id = p_id AND tenant_id = get_tenant_id() AND status = 'ordered' FOR UPDATE;
  IF NOT FOUND OR COALESCE(my_role(),'') NOT IN ('owner','manager') THEN RAISE EXCEPTION 'Not allowed'; END IF;
  FOR l IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    q := (l->>'qty')::numeric; c := (l->>'cost')::numeric;
    IF q IS NULL OR c IS NULL OR q < 0 OR c < 0 THEN RAISE EXCEPTION 'Check quantity and price'; END IF;
    CONTINUE WHEN q = 0;
    UPDATE inventory_items SET
      cost_per_unit = round((GREATEST(quantity,0) * COALESCE(cost_per_unit,0) + q * c) / (GREATEST(quantity,0) + q), 2),
      quantity = quantity + q
    WHERE id = (l->>'item_id')::uuid AND tenant_id = p.tenant_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Item not found'; END IF;
    INSERT INTO inventory_log (tenant_id, item_id, type, quantity, reason, staff_id)
    VALUES (p.tenant_id, (l->>'item_id')::uuid, 'in', q, 'GRN PO-' || p.po_no,
      (SELECT id FROM staff WHERE auth_id = auth.uid() AND tenant_id = p.tenant_id LIMIT 1));
    v_total := v_total + q * c;
  END LOOP;
  UPDATE purchases SET status = 'received', lines = p_lines, total = v_total, invoice_no = p_invoice, received_at = now() WHERE id = p.id;
  RETURN v_total;
END $$;
GRANT EXECUTE ON FUNCTION receive_purchase(UUID, JSONB, TEXT) TO authenticated;

-- ===== PATCH 28: banquet / events =====
CREATE TABLE IF NOT EXISTS events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  hall TEXT NOT NULL, event_date DATE NOT NULL, session TEXT NOT NULL CHECK (session IN ('day','night','full')),
  customer TEXT NOT NULL, phone TEXT, guests INT DEFAULT 0, total NUMERIC(14,2) NOT NULL CHECK (total >= 0),
  notes TEXT, status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','done','cancelled')), created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS event_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE, amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL DEFAULT 'cash', created_at TIMESTAMPTZ DEFAULT now());
ALTER TABLE events ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS events_all ON events;
CREATE POLICY events_all ON events FOR ALL TO authenticated
  USING (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager','receptionist','cashier'))
  WITH CHECK (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager','receptionist','cashier'));
DROP POLICY IF EXISTS event_pay_sel ON event_payments;
CREATE POLICY event_pay_sel ON event_payments FOR SELECT TO authenticated USING (tenant_id = get_tenant_id());
DROP POLICY IF EXISTS event_pay_ins ON event_payments;
CREATE POLICY event_pay_ins ON event_payments FOR INSERT TO authenticated
  WITH CHECK (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager','receptionist','cashier'));

CREATE OR REPLACE FUNCTION event_clash() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(NEW.tenant_id::text || NEW.event_date::text));
  IF NEW.status <> 'cancelled' AND EXISTS (SELECT 1 FROM events e WHERE e.id <> NEW.id AND e.tenant_id = NEW.tenant_id
      AND e.status <> 'cancelled' AND e.event_date = NEW.event_date AND lower(trim(e.hall)) = lower(trim(NEW.hall))
      AND (e.session = NEW.session OR 'full' IN (e.session, NEW.session)))
  THEN RAISE EXCEPTION 'Hall is already booked for that time'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_event_clash ON events;
CREATE TRIGGER trg_event_clash BEFORE INSERT OR UPDATE ON events FOR EACH ROW EXECUTE FUNCTION event_clash();

CREATE OR REPLACE FUNCTION event_pay_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM 1 FROM events WHERE id = NEW.event_id AND tenant_id = NEW.tenant_id AND status <> 'cancelled';
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking not found or cancelled'; END IF;
  IF NEW.method = 'cash' THEN
    INSERT INTO cash_movements (tenant_id, shift_id, type, amount, reason)
    SELECT NEW.tenant_id, id, 'sale', NEW.amount, 'Banquet payment' FROM cash_shifts
    WHERE tenant_id = NEW.tenant_id AND status = 'open' ORDER BY opened_at DESC LIMIT 1;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_event_pay ON event_payments;
CREATE TRIGGER trg_event_pay BEFORE INSERT ON event_payments FOR EACH ROW EXECUTE FUNCTION event_pay_guard();

-- ===== PATCH 29: attendance + payroll =====
CREATE TABLE IF NOT EXISTS attendance (
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE, staff_id UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  day DATE NOT NULL, status TEXT NOT NULL CHECK (status IN ('present','half','leave','absent')), PRIMARY KEY (staff_id, day));
CREATE TABLE IF NOT EXISTS payroll (
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE, staff_id UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  month TEXT NOT NULL, basic NUMERIC(12,2) NOT NULL DEFAULT 0, allowance NUMERIC(12,2) NOT NULL DEFAULT 0, ot NUMERIC(12,2) NOT NULL DEFAULT 0,
  nopay NUMERIC(12,2) NOT NULL DEFAULT 0, advance NUMERIC(12,2) NOT NULL DEFAULT 0, epf BOOLEAN NOT NULL DEFAULT true, PRIMARY KEY (staff_id, month));
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS attendance_all ON attendance;
CREATE POLICY attendance_all ON attendance FOR ALL TO authenticated
  USING (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager'))
  WITH CHECK (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager') AND EXISTS (SELECT 1 FROM staff x WHERE x.id = staff_id AND x.tenant_id = attendance.tenant_id));
DROP POLICY IF EXISTS payroll_all ON payroll;
CREATE POLICY payroll_all ON payroll FOR ALL TO authenticated
  USING (tenant_id = get_tenant_id() AND my_role() = 'owner')
  WITH CHECK (tenant_id = get_tenant_id() AND my_role() = 'owner' AND EXISTS (SELECT 1 FROM staff x WHERE x.id = staff_id AND x.tenant_id = payroll.tenant_id));

-- ===== PATCH 30: a void / refund of a room-charged bill is credited back to the open room bill =====
ALTER TABLE folio_items DROP CONSTRAINT IF EXISTS folio_items_amount_check;
ALTER TABLE folio_items ADD CONSTRAINT folio_items_amount_check CHECK (amount > 0 OR (taxed AND amount <> 0));
DROP POLICY IF EXISTS folio_ins ON folio_items;
CREATE POLICY folio_ins ON folio_items FOR INSERT TO authenticated
  WITH CHECK (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager','receptionist','cashier') AND amount > 0 AND NOT taxed);

CREATE OR REPLACE FUNCTION void_room_credit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE b RECORD; v_left NUMERIC; v_amt NUMERIC;
BEGIN
  SELECT x.* INTO b FROM bills x JOIN stays s ON s.id = x.stay_id AND s.status = 'open'
   WHERE x.order_id = NEW.order_id AND x.tenant_id = NEW.tenant_id AND x.payment_method = 'room' ORDER BY x.created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NEW; END IF;
  PERFORM 1 FROM stays WHERE id = b.stay_id FOR UPDATE;
  SELECT COALESCE(SUM(amount), 0) INTO v_left FROM folio_items
   WHERE stay_id = b.stay_id AND taxed AND description IN ('Restaurant ' || b.bill_number, 'Reversal ' || b.bill_number);
  IF NEW.type = 'order_void' THEN v_amt := v_left;
  ELSIF NEW.type = 'refund' THEN v_amt := NEW.amount;
  ELSE SELECT round(b.total * price * quantity / NULLIF(b.subtotal, 0), 2) INTO v_amt FROM order_items WHERE id = NEW.order_item_id AND order_id = NEW.order_id;
  END IF;
  v_amt := LEAST(COALESCE(v_amt, 0), v_left);
  IF v_amt > 0 THEN
    INSERT INTO folio_items (tenant_id, stay_id, kind, description, amount, taxed)
    VALUES (NEW.tenant_id, b.stay_id, 'charge', 'Reversal ' || b.bill_number, -v_amt, true);
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_void_room_credit ON voids;
CREATE TRIGGER trg_void_room_credit AFTER INSERT ON voids FOR EACH ROW EXECUTE FUNCTION void_room_credit();

CREATE OR REPLACE FUNCTION stay_bill(p_stay UUID) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s stays; t tenants; lv JSONB; v_levies JSONB := '[]'; v_nights INT; v_charges NUMERIC; v_paid NUMERIC;
  v_sub NUMERIC; v_scr NUMERIC := 0; v_sc NUMERIC; v_run NUMERIC; v_amt NUMERIC; v_rate NUMERIC := 0; v_vat NUMERIC := 0; v_total NUMERIC; v_pre NUMERIC;
BEGIN
  SELECT * INTO s FROM stays WHERE id = p_stay AND tenant_id = get_tenant_id();
  IF NOT FOUND THEN RAISE EXCEPTION 'Stay not found'; END IF;
  IF s.status = 'closed' AND s.bill IS NOT NULL THEN RETURN s.bill; END IF;
  SELECT * INTO t FROM tenants WHERE id = s.tenant_id;
  v_nights := GREATEST(1, (COALESCE(s.check_out, now()) AT TIME ZONE 'Asia/Colombo')::date - (s.check_in AT TIME ZONE 'Asia/Colombo')::date);
  SELECT COALESCE(SUM(amount) FILTER (WHERE kind = 'charge' AND NOT taxed), 0), COALESCE(SUM(amount) FILTER (WHERE kind = 'charge' AND taxed), 0), COALESCE(SUM(amount) FILTER (WHERE kind = 'payment'), 0)
    INTO v_charges, v_pre, v_paid FROM folio_items WHERE stay_id = s.id;
  v_sub := s.rate * v_nights + v_charges;
  IF t.service_charge_enabled IS DISTINCT FROM false AND t.service_charge > 0 AND t.service_charge <= 100 THEN v_scr := t.service_charge; END IF;
  v_sc := round(v_sub * v_scr / 100, 2);
  v_run := v_sub + v_sc;
  FOR lv IN SELECT * FROM jsonb_array_elements(COALESCE(to_jsonb(t.extra_levies), '[]'::jsonb)) LOOP
    CONTINUE WHEN COALESCE((lv->>'rate')::numeric, 0) <= 0 OR lv->>'enabled' = 'false';
    v_amt := round((CASE WHEN lv->>'compound' = 'false' THEN v_sub + v_sc ELSE v_run END) * (lv->>'rate')::numeric / 100, 2);
    v_levies := v_levies || jsonb_build_object('name', COALESCE(lv->>'name', 'Levy'), 'rate', (lv->>'rate')::numeric, 'amount', v_amt);
    v_run := v_run + v_amt;
  END LOOP;
  v_total := v_run;
  IF t.vat_enabled AND COALESCE(t.tax_rate, 0) > 0 THEN
    v_rate := t.tax_rate;
    IF t.prices_include_vat THEN v_vat := round(v_run - v_run / (1 + v_rate / 100), 2);
    ELSE v_vat := round(v_run * v_rate / 100, 2); v_total := v_run + v_vat; END IF;
  END IF;
  v_total := v_total + v_pre;
  RETURN jsonb_build_object('nights', v_nights, 'room', s.rate * v_nights, 'sc_rate', v_scr, 'sc', v_sc, 'levies', v_levies,
    'vat_rate', v_rate, 'vat', v_vat, 'total', v_total, 'paid', v_paid, 'taxable', v_sub, 'vat_incl', COALESCE(t.prices_include_vat, false));
END $$;

-- ===== PATCH 31: no double booking of a room =====
CREATE OR REPLACE FUNCTION room_reservation_clash() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a DATE; b DATE; today DATE := (now() AT TIME ZONE 'Asia/Colombo')::date;
BEGIN
  IF NEW.type <> 'room' OR NEW.room_id IS NULL OR NEW.status <> 'confirmed' THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(NEW.room_id::text));
  a := (NEW.date_from AT TIME ZONE 'Asia/Colombo')::date;
  b := GREATEST(COALESCE((NEW.date_to AT TIME ZONE 'Asia/Colombo')::date, a + 1), a + 1);
  IF EXISTS (SELECT 1 FROM reservations r WHERE r.id <> NEW.id AND r.tenant_id = NEW.tenant_id AND r.room_id = NEW.room_id
      AND r.type = 'room' AND r.status = 'confirmed'
      AND (r.date_from AT TIME ZONE 'Asia/Colombo')::date < b
      AND GREATEST(COALESCE((r.date_to AT TIME ZONE 'Asia/Colombo')::date, (r.date_from AT TIME ZONE 'Asia/Colombo')::date + 1), (r.date_from AT TIME ZONE 'Asia/Colombo')::date + 1) > a)
  THEN RAISE EXCEPTION 'This room is already reserved for those dates'; END IF;
  IF EXISTS (SELECT 1 FROM stays s WHERE s.tenant_id = NEW.tenant_id AND s.room_id = NEW.room_id AND s.status = 'open'
      AND (s.check_in AT TIME ZONE 'Asia/Colombo')::date < b
      AND CASE WHEN s.expected_out IS NULL THEN today + 1
          ELSE GREATEST(s.expected_out, (s.check_in AT TIME ZONE 'Asia/Colombo')::date + 1, today) END > a)
  THEN RAISE EXCEPTION 'This room is occupied on those dates'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_room_reservation_clash ON reservations;
CREATE TRIGGER trg_room_reservation_clash BEFORE INSERT OR UPDATE ON reservations FOR EACH ROW EXECUTE FUNCTION room_reservation_clash();

CREATE OR REPLACE FUNCTION stay_reservation_clash() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE today DATE := (now() AT TIME ZONE 'Asia/Colombo')::date;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext(NEW.room_id::text));
  IF EXISTS (SELECT 1 FROM reservations r WHERE r.tenant_id = NEW.tenant_id AND r.room_id = NEW.room_id AND r.type = 'room'
      AND r.status = 'confirmed' AND r.id IS DISTINCT FROM NEW.reservation_id
      AND (r.date_from AT TIME ZONE 'Asia/Colombo')::date < GREATEST(COALESCE(NEW.expected_out, today + 1), today + 1)
      AND GREATEST(COALESCE((r.date_to AT TIME ZONE 'Asia/Colombo')::date, (r.date_from AT TIME ZONE 'Asia/Colombo')::date + 1), (r.date_from AT TIME ZONE 'Asia/Colombo')::date + 1) > today)
  THEN RAISE EXCEPTION 'Another guest has reserved this room for those dates'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_stay_reservation_clash ON stays;
CREATE TRIGGER trg_stay_reservation_clash BEFORE INSERT ON stays FOR EACH ROW EXECUTE FUNCTION stay_reservation_clash();

-- ===== PATCH 32: rooms occupied without a Front Desk stay also block reservations =====
CREATE OR REPLACE FUNCTION room_reservation_clash() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a DATE; b DATE; today DATE := (now() AT TIME ZONE 'Asia/Colombo')::date;
BEGIN
  IF NEW.type <> 'room' OR NEW.room_id IS NULL OR NEW.status <> 'confirmed' THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(NEW.room_id::text));
  a := (NEW.date_from AT TIME ZONE 'Asia/Colombo')::date;
  b := GREATEST(COALESCE((NEW.date_to AT TIME ZONE 'Asia/Colombo')::date, a + 1), a + 1);
  IF EXISTS (SELECT 1 FROM reservations r WHERE r.id <> NEW.id AND r.tenant_id = NEW.tenant_id AND r.room_id = NEW.room_id
      AND r.type = 'room' AND (r.status = 'confirmed' OR (r.status = 'checked_in'
        AND NOT EXISTS (SELECT 1 FROM stays x WHERE x.reservation_id = r.id)))
      AND (r.date_from AT TIME ZONE 'Asia/Colombo')::date < b
      AND GREATEST(COALESCE((r.date_to AT TIME ZONE 'Asia/Colombo')::date, (r.date_from AT TIME ZONE 'Asia/Colombo')::date + 1), (r.date_from AT TIME ZONE 'Asia/Colombo')::date + 1) > a)
  THEN RAISE EXCEPTION 'This room is already reserved for those dates'; END IF;
  IF EXISTS (SELECT 1 FROM stays s WHERE s.tenant_id = NEW.tenant_id AND s.room_id = NEW.room_id AND s.status = 'open'
      AND (s.check_in AT TIME ZONE 'Asia/Colombo')::date < b
      AND CASE WHEN s.expected_out IS NULL THEN today + 1
          ELSE GREATEST(s.expected_out, (s.check_in AT TIME ZONE 'Asia/Colombo')::date + 1, today) END > a)
  THEN RAISE EXCEPTION 'This room is occupied on those dates'; END IF;
  IF a <= today AND b > today AND EXISTS (SELECT 1 FROM rooms m WHERE m.id = NEW.room_id AND m.status = 'occupied')
     AND NOT EXISTS (SELECT 1 FROM stays s WHERE s.room_id = NEW.room_id AND s.status = 'open')
  THEN RAISE EXCEPTION 'This room is marked occupied'; END IF;
  RETURN NEW;
END $$;

-- ===== PATCH 33: audit log (written only by the database, readable by the owner) =====
CREATE TABLE IF NOT EXISTS audit_log (
  id BIGSERIAL PRIMARY KEY, tenant_id UUID NOT NULL, staff_name TEXT, area TEXT, action TEXT, detail TEXT, amount NUMERIC, created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS audit_log_time ON audit_log(tenant_id, created_at);
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS audit_sel ON audit_log;
CREATE POLICY audit_sel ON audit_log FOR SELECT TO authenticated USING (tenant_id = get_tenant_id() AND my_role() = 'owner');

CREATE OR REPLACE FUNCTION audit_row() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o JSONB; n JSONB; r JSONB; act TEXT; det TEXT; amt NUMERIC;
BEGIN
  BEGIN   -- logging must never block the sale itself
    IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD); END IF;
    IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW); END IF;
    r := COALESCE(n, o);
    IF TG_TABLE_NAME = 'voids' THEN act := r->>'type'; det := r->>'reason'; amt := (r->>'amount')::numeric;
    ELSIF TG_TABLE_NAME = 'bills' THEN
      IF TG_OP = 'INSERT' AND COALESCE((n->>'discount')::numeric, 0) > 0 THEN act := 'discount'; det := n->>'bill_number'; amt := (n->>'discount')::numeric;
      ELSIF TG_OP = 'DELETE' THEN act := 'bill deleted'; det := o->>'bill_number'; amt := (o->>'total')::numeric;
      ELSIF TG_OP = 'UPDATE' AND (o->>'total') IS DISTINCT FROM (n->>'total') THEN act := 'bill changed'; det := (n->>'bill_number') || ': ' || (o->>'total') || ' → ' || (n->>'total'); amt := (n->>'total')::numeric; END IF;
    ELSIF TG_TABLE_NAME = 'menu_items' THEN
      IF TG_OP = 'DELETE' THEN act := 'menu item deleted'; det := o->>'name'; amt := (o->>'price')::numeric;
      ELSIF TG_OP = 'UPDATE' AND (o->>'price') IS DISTINCT FROM (n->>'price') THEN act := 'price changed'; det := (n->>'name') || ': ' || (o->>'price') || ' → ' || (n->>'price'); amt := (n->>'price')::numeric; END IF;
    ELSIF TG_TABLE_NAME = 'staff' THEN
      IF TG_OP = 'INSERT' THEN act := 'staff added'; ELSIF TG_OP = 'DELETE' THEN act := 'staff removed';
      ELSIF (o->>'role') IS DISTINCT FROM (n->>'role') OR (o->>'active') IS DISTINCT FROM (n->>'active') THEN act := 'staff changed'; END IF;
      det := (r->>'name') || ' · ' || (r->>'role') || CASE WHEN r->>'active' = 'false' THEN ' (inactive)' ELSE '' END;
    ELSIF TG_TABLE_NAME = 'reservations' THEN
      IF TG_OP = 'DELETE' THEN act := 'reservation deleted'; ELSIF n->>'status' = 'cancelled' AND o->>'status' <> 'cancelled' THEN act := 'reservation cancelled'; END IF;
      det := r->>'guest_name';
    ELSIF TG_TABLE_NAME = 'cash_movements' THEN
      IF r->>'type' <> 'sale' THEN act := 'cash ' || (r->>'type'); det := r->>'reason'; amt := (r->>'amount')::numeric; END IF;
    END IF;
    IF act IS NOT NULL THEN
      INSERT INTO audit_log (tenant_id, staff_name, area, action, detail, amount)
      VALUES ((r->>'tenant_id')::uuid, COALESCE((SELECT name FROM staff WHERE auth_id = auth.uid() LIMIT 1), CASE WHEN is_platform_admin() THEN 'SmartBiz admin' END), TG_TABLE_NAME, act, det, amt);
    END IF;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'audit failed: %', SQLERRM;
  END;
  RETURN NULL;
END $$;
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['voids','bills','menu_items','staff','reservations','cash_movements'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_audit ON %I', t);
    EXECUTE format('CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION audit_row()', t);
  END LOOP;
END $$;

-- ===== PATCH 34: only the owner gives owner/manager access; plan + modules only by SmartBiz; copy menu =====
CREATE OR REPLACE FUNCTION staff_role_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE me TEXT; tid UUID; high BOOLEAN := false;
BEGIN
  -- SQL Editor (no JWT) and SmartBiz Super Admin may do anything
  IF auth.uid() IS NULL OR is_platform_admin() THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN tid := OLD.tenant_id; ELSE tid := NEW.tenant_id; END IF;
  SELECT role INTO me FROM staff WHERE auth_id = auth.uid() AND tenant_id = tid AND active IS NOT FALSE LIMIT 1;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.auth_id IS DISTINCT FROM OLD.auth_id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
      RAISE EXCEPTION 'The login of a staff member cannot be changed'; END IF;
    IF OLD.auth_id = auth.uid() AND (NEW.role IS DISTINCT FROM OLD.role OR NEW.active IS DISTINCT FROM OLD.active) THEN
      RAISE EXCEPTION 'You cannot change your own role or status'; END IF;
  END IF;
  -- logins are linked only through create_staff_login(), never by a direct API insert
  IF TG_OP = 'INSERT' AND NEW.auth_id IS NOT NULL AND current_user IN ('anon','authenticated') THEN
    RAISE EXCEPTION 'Create logins from the Staff page'; END IF;

  IF TG_OP <> 'INSERT' THEN high := OLD.role IN ('owner','manager') AND OLD.auth_id IS DISTINCT FROM auth.uid(); END IF;
  IF TG_OP = 'INSERT' THEN high := NEW.role IN ('owner','manager'); END IF;
  IF TG_OP = 'UPDATE' THEN high := high OR (NEW.role IS DISTINCT FROM OLD.role AND NEW.role IN ('owner','manager')); END IF;
  IF TG_OP = 'DELETE' THEN high := OLD.role IN ('owner','manager'); END IF;
  IF high AND me IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION 'Only the owner can manage owner / manager accounts'; END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_staff_role_guard ON staff;
CREATE TRIGGER trg_staff_role_guard BEFORE INSERT OR UPDATE OR DELETE ON staff
  FOR EACH ROW EXECUTE FUNCTION staff_role_guard();

CREATE OR REPLACE FUNCTION tenant_plan_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT is_platform_admin() AND
     (NEW.plan IS DISTINCT FROM OLD.plan OR NEW.features IS DISTINCT FROM OLD.features
      OR NEW.active IS DISTINCT FROM OLD.active OR NEW.slug IS DISTINCT FROM OLD.slug) THEN
    RAISE EXCEPTION 'Only SmartBiz can change plan, modules, status or link';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_tenant_plan_guard ON tenants;
CREATE TRIGGER trg_tenant_plan_guard BEFORE UPDATE ON tenants FOR EACH ROW EXECUTE FUNCTION tenant_plan_guard();

-- Copy the menu (categories, items, modifiers) into an EMPTY restaurant. SQL Editor only.
CREATE OR REPLACE FUNCTION copy_menu(p_from_slug TEXT, p_to_slug TEXT)
RETURNS TEXT LANGUAGE plpgsql SET search_path = public AS $$
DECLARE f UUID; t UUID; r RECORD; nid UUID; cats JSONB := '{}'; items JSONB := '{}'; grps JSONB := '{}'; n INT := 0;
BEGIN
  SELECT id INTO f FROM tenants WHERE slug = p_from_slug;
  SELECT id INTO t FROM tenants WHERE slug = p_to_slug;
  IF f IS NULL OR t IS NULL OR f = t THEN RAISE EXCEPTION 'Check the two slugs'; END IF;
  IF EXISTS (SELECT 1 FROM menu_items WHERE tenant_id = t) OR EXISTS (SELECT 1 FROM menu_categories WHERE tenant_id = t) THEN
    RAISE EXCEPTION 'The target restaurant already has a menu'; END IF;
  FOR r IN SELECT * FROM menu_categories WHERE tenant_id = f LOOP
    nid := gen_random_uuid(); cats := cats || jsonb_build_object(r.id::text, nid);
    INSERT INTO menu_categories SELECT * FROM jsonb_populate_record(NULL::menu_categories,
      to_jsonb(r) || jsonb_build_object('id', nid, 'tenant_id', t));
  END LOOP;
  FOR r IN SELECT * FROM menu_items WHERE tenant_id = f LOOP
    nid := gen_random_uuid(); items := items || jsonb_build_object(r.id::text, nid); n := n + 1;
    INSERT INTO menu_items SELECT * FROM jsonb_populate_record(NULL::menu_items,
      to_jsonb(r) || jsonb_build_object('id', nid, 'tenant_id', t, 'category_id', cats->>(r.category_id::text)));
  END LOOP;
  FOR r IN SELECT * FROM modifier_groups WHERE tenant_id = f LOOP
    nid := gen_random_uuid(); grps := grps || jsonb_build_object(r.id::text, nid);
    INSERT INTO modifier_groups SELECT * FROM jsonb_populate_record(NULL::modifier_groups,
      to_jsonb(r) || jsonb_build_object('id', nid, 'tenant_id', t));
  END LOOP;
  FOR r IN SELECT * FROM modifiers WHERE tenant_id = f AND grps ? group_id::text LOOP
    INSERT INTO modifiers SELECT * FROM jsonb_populate_record(NULL::modifiers,
      to_jsonb(r) || jsonb_build_object('id', gen_random_uuid(), 'tenant_id', t, 'group_id', grps->>(r.group_id::text)));
  END LOOP;
  INSERT INTO menu_item_modifier_groups (menu_item_id, group_id)
    SELECT (items->>(m.menu_item_id::text))::uuid, (grps->>(m.group_id::text))::uuid FROM menu_item_modifier_groups m
    WHERE items ? m.menu_item_id::text AND grps ? m.group_id::text;
  RETURN n || ' items copied';
END $$;
REVOKE ALL ON FUNCTION copy_menu(TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- ===== PATCH 35: user-login limit per restaurant (default 5, set by SmartBiz only) =====
ALTER TABLE tenant_billing ADD COLUMN IF NOT EXISTS max_users INT NOT NULL DEFAULT 5;

-- logins in use; one owner login is free
CREATE OR REPLACE FUNCTION tenant_logins_used(p_tid UUID) RETURNS INT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (count(*) - LEAST(1, count(*) FILTER (WHERE role = 'owner')))::int
  FROM staff WHERE tenant_id = p_tid AND auth_id IS NOT NULL AND active IS NOT FALSE;
$$;
REVOKE ALL ON FUNCTION tenant_logins_used(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION staff_limit_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE mx INT;
BEGIN
  IF auth.uid() IS NULL OR is_platform_admin() THEN RETURN NULL; END IF;
  IF NEW.auth_id IS NULL OR NEW.active IS FALSE THEN RETURN NULL; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.auth_id IS NOT NULL AND OLD.active IS NOT FALSE THEN RETURN NULL; END IF;  -- already counted
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext(NEW.tenant_id::text));
  SELECT COALESCE((SELECT max_users FROM tenant_billing WHERE tenant_id = NEW.tenant_id), 5) INTO mx;
  IF tenant_logins_used(NEW.tenant_id) > mx THEN
    RAISE EXCEPTION 'User limit (%) reached. Contact SmartBiz Super Admin.', mx; END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_staff_limit ON staff;
CREATE TRIGGER trg_staff_limit AFTER INSERT OR UPDATE ON staff
  FOR EACH ROW EXECUTE FUNCTION staff_limit_guard();

CREATE OR REPLACE FUNCTION my_user_limit() RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'max', COALESCE((SELECT max_users FROM tenant_billing WHERE tenant_id = get_tenant_id()), 5),
    'used', tenant_logins_used(get_tenant_id()));
$$;
GRANT EXECUTE ON FUNCTION my_user_limit() TO authenticated;

-- Super Admin: read (p_max NULL) or set the limit
CREATE OR REPLACE FUNCTION admin_user_limit(p_id UUID, p_max INT DEFAULT NULL) RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF p_max IS NOT NULL THEN
    INSERT INTO tenant_billing (tenant_id, max_users) VALUES (p_id, GREATEST(p_max, 0))
    ON CONFLICT (tenant_id) DO UPDATE SET max_users = EXCLUDED.max_users, updated_at = now();
  END IF;
  RETURN COALESCE((SELECT max_users FROM tenant_billing WHERE tenant_id = p_id), 5);
END $$;
GRANT EXECUTE ON FUNCTION admin_user_limit(UUID, INT) TO authenticated;

-- ===== PATCH 36: owner's automatic backup (read-only export with a secret key) =====
CREATE TABLE IF NOT EXISTS tenant_backup_keys (
  tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  key_hash TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
ALTER TABLE tenant_backup_keys ENABLE ROW LEVEL SECURITY;   -- no policies: functions only

CREATE OR REPLACE FUNCTION create_backup_key() RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t UUID; k TEXT;
BEGIN
  SELECT tenant_id INTO t FROM staff WHERE auth_id = auth.uid() AND role = 'owner' AND active IS NOT FALSE LIMIT 1;
  IF t IS NULL THEN RAISE EXCEPTION 'Only the owner can set up backup'; END IF;
  k := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  INSERT INTO tenant_backup_keys (tenant_id, key_hash) VALUES (t, encode(sha256(convert_to(k,'UTF8')),'hex'))
  ON CONFLICT (tenant_id) DO UPDATE SET key_hash = EXCLUDED.key_hash, created_at = now();
  RETURN k;   -- shown once; a new key cancels the old one
END $$;
REVOKE ALL ON FUNCTION create_backup_key() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION create_backup_key() TO authenticated;

-- p_table NULL → list of tables; otherwise up to 1000 rows of that table for the key's restaurant
CREATE OR REPLACE FUNCTION export_backup(p_key TEXT, p_table TEXT DEFAULT NULL, p_offset INT DEFAULT 0)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE t UUID; names TEXT[]; cond TEXT; res JSONB;
BEGIN
  SELECT tenant_id INTO t FROM tenant_backup_keys WHERE key_hash = encode(sha256(convert_to(COALESCE(p_key,''),'UTF8')),'hex');
  IF t IS NULL THEN RAISE EXCEPTION 'Invalid backup key'; END IF;
  SELECT array_agg(c.table_name::text ORDER BY c.table_name) INTO names
    FROM information_schema.columns c JOIN information_schema.tables x USING (table_schema, table_name)
    WHERE c.table_schema = 'public' AND c.column_name = 'tenant_id' AND x.table_type = 'BASE TABLE'
      AND c.table_name NOT IN ('platform_admins','tenant_billing','tenant_backup_keys','sync_queue');
  names := names || ARRAY['menu_item_modifier_groups','order_item_modifiers'];
  IF p_table IS NULL THEN RETURN to_jsonb(names); END IF;
  IF NOT p_table = ANY(names) THEN RAISE EXCEPTION 'Unknown table'; END IF;
  cond := CASE p_table
    WHEN 'menu_item_modifier_groups' THEN 'r.menu_item_id IN (SELECT id FROM menu_items WHERE tenant_id = $1)'
    WHEN 'order_item_modifiers' THEN 'r.order_item_id IN (SELECT id FROM order_items WHERE tenant_id = $1)'
    WHEN 'audit_log' THEN 'r.tenant_id = $1 AND r.area <> ''admin'''
    ELSE 'r.tenant_id = $1' END;
  -- logins, PINs and private links are never exported
  EXECUTE format('SELECT COALESCE(jsonb_agg(to_jsonb(q) - ARRAY[''pin'',''auth_id'',''token'',''track_token'',''qr_code'',''push_sub'']), ''[]''::jsonb)
                  FROM (SELECT r.* FROM %I r WHERE %s ORDER BY r.ctid LIMIT 1000 OFFSET $2) q', p_table, cond)
    INTO res USING t, GREATEST(p_offset, 0);
  RETURN res;
END $$;
GRANT EXECUTE ON FUNCTION export_backup(TEXT, TEXT, INT) TO anon, authenticated;

-- ===== PATCH 37: Super Admin audit log + overview =====
DELETE FROM audit_log WHERE area = 'menu_items' AND action = 'price changed' AND detail IS NULL;  -- false rows from an old bug

-- SmartBiz-only entries (area 'admin') are hidden from restaurant owners
DROP POLICY IF EXISTS audit_sel ON audit_log;
CREATE POLICY audit_sel ON audit_log FOR SELECT TO authenticated
  USING (tenant_id = get_tenant_id() AND my_role() = 'owner' AND area <> 'admin');

CREATE OR REPLACE FUNCTION audit_admin_row() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o JSONB := '{}'; n JSONB := '{}'; r JSONB; tid UUID; det TEXT; act TEXT;
BEGIN
  BEGIN   -- logging must never block the change
    IF TG_OP <> 'INSERT' THEN o := to_jsonb(OLD); END IF;
    IF TG_OP <> 'DELETE' THEN n := to_jsonb(NEW); END IF;
    r := CASE WHEN TG_OP = 'DELETE' THEN o ELSE n END;
    IF TG_TABLE_NAME = 'tenants' THEN
      tid := (r->>'id')::uuid;
      IF TG_OP = 'INSERT' THEN act := 'restaurant created'; det := r->>'name';
      ELSIF TG_OP = 'DELETE' THEN act := 'restaurant deleted'; det := r->>'name';
      ELSE act := 'restaurant changed';
        SELECT string_agg(k || ': ' || COALESCE(o->>k,'-') || ' → ' || COALESCE(n->>k,'-'), '; ') INTO det
          FROM unnest(ARRAY['name','slug','plan','features','active']) k WHERE o->k IS DISTINCT FROM n->k;
      END IF;
    ELSE
      tid := (r->>'tenant_id')::uuid; act := 'billing / limits';
      SELECT string_agg(k || ': ' || COALESCE(o->>k,'-') || ' → ' || COALESCE(n->>k,'-'), '; ') INTO det
        FROM jsonb_object_keys(r) k WHERE k NOT IN ('tenant_id','updated_at') AND o->k IS DISTINCT FROM n->k;
    END IF;
    IF det IS NOT NULL THEN
      INSERT INTO audit_log (tenant_id, staff_name, area, action, detail)
      VALUES (tid, COALESCE((SELECT email FROM auth.users WHERE id = auth.uid()), 'SQL Editor'), 'admin', act, det);
    END IF;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'audit failed: %', SQLERRM;
  END;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_audit_admin ON tenants;
CREATE TRIGGER trg_audit_admin AFTER INSERT OR UPDATE OR DELETE ON tenants FOR EACH ROW EXECUTE FUNCTION audit_admin_row();
DROP TRIGGER IF EXISTS trg_audit_admin ON tenant_billing;
CREATE TRIGGER trg_audit_admin AFTER INSERT OR UPDATE ON tenant_billing FOR EACH ROW EXECUTE FUNCTION audit_admin_row();

CREATE OR REPLACE FUNCTION admin_audit(p_tenant UUID DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(to_jsonb(q)) FROM (
    SELECT a.id, a.created_at, a.staff_name, a.area, a.action, a.detail, a.amount, t.name AS restaurant
    FROM audit_log a LEFT JOIN tenants t ON t.id = a.tenant_id
    WHERE p_tenant IS NULL OR a.tenant_id = p_tenant ORDER BY a.created_at DESC, a.id DESC LIMIT 300) q), '[]'::jsonb);
END $$;
GRANT EXECUTE ON FUNCTION admin_audit(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION admin_overview() RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  RETURN COALESCE((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.orders30 DESC, q.name) FROM (
    SELECT t.id, t.name, t.active, tenant_logins_used(t.id) AS logins,
      (SELECT count(*) FROM orders o WHERE o.tenant_id = t.id AND o.created_at > now() - interval '30 days') AS orders30,
      (SELECT max(o.created_at) FROM orders o WHERE o.tenant_id = t.id) AS last_order
    FROM tenants t) q), '[]'::jsonb);
END $$;
GRANT EXECUTE ON FUNCTION admin_overview() TO authenticated;

-- ===== PATCH 38: log more deletions + Super Admin profile =====
CREATE OR REPLACE FUNCTION audit_delete_row() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o JSONB := to_jsonb(OLD);
BEGIN
  BEGIN   -- logging must never block the delete
    IF EXISTS (SELECT 1 FROM tenants WHERE id = (o->>'tenant_id')::uuid) THEN
      INSERT INTO audit_log (tenant_id, staff_name, area, action, detail, amount)
      VALUES ((o->>'tenant_id')::uuid,
        COALESCE((SELECT name FROM staff WHERE auth_id = auth.uid() LIMIT 1), CASE WHEN is_platform_admin() THEN 'SmartBiz admin' END),
        TG_TABLE_NAME, replace(TG_TABLE_NAME, '_', ' ') || ' deleted',
        COALESCE(o->>'name', o->>'order_number', o->>'table_number', o->>'room_number', o->>'customer', o->>'id'),
        COALESCE(o->>'total', o->>'amount')::numeric);
    END IF;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'audit failed: %', SQLERRM;
  END;
  RETURN NULL;
END $$;
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['orders','inventory_items','customers','rooms','restaurant_tables','menu_categories','suppliers','purchases','events','event_payments','stays','delivery_riders'] LOOP
    IF to_regclass('public.'||t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_del ON %I', t);
      EXECUTE format('CREATE TRIGGER trg_audit_del AFTER DELETE ON %I FOR EACH ROW EXECUTE FUNCTION audit_delete_row()', t);
    END IF;
  END LOOP;
END $$;

ALTER TABLE platform_admins ADD COLUMN IF NOT EXISTS profile JSONB NOT NULL DEFAULT '{}';
CREATE OR REPLACE FUNCTION admin_profile(p JSONB DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Not allowed'; END IF;
  IF p IS NOT NULL THEN
    IF length(p::text) > 300000 THEN RAISE EXCEPTION 'Photo is too large'; END IF;
    UPDATE platform_admins SET profile = p WHERE auth_id = auth.uid();
  END IF;
  RETURN (SELECT profile FROM platform_admins WHERE auth_id = auth.uid());
END $$;
GRANT EXECUTE ON FUNCTION admin_profile(JSONB) TO authenticated;

-- ===== PATCH 39: website address for bill headers =====
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS website TEXT;

-- ===== PATCH 40: more supplier details =====
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE suppliers ADD COLUMN IF NOT EXISTS notes TEXT;

-- ===== PATCH 41: own profile, auto-saved customers, banquet menu packages =====
CREATE OR REPLACE FUNCTION update_my_profile(p_name TEXT, p_phone TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF COALESCE(trim(p_name), '') = '' THEN RAISE EXCEPTION 'Name is required'; END IF;
  UPDATE staff SET name = left(trim(p_name), 80), phone = NULLIF(left(trim(COALESCE(p_phone,'')), 30), '') WHERE auth_id = auth.uid();
END $$;
GRANT EXECUTE ON FUNCTION update_my_profile(TEXT, TEXT) TO authenticated;

ALTER TABLE customers ADD COLUMN IF NOT EXISTS id_no TEXT;
-- guests, banquet and online-order customers are saved by phone or NIC/passport
CREATE OR REPLACE FUNCTION save_customer_row() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r JSONB := to_jsonb(NEW); nm TEXT; ph TEXT; idn TEXT; tid UUID; cid UUID;
BEGIN
  BEGIN   -- must never block the booking or order
    nm := NULLIF(trim(COALESCE(r->>'guest_name', r->>'customer_name', r->>'customer', '')), '');
    ph := NULLIF(trim(COALESCE(r->>'guest_phone', r->>'customer_phone', r->>'phone', '')), '');
    idn := NULLIF(trim(COALESCE(r->>'id_no', '')), '');
    tid := (r->>'tenant_id')::uuid;
    IF nm IS NULL OR (ph IS NULL AND idn IS NULL) THEN RETURN NULL; END IF;
    SELECT id INTO cid FROM customers WHERE tenant_id = tid AND ((ph IS NOT NULL AND phone = ph) OR (idn IS NOT NULL AND id_no = idn)) LIMIT 1;
    IF cid IS NULL THEN INSERT INTO customers (tenant_id, name, phone, id_no) VALUES (tid, nm, ph, idn);
    ELSE UPDATE customers SET id_no = COALESCE(id_no, idn), phone = COALESCE(phone, ph) WHERE id = cid; END IF;
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'customer save failed: %', SQLERRM;
  END;
  RETURN NULL;
END $$;
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['stays','events','orders'] LOOP
    IF to_regclass('public.'||t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_save_customer ON %I', t);
      EXECUTE format('CREATE TRIGGER trg_save_customer AFTER INSERT ON %I FOR EACH ROW EXECUTE FUNCTION save_customer_row()', t);
    END IF;
  END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS banquet_packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL, price NUMERIC(12,2) NOT NULL CHECK (price >= 0), items TEXT, created_at TIMESTAMPTZ DEFAULT now());
ALTER TABLE banquet_packages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS bpk_sel ON banquet_packages;
CREATE POLICY bpk_sel ON banquet_packages FOR SELECT TO authenticated USING (tenant_id = get_tenant_id());
DROP POLICY IF EXISTS bpk_write ON banquet_packages;
CREATE POLICY bpk_write ON banquet_packages FOR ALL TO authenticated
  USING (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager'))
  WITH CHECK (tenant_id = get_tenant_id() AND my_role() IN ('owner','manager'));

-- ===== PATCH 42: banquet menu on the bill + guest register details =====
ALTER TABLE events ADD COLUMN IF NOT EXISTS menu_name TEXT;
ALTER TABLE events ADD COLUMN IF NOT EXISTS menu_price NUMERIC(12,2);
ALTER TABLE events ADD COLUMN IF NOT EXISTS menu_items TEXT;
ALTER TABLE stays ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE stays ADD COLUMN IF NOT EXISTS nationality TEXT;
