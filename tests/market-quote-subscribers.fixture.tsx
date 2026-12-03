import { requiredFixture } from './required-fixture'
import { Profiler } from 'react'
import { createRoot } from 'react-dom/client'
import { MarketDataProvider } from '../src/lib/market/context'
import { useLiveQuote } from '../src/lib/market/state'

export function Price({ id }: { id: string }) {
  const quote = useLiveQuote(id)
  return <output>{quote.value ?? 'loading'}</output>
}

const ids = ['demo-hyundai', 'demo-sk-hynix']
const commits = new Map<string, number>()
createRoot(requiredFixture(document.getElementById('root'))).render(
  <MarketDataProvider ids={ids} marketDisplay>
    {ids.map(id => <section key={id} id={id}>
      <Profiler id={id} onRender={() => {
        const count = (commits.get(id) ?? 0) + 1
        commits.set(id, count)
        requiredFixture(document.getElementById(id)).dataset.commits = String(count)
      }}><Price id={id} /></Profiler>
    </section>)}
  </MarketDataProvider>,
)
