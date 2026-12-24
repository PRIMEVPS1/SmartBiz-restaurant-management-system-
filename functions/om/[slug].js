// functions/om/[slug].js — Cloudflare Pages Function: web manifest of one restaurant's order app
export function onRequestGet({ params, request }) {
  const slug = encodeURIComponent(params.slug)
  const name = (new URL(request.url).searchParams.get('n') || 'Order online').slice(0, 60)
  const icon = (size, purpose) => ({ src: `/icons/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', ...(purpose && { purpose }) })
  return new Response(JSON.stringify({
    id: `/order/${slug}`, name, short_name: name.slice(0, 12), start_url: `/order/${slug}`, scope: '/order/',
    display: 'standalone', orientation: 'portrait', theme_color: '#0a0f16', background_color: '#0a0f16',
    icons: [icon(192), icon(512), icon(512, 'maskable')],
  }), { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'public, max-age=300' } })
}
