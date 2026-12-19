import { resolveSeo, SITE_ORIGIN } from '@/data/seo'

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

/**
 * 客户端路由切换时应用页面级 SEO：
 * title / description / canonical / OG / JSON-LD。
 * 预渲染 HTML 首屏已带正确 head，此函数保证 SPA 内部导航后 head 同步更新。
 */
export async function applySeo(path: string): Promise<void> {
  const seo = await resolveSeo(path)

  document.title = seo.title
  setMeta('name', 'description', seo.description)
  if (seo.keywords) setMeta('name', 'keywords', seo.keywords)
  if (seo.dateModified) setMeta('name', 'dateUpdate', seo.dateModified)
  setMeta('name', 'robots', seo.robots ?? 'index,follow')
  setMeta('property', 'og:title', seo.title)
  setMeta('property', 'og:description', seo.description)
  setMeta('property', 'og:url', `${SITE_ORIGIN}${seo.path}`)
  const ogImage = `${SITE_ORIGIN}${seo.image ?? '/og-image.png'}`
  setMeta('property', 'og:image', ogImage)
  setMeta('name', 'twitter:title', seo.title)
  setMeta('name', 'twitter:image', ogImage)
  setMeta('name', 'twitter:description', seo.description)

  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!canonical) {
    canonical = document.createElement('link')
    canonical.rel = 'canonical'
    document.head.appendChild(canonical)
  }
  canonical.href = `${SITE_ORIGIN}${seo.path}`

  // hreflang 备选链接：先移除上个路由注入的，再写入当前路由的
  document.head
    .querySelectorAll('link[data-route-hreflang]')
    .forEach((el) => el.remove())
  for (const alt of seo.alternates ?? []) {
    const link = document.createElement('link')
    link.rel = 'alternate'
    link.hreflang = alt.hreflang
    link.href = `${SITE_ORIGIN}${alt.path}`
    link.dataset.routeHreflang = ''
    document.head.appendChild(link)
  }

  // 页面级 JSON-LD：先移除上个路由注入的，再写入当前路由的
  document.head
    .querySelectorAll('script[data-route-jsonld]')
    .forEach((el) => el.remove())
  for (const data of seo.jsonLd) {
    const script = document.createElement('script')
    script.type = 'application/ld+json'
    script.dataset.routeJsonld = ''
    script.textContent = JSON.stringify(data)
    document.head.appendChild(script)
  }
}
