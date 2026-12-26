const look = 'h-7 cursor-pointer rounded-[7px] px-[5px] text-[12px] text-muted hover:bg-[color-mix(in_srgb,var(--ob-text)_4%,transparent)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--orne-brand-steel) aria-pressed:font-[650] aria-pressed:text-(--ob-text) [@container_rail_(min-width:310px)]:px-1.5 [@container_rail_(min-width:310px)]:text-[13px]'

/** The groups of the instruments, beside their title. They have the look of the tabs of the market news. */
export function InstrumentTabs<Id extends string>({ tabs, value, onChoose }: { tabs: readonly { id: Id; label: string }[]; value: Id; onChoose: (id: Id) => void }) {
  return <div className="-mr-[5px] ml-auto flex" role="group" aria-label="종목 분류">{tabs.map(({ id, label }) =>
    <button key={id} type="button" className={look} aria-pressed={value === id} onClick={() => onChoose(id)}>{label}</button>)}</div>
}
