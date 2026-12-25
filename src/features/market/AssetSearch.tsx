import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { marketAsset } from '../../lib/detail-assets'
import { marketBinding } from '../../lib/market/api'
import { useServedEquities } from '../../lib/market/served-equities'
import { usePreferences } from '../../lib/preferences-context'
import { Icon } from '../../shared/ui/ui'
import { boardAssetIds } from './board-groups'
import { HomeAssetIcon } from './HomeAssetIcon'
import './asset-search.css'

const plain = (text: string) => text.toLowerCase().replace(/\s/g, '')
const symbolOf = (id: string) => marketBinding(id)?.symbol.split('/')[0] ?? ''
const shownAtMost = 8

/** The assets of the market by name or symbol: names that begin with the text first. */
function find(query: string, ids: readonly string[]) {
  const text = plain(query)
  if (!text) return []
  return ids.flatMap(id => {
    const asset = marketAsset(id)
    if (!asset) return []
    const places = [asset.name.ko, asset.name.en, symbolOf(id)].map(name => plain(name).indexOf(text)).filter(place => place >= 0)
    return places.length ? [{ asset, begins: places.includes(0) }] : []
  }).sort((a, b) => Number(b.begins) - Number(a.begins)).slice(0, shownAtMost).map(({ asset }) => asset)
}

/** In the header of a PC. `/` moves to it from anywhere on the page. */
export function AssetSearch() {
  const { locale } = usePreferences()
  const navigate = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const listId = useId()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState(0)
  const { equities } = useServedEquities(open)
  const found = open ? find(query, [...boardAssetIds, ...equities.map(equity => equity.id)]) : []
  const active = found[Math.min(chosen, found.length - 1)]
  const asked = open && plain(query) !== ''

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || event.isComposing || document.querySelector('dialog[open], [aria-modal="true"]')) return
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches('input, textarea, select'))) return
      if (!input.current?.checkVisibility()) return
      event.preventDefault()
      input.current.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  const go = (id: string) => {
    setQuery('')
    setOpen(false)
    input.current?.blur()
    void navigate(`/markets/${id}`)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter and the arrows first belong to a Korean syllable that is still being typed.
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape') {
      if (query) setQuery('')
      else input.current?.blur()
    } else if (event.key === 'Enter' && active) {
      event.preventDefault()
      go(active.id)
    } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && found.length) {
      event.preventDefault()
      setChosen((Math.min(chosen, found.length - 1) + (event.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length)
    }
  }
  return <div className="asset-search group/search relative flex h-10 w-60 items-center gap-2 rounded-[10px] border border-transparent bg-(--search-field) pr-2.5 pl-3 text-muted transition-[border-color,background-color] duration-140 ease-[ease] focus-within:border-(--orne-brand-steel) focus-within:bg-background hover:not-focus-within:border-(--search-line) motion-reduce:transition-none max-lg:hidden" role="search">
    <Icon name="search" className="size-[17px] flex-none" />
    <input ref={input} className="h-full min-w-0 flex-1 border-0 bg-transparent text-[14px] text-foreground outline-none placeholder:text-muted placeholder:opacity-100" type="text" role="combobox" aria-label="종목 검색" aria-autocomplete="list" aria-expanded={asked} aria-controls={asked ? listId : undefined} aria-activedescendant={active ? `${listId}-${active.id}` : undefined}
      placeholder="종목 검색" autoComplete="off" spellCheck={false} maxLength={40} value={query}
      onChange={event => { setQuery(event.target.value); setChosen(0); setOpen(true) }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown} />
    <kbd className="grid size-5 flex-none place-items-center rounded-[5px] border border-(--search-line) group-focus-within/search:invisible" aria-hidden="true">/</kbd>
    {asked && <div className="absolute top-[calc(100%+6px)] right-0 w-75 rounded-xl border border-(--search-line) bg-(--ob-feature-card) p-1.5 shadow-[0_8px_24px_color-mix(in_srgb,var(--orne-ink)_14%,transparent)]" onMouseDown={event => event.preventDefault()}>
      <ul id={listId} role="listbox" aria-label="종목">{found.map((asset, index) => <li key={asset.id} className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-[14px] text-foreground aria-selected:bg-(--search-hover) [&_.home-asset-icon]:[zoom:.7]" id={`${listId}-${asset.id}`} role="option" aria-selected={asset === active} onMouseMove={() => setChosen(index)} onClick={() => go(asset.id)}>
        <HomeAssetIcon symbol={asset.icon} size={24} /><span className="truncate">{asset.name[locale]}</span>{symbolOf(asset.id) !== asset.name[locale] && <small className="ml-auto text-[13px] text-muted">{symbolOf(asset.id)}</small>}
      </li>)}</ul>
      {!found.length && <p className="px-2.5 py-3 text-[14px]" role="status">찾는 종목이 없습니다.</p>}
    </div>}
  </div>
}
