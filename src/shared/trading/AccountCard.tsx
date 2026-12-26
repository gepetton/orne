import type { ReactNode } from 'react'
import '../../features/market/asset-share.css'
import './trading-activity.css'

const card = 'mb-2.5 lg:mr-2 flex-none rounded-[14px] bg-(--orne-surface-04) p-4 dark:bg-(--orne-dark-raised)'
const line = 'mb-2.5 min-h-9 flex-none lg:mr-2'

/** The card before its values are read, as high as with them. In the Arena the rank and the line below the card count too. */
export function AccountCardPlace({ arena = false }: { arena?: boolean }) {
  return <><div className={`${card} ${arena ? 'min-h-[172px]' : 'min-h-[148px]'}`} aria-hidden="true" />{arena && <div className={line} aria-hidden="true" />}</>
}

const muted = 'text-muted dark:text-(--orne-accent-36)'
const shareLook = '[&_.detail-share]:inline-grid [&_.detail-share]:size-7 [&_.detail-share]:min-h-0 [&_.detail-share]:min-w-0 [&_.detail-share]:place-items-center [&_.detail-share]:border-0 [&_.detail-share]:bg-transparent [&_.detail-share]:p-0 [&_.detail-share]:text-muted dark:[&_.detail-share]:text-(--orne-accent-36) [&_.detail-share]:shadow-none [&_.detail-share:disabled]:opacity-45 [&_.detail-share_img]:size-5 [&_.detail-share_svg]:size-4'

/**
 * The account at the head of the left column, with the figures of the phone's card; the same in practice and the Arena.
 * `valueName` says what the large amount counts: in practice what is held, in the Arena the cash as well.
 * What it changed by stands under it, as in the holdings, without a word for the eye. `null` leaves the last line out.
 * `children` are notices with something to press; `below` is one line under the card.
 */
export function AccountCard({ valueName, value, changeName, change, rank, available, share, notes = [], children, below }: {
  valueName: string; value: ReactNode; changeName: string; change: ReactNode; rank?: ReactNode; available: ReactNode; share?: ReactNode; notes?: (string | false | undefined)[]; children?: ReactNode; below?: ReactNode
}) {
  const facts = [['내 순위', rank], ['주문 가능 금액', available]].filter(([, fact]) => fact != null)
  return <><section aria-label="내 계좌" className={`${card} min-h-[148px] text-(--ob-text) dark:text-(--orne-paper) [&_.activity-amount]:[font-weight:inherit] [&_[data-direction=down]]:text-(--orne-text-36) [&_[data-direction=up]]:text-(--orne-text-44) dark:[&_[data-direction=down]]:text-(--orne-fall-01) dark:[&_[data-direction=up]]:text-(--orne-rise-01)`}>
    <div className={`flex min-h-[22px] flex-wrap items-center justify-between [&>.asset-share-feedback]:pt-1.5 [&>.asset-share-feedback]:text-left [&>.asset-share-feedback]:text-muted dark:[&>.asset-share-feedback]:text-(--orne-accent-36) [&>.detail-share-actions]:-my-1.5 [&>.detail-share-actions]:-mr-1.5 [&>.detail-share-actions]:gap-0 ${shareLook}`}>
      <h2 className="text-[18px] leading-[22px] font-bold tracking-[-.015em]">내 계좌</h2>{share}
    </div>
    {/* As the lines below: the name on the left, the figures at the right end. A narrower column has a smaller amount; one still too wide goes under its name. */}
    <p className="mt-[11px] flex flex-wrap items-baseline justify-between gap-x-1 whitespace-nowrap"><span className={`text-[13px] font-medium ${muted}`}>{valueName}</span>
      <span className="ml-auto text-[22px] leading-7 font-bold tracking-[-.02em] [@container_rail_((min-width:265.02px)_and_(max-width:290px))]:text-[20px] [@container_rail_(max-width:265px)]:text-[18px]">{value}</span></p>
    <p className="mt-0.5 text-right text-[14px] leading-[18px] font-semibold whitespace-nowrap"><span className="sr-only">{changeName}</span>{change}</p>
    {facts.length > 0 && <div className="mt-2 space-y-1.5 border-t border-(--orne-border-11) pt-2 text-[13px] leading-[18px] dark:border-(--orne-paper)/15">
      {facts.map(([label, fact], index) => <p key={index} className="flex justify-between gap-2 whitespace-nowrap"><span className={`font-medium ${muted}`}>{label}</span><span className="min-w-0 truncate font-semibold">{fact}</span></p>)}</div>}
    {notes.map(note => note && <p key={note} className={`pt-1.5 text-[11px] leading-[14px] break-keep ${muted}`}>{note}</p>)}
    {children}
  </section>{below && <div className={`${line} px-2`}>{below}</div>}</>
}
