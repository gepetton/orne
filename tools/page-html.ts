import { fileURLToPath } from 'node:url'
import { runnerImport, type Plugin } from 'vite'

type PageMeta = { title: string; description: string; canonical: string | null }
type PageMetaModule = {
  siteOrigin: string; siteName: string; builtPaths: string[]; sitemapPaths: string[]
  pageMeta: (path: string) => PageMeta
  headTags: (meta: PageMeta) => { tag: string; attributes: Record<string, string> }[]
}

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * Writes the first HTML of each public page with its own title and search tags, and the sitemap.
 * Every other address is served app.html (vercel.json), which search engines are told not to index.
 */
export function pageHtml(): Plugin {
  return {
    name: 'orne-page-html',
    apply: 'build',
    enforce: 'post',
    async generateBundle(_, bundle) {
      const index = bundle['index.html']
      if (index?.type !== 'asset') throw new Error('index.html is missing from the build')
      const template = String(index.source), titleTag = /<title>[^<]*<\/title>/
      if (!titleTag.test(template)) throw new Error('index.html has no title')
      const root = fileURLToPath(new URL('..', import.meta.url))
      const { module: pages } = await runnerImport<PageMetaModule>(`${root}src/lib/site/page-meta.ts`, { configFile: false, envDir: false, root, logLevel: 'error' })
      const render = (meta: PageMeta, extra: string[] = []) => template.replace(titleTag, () => [
        `<title>${escapeHtml(meta.title)}</title>`,
        ...pages.headTags(meta).map(({ tag, attributes }) => `<${tag} ${Object.entries(attributes).map(([name, value]) => `${name}="${escapeHtml(value)}"`).join(' ')} />`),
        ...extra,
      ].join('\n    '))
      const site = { '@context': 'https://schema.org', '@type': 'WebSite', name: pages.siteName, alternateName: 'ORNE', url: `${pages.siteOrigin}/` }
      const emit = (fileName: string, source: string) => { this.emitFile({ type: 'asset', fileName, source }) }

      index.source = render(pages.pageMeta('/'), [`<script type="application/ld+json">${JSON.stringify(site)}</script>`])
      for (const path of pages.builtPaths) if (path !== '/') emit(`${path.slice(1)}/index.html`, render(pages.pageMeta(path)))
      emit('app.html', render(pages.pageMeta('/app.html')))
      emit('sitemap.xml', ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...pages.sitemapPaths.map(path => `  <url><loc>${escapeHtml(pages.siteOrigin + path)}</loc></url>`), '</urlset>', ''].join('\n'))
    },
  }
}
