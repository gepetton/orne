/* DEVELOPMENT ONLY: answers like the server from news-sample.local/news-sample.json, which git ignores. Without the file there are no lines. */
const files = import.meta.glob<unknown>('./news-sample.local/news-sample.json', { eager: true, import: 'default' })
type Line = { id: string; kind: string; assetIds?: string[] }
const lines = (Object.values(files)[0] as { items: Line[] } | undefined)?.items ?? []

export function sampleReply(query: URLSearchParams) {
  const kind = query.get('kind'), assetId = query.get('assetId'), limit = Number(query.get('limit'))
  const asked = lines.filter(line => (!kind || line.kind === kind) && (!assetId || line.assetIds?.includes(assetId)))
  const from = asked.findIndex(line => line.id === query.get('before')) + 1, items = asked.slice(from, from + limit)
  return { items, nextBefore: asked.length > from + limit ? items.at(-1)?.id : null }
}
