// src/pages/InventoryPage.jsx
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useStore } from '../store/useStore'
import toast from 'react-hot-toast'
import { Plus, RefreshCw, Search, X, Pencil, Trash2, ArrowUpDown, AlertTriangle, Package, ClipboardList, ChefHat, Truck } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { RecipesTab, IssueTab } from './InventoryExtras'
import SuppliersTab from './SuppliersTab'
import './InventoryPage.css'

const UNITS      = ['kg','g','L','ml','pcs','dozen','box','bottle','bag','can']
const CATEGORIES = ['general','food','beverage','cleaning','packaging','equipment','other']
const EMPTY_ITEM = { name:'', category:'general', unit:'kg', quantity:0, min_quantity:0, cost_per_unit:0, supplier:'' }
const EMPTY_LOG  = { type:'in', quantity:'', reason:'' }

export default function InventoryPage() {
  const { tenant, staff } = useStore()
  const { t } = useI18n()
  const [items,     setItems]     = useState([])
  const [log,       setLog]       = useState([])
  const [loading,   setLoading]   = useState(true)
  const [activeTab, setActiveTab] = useState('stock')
  const [search,    setSearch]    = useState('')
  const [filterCat, setFilterCat] = useState('all')
  const [filterStock,setFilterStock] = useState('all')
  const [itemModal,  setItemModal]  = useState(null)
  const [logModal,   setLogModal]   = useState(null)
  const [delConfirm, setDelConfirm] = useState(null)
  const [openId,     setOpenId]     = useState(null)   // phone list: tapped item
  const [suppliers,  setSuppliers]  = useState([])
  const [newSup,     setNewSup]     = useState(null)   // { name, phone } while adding a supplier
  const [filterSup,  setFilterSup]  = useState('all')
  const [itemForm,   setItemForm]   = useState(EMPTY_ITEM)
  const [logForm,    setLogForm]    = useState(EMPTY_LOG)
  const [saving,     setSaving]     = useState(false)

  useEffect(() => { if (tenant?.id) loadAll() }, [tenant?.id])

  async function loadAll() {
    setLoading(true)
    try {
      const [itemRes, logRes] = await Promise.all([
        supabase.from('inventory_items').select('*').eq('tenant_id', tenant.id).order('category').order('name'),
        supabase.from('inventory_log').select('*, inventory_items(name,unit), staff(name)').eq('tenant_id', tenant.id).order('created_at', { ascending: false }).limit(100),
      ])
      if (itemRes.error) throw itemRes.error
      if (logRes.error)  throw logRes.error
      setItems(itemRes.data || [])
      const sup = await supabase.from('suppliers').select('name,phone').eq('tenant_id', tenant.id).order('name')
      setSuppliers(sup.data || [])
      setLog(logRes.data   || [])
    } catch(e) { toast.error('Failed to load inventory: ' + e.message) }
    finally { setLoading(false) }
  }

  async function loadSuppliers() {
    const { data } = await supabase.from('suppliers').select('name,phone').eq('tenant_id', tenant.id).order('name')
    if (data) setSuppliers(data)
  }
  function openAddItem() { loadSuppliers(); setNewSup(null); setItemForm({ ...EMPTY_ITEM }); setItemModal('add') }
  function openEditItem(item) {
    setNewSup(null)
    loadSuppliers()
    setItemForm({ name: item.name, category: item.category, unit: item.unit, quantity: item.quantity,
      min_quantity: item.min_quantity, cost_per_unit: item.cost_per_unit, supplier: item.supplier || '' })
    setItemModal(item)
  }

  async function addSupplier() {
    const name = newSup?.name.trim()
    if (!name) return toast.error('Supplier name required')
    if (!suppliers.some(s => s.name.toLowerCase() === name.toLowerCase())) {
      const { error } = await supabase.from('suppliers').insert({ tenant_id: tenant.id, name, phone: newSup.phone.trim() || null })
      if (error) return toast.error(error.message)
      setSuppliers(x => [...x, { name, phone: newSup.phone.trim() }].sort((a, b) => a.name.localeCompare(b.name)))
    }
    setItemForm(f => ({ ...f, supplier: name })); setNewSup(null)
  }

  async function saveItem() {
    if (!itemForm.name.trim()) { toast.error('Item name required'); return }
    setSaving(true)
    try {
      const payload = { ...itemForm, name: itemForm.name.trim(), quantity: Number(itemForm.quantity) || 0,
        min_quantity: Number(itemForm.min_quantity) || 0, cost_per_unit: Number(itemForm.cost_per_unit) || 0, tenant_id: tenant.id }
      const isEdit = itemModal && itemModal !== 'add'
      const { error } = isEdit
        ? await supabase.from('inventory_items').update(payload).eq('id', itemModal.id)
        : await supabase.from('inventory_items').insert(payload)
      if (error) throw error
      toast.success(isEdit ? 'Item updated!' : 'Item added!')
      setItemModal(null); await loadAll()
    } catch(e) { toast.error(e.message) } finally { setSaving(false) }
  }

  async function deleteItem(item) {
    setSaving(true)
    try {
      const { error } = await supabase.from('inventory_items').delete().eq('id', item.id)
      if (error) throw error
      toast.success('Item deleted'); setDelConfirm(null); await loadAll()
    } catch(e) { toast.error(e.message) } finally { setSaving(false) }
  }

  function openLog(item) { setLogForm({ ...EMPTY_LOG }); setLogModal(item) }

  async function saveLog() {
    if (!logForm.quantity || isNaN(Number(logForm.quantity)) || Number(logForm.quantity) <= 0) { toast.error('Enter a valid quantity'); return }
    setSaving(true)
    try {
      const qty    = Number(logForm.quantity)
      const item   = logModal
      const newQty = logForm.type === 'in' ? item.quantity + qty : logForm.type === 'out' ? item.quantity - qty : qty
      if (newQty < 0) { toast.error('Stock cannot go below 0'); setSaving(false); return }

      const { error: logErr } = await supabase.from('inventory_log').insert({
        tenant_id: tenant.id, item_id: item.id, type: logForm.type, quantity: qty,
        reason: logForm.reason || null, staff_id: staff?.id || null,
      })
      if (logErr) throw logErr

      const { error: itemErr } = await supabase.from('inventory_items').update({ quantity: newQty }).eq('id', item.id)
      if (itemErr) throw itemErr

      toast.success(
        logForm.type === 'in' ? `+${qty} ${item.unit} added` :
        logForm.type === 'out' ? `-${qty} ${item.unit} removed` : `Adjusted to ${newQty} ${item.unit}`
      )
      setLogModal(null); await loadAll()
    } catch(e) { toast.error(e.message) } finally { setSaving(false) }
  }

  const filtered = items.filter(item => {
    const matchSearch = !search || item.name.toLowerCase().includes(search.toLowerCase()) || (item.supplier||'').toLowerCase().includes(search.toLowerCase())
    const matchCat    = filterCat   === 'all' || item.category === filterCat
    const isLow       = item.quantity <= item.min_quantity
    const matchStock  = filterStock === 'all' || (filterStock === 'low' ? isLow : !isLow)
    return matchSearch && matchCat && matchStock && (filterSup === 'all' || item.supplier === filterSup)
  })

  const supNames    = [...new Set([...suppliers.map(s => s.name), ...items.map(i => i.supplier).filter(Boolean)])].sort()
  const totalItems  = items.length
  const lowStock    = items.filter(i => i.quantity <= i.min_quantity && i.min_quantity > 0).length
  const totalValue  = items.reduce((s, i) => s + (i.quantity * i.cost_per_unit), 0)
  const categories  = [...new Set(items.map(i => i.category))]

  function fmtQty(item) { return `${Number(item.quantity).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${item.unit}` }
  function stockStatus(item) {
    if (item.min_quantity <= 0) return 'ok'
    const ratio = item.quantity / item.min_quantity
    if (ratio <= 0)    return 'empty'
    if (ratio <= 1)    return 'low'
    if (ratio <= 1.5)  return 'warn'
    return 'ok'
  }
  const STATUS_LABEL = { ok: t('inv.s.ok'), warn: t('inv.s.warn'), low: t('inv.s.low'), empty: t('inv.s.empty') }
  const STATUS_COLOR = { ok:'green', warn:'amber', low:'red', empty:'red' }

  return (
    <div className="page-wrap">
      <div className="topbar">
        <div className="topbar-title">{t('inv.title')} <small>{items.length} {t('inv.items')}</small></div>
        <div className="mn-top-actions">
          <button className="btn mn-icon-btn" onClick={loadAll} disabled={loading} aria-label="Refresh"><RefreshCw size={17} className={loading ? 'mn-spin' : ''} /></button>
          <button className="btn btn-primary mn-add" onClick={openAddItem}><Plus size={18} /> <span>{t('inv.addItem')}</span></button>
        </div>
      </div>

      <div className="inv-stats">
        <div className="inv-stat"><span className="inv-stat-val">{totalItems}</span><span className="inv-stat-lbl">{t('inv.stat.total')}</span></div>
        <div className={`inv-stat ${lowStock > 0 ? 'red' : 'green'}`}><span className="inv-stat-val">{lowStock}</span><span className="inv-stat-lbl">{t('inv.stat.low')}</span></div>
        <div className="inv-stat blue"><span className="inv-stat-val">{categories.length}</span><span className="inv-stat-lbl">{t('inv.stat.cats')}</span></div>
        <div className="inv-stat amber"><span className="inv-stat-val">Rs.{totalValue >= 1000 ? (totalValue/1000).toFixed(1)+'K' : totalValue.toFixed(0)}</span><span className="inv-stat-lbl">{t('inv.stat.value')}</span></div>
      </div>

      <div className="inv-tabs">
        <button className={`inv-tab ${activeTab==='stock'?'active':''}`} onClick={() => setActiveTab('stock')}><Package size={16} /> {t('inv.tab.stock')}</button>
        <button className={`inv-tab ${activeTab==='log'?'active':''}`}   onClick={() => setActiveTab('log')}><ClipboardList size={16} /> {t('inv.tab.log')}</button>
        <button className={`inv-tab ${activeTab==='suppliers'?'active':''}`} onClick={() => setActiveTab('suppliers')}><Truck size={16} /> Suppliers</button>
        {(tenant?.inventory_mode === 'recipe' || tenant?.inventory_mode === 'issue') &&
          <button className={`inv-tab ${activeTab==='recipes'?'active':''}`} onClick={() => setActiveTab('recipes')}><ChefHat size={16} /> {t('inv.tab.recipes')}</button>}
        {tenant?.inventory_mode === 'issue' &&
          <button className={`inv-tab ${activeTab==='issue'?'active':''}`} onClick={() => setActiveTab('issue')}><Truck size={16} /> {t('inv.tab.issue')}</button>}
      </div>

      {activeTab === 'suppliers' && <SuppliersTab tenant={tenant} items={items} reload={loadAll} />}
      {activeTab === 'recipes' && <RecipesTab tenant={tenant} items={items} />}
      {activeTab === 'issue'   && <IssueTab tenant={tenant} staff={staff} items={items} reload={loadAll} />}

      {activeTab === 'stock' && (
        <div className="inv-body">
          <div className="inv-filters">
            <div className="mn-search-wrap" style={{ flex:1, minWidth:180 }}>
              <Search size={17} className="mn-search-icon" />
              <input className="mn-search" placeholder={t('inv.search')} value={search} onChange={e => setSearch(e.target.value)} />
              {search && <button className="mn-search-clear" onClick={() => setSearch('')} aria-label="Clear"><X size={15} /></button>}
            </div>
            <div className="mn-filter-pills">
              <button className={`pill ${filterStock==='all'?'active':''}`} onClick={() => setFilterStock('all')}>{t('inv.all')}</button>
              <button className={`pill ${filterStock==='low'?'active':''}`} onClick={() => setFilterStock('low')}>⚠️ {t('inv.low')}</button>
              <button className={`pill ${filterStock==='ok'?'active':''}`}  onClick={() => setFilterStock('ok')}>✅ {t('inv.ok')}</button>
            </div>
            <select className="mn-select" value={filterCat} onChange={e => setFilterCat(e.target.value)}>
              <option value="all">{t('inv.allCats')}</option>
              {CATEGORIES.map(c => <option key={c} value={c}>{t('inv.cat.' + c)}</option>)}
            </select>
            <select className="mn-select" value={filterSup} onChange={e => setFilterSup(e.target.value)}>
              <option value="all">All suppliers</option>
              {supNames.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>

          {lowStock > 0 && filterStock === 'all' && (
            <div className="inv-alert" onClick={() => setFilterStock('low')}><AlertTriangle size={17} /> <span><strong>{lowStock} {t('inv.items')}</strong> {t('inv.alertTxt')}</span></div>
          )}

          {loading ? <div className="mn-loading">{t('inv.loading')}</div> : filtered.length === 0 ? (
            <div className="mn-empty">
              <Package size={48} style={{ color:'var(--t3)', marginBottom:12 }} />
              <div className="mn-empty-title">{search ? t('inv.none') : t('inv.noneYet')}</div>
              <div className="mn-empty-sub">{search ? t('inv.tryOther') : t('inv.addFirst')}</div>
              {!search && <button className="btn btn-primary" style={{marginTop:16}} onClick={openAddItem}><Plus size={17} /> {t('inv.addFirstBtn')}</button>}
            </div>
          ) : (
            <div className="inv-table-wrap">
              <table className="inv-table inv-compact">
                <thead>
                  <tr><th>{t('inv.c.item')}</th><th>{t('inv.c.category')}</th><th>{t('inv.c.stock')}</th><th>{t('inv.c.min')}</th><th>{t('inv.c.status')}</th><th>{t('inv.c.cost')}</th><th>{t('inv.c.value')}</th><th>{t('inv.c.supplier')}</th><th>{t('inv.c.actions')}</th></tr>
                </thead>
                <tbody>
                  {filtered.map(item => {
                    const st  = stockStatus(item)
                    const val = item.quantity * item.cost_per_unit
                    return (
                      <tr key={item.id} className={`${st === 'empty' || st === 'low' ? 'row-warn' : ''} ${openId === item.id ? 'open' : ''}`}
                        onClick={e => { if (!e.target.closest('button')) setOpenId(openId === item.id ? null : item.id) }}>
                        <td className="it-name" data-label={t('inv.c.item')}><span className="inv-item-name">{item.name}</span></td>
                        <td data-label={t('inv.c.category')}><span className="inv-cat-badge">{t('inv.cat.' + item.category) || item.category}</span></td>
                        <td className="inv-qty" data-label={t('inv.c.stock')}><span className={`qty-val ${st}`}>{fmtQty(item)}</span></td>
                        <td className="inv-qty-min" data-label={t('inv.c.min')}>{item.min_quantity > 0 ? `${item.min_quantity} ${item.unit}` : '—'}</td>
                        <td data-label={t('inv.c.status')}><span className={`inv-status-pill ${STATUS_COLOR[st]}`}>{STATUS_LABEL[st]}</span></td>
                        <td className="inv-cost" data-label={t('inv.c.cost')}>Rs.{Number(item.cost_per_unit).toLocaleString()}</td>
                        <td className="inv-val" data-label={t('inv.c.value')}>Rs.{val >= 1000 ? (val/1000).toFixed(1)+'K' : val.toFixed(0)}</td>
                        <td className="inv-supplier" data-label={t('inv.c.supplier')}>{item.supplier || '—'}</td>
                        <td className="it-actions">
                          <div className="inv-actions">
                            <button className="inv-btn move" onClick={() => openLog(item)} title={t('inv.move')}><ArrowUpDown size={15} /></button>
                            <button className="inv-btn edit" onClick={() => openEditItem(item)} title={t('inv.edit')}><Pencil size={15} /></button>
                            <button className="inv-btn del"  onClick={() => setDelConfirm(item)} title={t('inv.del')}><Trash2 size={15} /></button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === 'log' && (
        <div className="inv-body">
          {loading ? <div className="mn-loading">{t('inv.loadingLog')}</div> : log.length === 0 ? (
            <div className="mn-empty">
              <ClipboardList size={48} style={{ color:'var(--t3)', marginBottom:12 }} />
              <div className="mn-empty-title">{t('inv.noLog')}</div>
              <div className="mn-empty-sub">{t('inv.noLogSub')}</div>
            </div>
          ) : (
            <div className="inv-table-wrap">
              <table className="inv-table">
                <thead><tr><th>{t('inv.l.date')}</th><th>{t('inv.c.item')}</th><th>{t('inv.l.type')}</th><th>{t('inv.l.qty')}</th><th>{t('inv.l.reason')}</th><th>{t('inv.l.staff')}</th></tr></thead>
                <tbody>
                  {log.map(entry => (
                    <tr key={entry.id}>
                      <td className="inv-date">{new Date(entry.created_at).toLocaleString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}</td>
                      <td><span className="inv-item-name">{entry.inventory_items?.name || '—'}</span></td>
                      <td><span className={`log-type-pill ${entry.type}`}>{entry.type === 'in' ? '▲ ' + t('inv.l.in') : entry.type === 'out' ? '▼ ' + t('inv.l.out') : '⇄ ' + t('inv.l.adj')}</span></td>
                      <td className="inv-qty"><span className={`qty-val ${entry.type === 'in' ? 'ok' : entry.type === 'out' ? 'low' : ''}`}>{entry.type === 'in' ? '+' : entry.type === 'out' ? '-' : '='}{entry.quantity} {entry.inventory_items?.unit || ''}</span></td>
                      <td className="inv-reason">{entry.reason || '—'}</td>
                      <td className="inv-staff">{entry.staff?.name || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {itemModal && (
        <div className="mn-overlay" onClick={() => setItemModal(null)}>
          <div className="mn-modal mn-modal-lg" onClick={e => e.stopPropagation()}>
            <div className="mn-modal-head">
              <div className="mn-modal-title">{itemModal === 'add' ? t('inv.m.addItem') : t('inv.m.editItem')}</div>
              <button className="mn-modal-close" onClick={() => setItemModal(null)}>✕</button>
            </div>
            <div className="mn-modal-body">
              <div className="mn-modal-grid">
                <div>
                  <div className="mn-field">
                    <label>{t('inv.m.itemName')}</label>
                    <input className="mn-input" placeholder={t('inv.m.itemNamePh')} value={itemForm.name} onChange={e => setItemForm(f=>({...f,name:e.target.value}))} autoFocus />
                  </div>
                  <div className="mn-field-row">
                    <div className="mn-field">
                      <label>{t('inv.m.category')}</label>
                      <select className="mn-input" value={itemForm.category} onChange={e => setItemForm(f=>({...f,category:e.target.value}))}>
                        {CATEGORIES.map(c => <option key={c} value={c}>{t('inv.cat.' + c)}</option>)}
                      </select>
                    </div>
                    <div className="mn-field">
                      <label>{t('inv.m.unit')}</label>
                      <select className="mn-input" value={itemForm.unit} onChange={e => setItemForm(f=>({...f,unit:e.target.value}))}>
                        {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="mn-field">
                    <label>{t('inv.m.supplier')}</label>
                    <select className="mn-input" value={itemForm.supplier} onChange={e => setItemForm(f=>({...f,supplier:e.target.value}))}>
                      <option value="">—</option>
                      {supNames.concat(itemForm.supplier && !supNames.includes(itemForm.supplier) ? [itemForm.supplier] : []).map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                    {newSup ? (
                      <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
                        <input className="mn-input" placeholder="Supplier name" value={newSup.name} onChange={e => setNewSup(s => ({ ...s, name: e.target.value }))} />
                        <input className="mn-input" type="tel" placeholder="Phone" value={newSup.phone} onChange={e => setNewSup(s => ({ ...s, phone: e.target.value }))} />
                        <button type="button" className="btn btn-primary" onClick={addSupplier}>💾 Save supplier</button>
                      </div>
                    ) : (
                      <button type="button" className="btn" style={{ marginTop: 8 }} onClick={() => setNewSup({ name: '', phone: '' })}>➕ New supplier</button>
                    )}
                  </div>
                </div>
                <div>
                  <div className="mn-field-row">
                    <div className="mn-field">
                      <label>{t('inv.m.qty')}</label>
                      <input className="mn-input" type="number" min="0" step="0.001" value={itemForm.quantity} onChange={e => setItemForm(f=>({...f,quantity:e.target.value}))} />
                    </div>
                    <div className="mn-field">
                      <label>{t('inv.m.minQty')}</label>
                      <input className="mn-input" type="number" min="0" step="0.001" placeholder={t('inv.m.minPh')} value={itemForm.min_quantity} onChange={e => setItemForm(f=>({...f,min_quantity:e.target.value}))} />
                    </div>
                  </div>
                  <div className="mn-field">
                    <label>{t('inv.m.cost')}</label>
                    <input className="mn-input" type="number" min="0" step="0.01" placeholder="0.00" value={itemForm.cost_per_unit} onChange={e => setItemForm(f=>({...f,cost_per_unit:e.target.value}))} />
                  </div>
                  {itemForm.quantity > 0 && itemForm.cost_per_unit > 0 && (
                    <div className="inv-calc-box"><span>{t('inv.m.totalValue')}</span><strong>Rs. {(Number(itemForm.quantity) * Number(itemForm.cost_per_unit)).toLocaleString()}</strong></div>
                  )}
                </div>
              </div>
            </div>
            <div className="mn-modal-foot">
              <button className="btn" onClick={() => setItemModal(null)}>{t('inv.m.cancel')}</button>
              <button className="btn btn-primary" onClick={saveItem} disabled={saving}>{saving ? t('inv.m.saving') : itemModal === 'add' ? t('inv.m.add') : t('inv.m.saveChanges')}</button>
            </div>
          </div>
        </div>
      )}

      {logModal && (
        <div className="mn-overlay" onClick={() => setLogModal(null)}>
          <div className="mn-modal" onClick={e => e.stopPropagation()}>
            <div className="mn-modal-head">
              <div className="mn-modal-title">± {t('inv.move')}</div>
              <button className="mn-modal-close" onClick={() => setLogModal(null)}>✕</button>
            </div>
            <div className="mn-modal-body">
              <div className="inv-move-item-info">
                <span className="inv-item-name">{logModal.name}</span>
                <span className="inv-move-current">{t('inv.m.current')}: <strong>{fmtQty(logModal)}</strong></span>
              </div>
              <div className="inv-move-types">
                {[
                  { type:'in',         label:t('inv.m.tIn'),  desc:t('inv.m.tInD'),  color:'green' },
                  { type:'out',        label:t('inv.m.tOut'), desc:t('inv.m.tOutD'), color:'red'   },
                  { type:'adjustment', label:t('inv.m.tAdj'), desc:t('inv.m.tAdjD'), color:'amber' },
                ].map(ty => (
                  <button key={ty.type} className={`inv-type-btn ${logForm.type === ty.type ? 'active ' + ty.color : ''}`} onClick={() => setLogForm(f => ({ ...f, type: ty.type }))}>
                    <span className="inv-type-label">{ty.label}</span>
                    <span className="inv-type-desc">{ty.desc}</span>
                  </button>
                ))}
              </div>
              <div className="mn-field" style={{ marginTop:16 }}>
                <label>{logForm.type === 'adjustment' ? t('inv.m.setQty') : t('inv.m.quantity')} ({logModal.unit}) *</label>
                <input className="mn-input" type="number" min="0" step="0.001" placeholder={logForm.type === 'adjustment' ? `Current: ${logModal.quantity}` : '0'} value={logForm.quantity} onChange={e => setLogForm(f => ({ ...f, quantity: e.target.value }))} autoFocus />
              </div>
              {logForm.quantity && !isNaN(Number(logForm.quantity)) && Number(logForm.quantity) > 0 && (
                <div className="inv-calc-box">
                  <span>{t('inv.m.after')}</span>
                  <strong>{logForm.type === 'in' ? Number(logModal.quantity) + Number(logForm.quantity) : logForm.type === 'out' ? Math.max(0, Number(logModal.quantity) - Number(logForm.quantity)) : Number(logForm.quantity)} {logModal.unit}</strong>
                </div>
              )}
              <div className="mn-field">
                <label>{t('inv.m.reason')}</label>
                <input className="mn-input" placeholder={t('inv.m.reasonPh')} value={logForm.reason} onChange={e => setLogForm(f => ({ ...f, reason: e.target.value }))} />
              </div>
            </div>
            <div className="mn-modal-foot">
              <button className="btn" onClick={() => setLogModal(null)}>{t('inv.m.cancel')}</button>
              <button className="btn btn-primary" onClick={saveLog} disabled={saving}>{saving ? t('inv.m.saving') : t('inv.m.confirm')}</button>
            </div>
          </div>
        </div>
      )}

      {delConfirm && (
        <div className="mn-overlay" onClick={() => setDelConfirm(null)}>
          <div className="mn-modal mn-modal-sm" onClick={e => e.stopPropagation()}>
            <div className="mn-modal-head">
              <div className="mn-modal-title">🗑️ {t('inv.m.delItem')}</div>
              <button className="mn-modal-close" onClick={() => setDelConfirm(null)}>✕</button>
            </div>
            <div className="mn-modal-body">
              <p style={{ color:'var(--t2)', fontSize:14, lineHeight:1.6 }}>{t('inv.m.del1')} <strong style={{ color:'var(--text)' }}>{delConfirm.name}</strong>{t('inv.m.del2')}</p>
            </div>
            <div className="mn-modal-foot">
              <button className="btn" onClick={() => setDelConfirm(null)}>{t('inv.m.cancel')}</button>
              <button className="btn btn-danger" disabled={saving} onClick={() => deleteItem(delConfirm)}>{saving ? t('inv.m.deleting') : t('inv.m.yes')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
