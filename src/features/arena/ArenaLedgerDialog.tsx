import { arenaDate } from '../../lib/arena/api'
import { useTradingPage } from '../../lib/arena/use-trading-page'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { TradingPageControl } from '../../shared/trading/TradingPageControl'

type LedgerTransaction = {
  id: string; kind: string; currency: string; amount: string; createdAt: string
  entries: { accountKind: string; accountSequence: number; delta: string; balanceAfter: string }[]
}
const kinds: Record<string, string> = {
  initial_capital: '시작금 지급', reserve: '주문 금액 예약', release: '예약 금액 해제',
  fx_debit: '환전 출금', fx_credit: '환전 입금', spot_buy: '일반매매 매수', spot_sell: '일반매매 매도',
  margin_allocate: '격리 증거금 배정', margin_top_up: '증거금 추가', margin_withdraw: '증거금 회수',
  margin_debit: '증거금 차감', margin_credit: '증거금 수취', margin_release: '증거금 반환', leverage_open_fee: '선물 진입 수수료',
}
const accounts: Record<string, string> = { available: '가용 잔액', reserved: '예약 잔액', isolated_margin: '격리 증거금' }

export function ArenaLedgerDialog({ competitionId, onClose }: { competitionId: string; onClose: () => void }) {
  const ledger = useTradingPage<LedgerTransaction>(competitionId, 'ledger', 0)
  return <FeatureDialog title="잔액 변동 내역" onClose={onClose}><div className="feature-dialog-content">
    <div className="feature-toolbar"><p className="feature-footnote">대회 모의계좌의 통화별 기록입니다. 변동 후 잔액은 해당 기록 당시의 금액입니다.</p><button className="feature-text-link" disabled={ledger.loading} onClick={ledger.reload}>내역 새로고침</button></div>
    <p className="feature-footnote">예약·증거금 이동은 계좌 내 이동을 포함하므로 입출금이나 손익으로 합산하지 않습니다.</p>
    {!ledger.loading && !ledger.error && <>
      {ledger.items.length === 0 ? <p className="my-5">잔액 변동 내역이 없습니다.</p> : <div className="my-4 space-y-4">
        {ledger.items.map(transaction => <section key={transaction.id} className="border-b border-line pb-4" aria-label={`${kinds[transaction.kind] ?? transaction.kind} ${transaction.currency}`}>
          <h3 className="text-sm font-semibold">{kinds[transaction.kind] ?? transaction.kind} · {transaction.currency}</h3>
          <p className="feature-footnote">{arenaDate(transaction.createdAt)} · 한국 시간</p>
          {transaction.entries.length === 0 ? <p role="status">세부 잔액 기록을 확인할 수 없습니다.</p> : <table className="feature-table w-full table-fixed [font-variant-numeric:tabular-nums]" aria-label="잔액 변화">
            <thead><tr><th>잔액 구분</th><th>변동액</th><th>변동 후 잔액</th></tr></thead>
            <tbody>{transaction.entries.map((entry, index) => <tr key={`${entry.accountKind}:${entry.accountSequence}:${index}`}>
              <td>{accounts[entry.accountKind] ?? entry.accountKind}</td>
              <td className="break-all tabular-nums" title={entry.delta}>{entry.delta}</td>
              <td className="break-all tabular-nums" title={entry.balanceAfter}>{entry.balanceAfter}</td>
            </tr>)}</tbody>
          </table>}
        </section>)}
      </div>}
    </>}
    <TradingPageControl data={ledger} label="잔액 변동 내역 페이지" />
  </div></FeatureDialog>
}
