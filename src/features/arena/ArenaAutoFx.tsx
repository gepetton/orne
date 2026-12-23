import { moneyLabel } from '../../lib/currency'
import type { AutoFxEstimate } from '../../lib/arena/fx'
import { useToastWhen } from '../../shared/ui/Toast'

type Props = {
  estimate?: AutoFxEstimate | null
  issue?: string
  expired: boolean
  disabled: boolean
  onRefresh: () => void
}

export function ArenaAutoFx({ estimate, issue, expired, disabled, onRefresh }: Props) {
  useToastWhen(issue || (expired && '환율 견적이 만료됐어요.'))
  return <div className="my-4">
    {estimate && <dl className="terminal-estimate">
      <div><dt>원화 최대 출금액</dt><dd title={estimate.requiredDebitAmount}>{moneyLabel(estimate.requiredDebitAmount, 'KRW')}</dd></div>
      <div><dt>포함된 환전 수수료</dt><dd title={estimate.feeAmount}>{moneyLabel(estimate.feeAmount, 'KRW')}</dd></div>
    </dl>}
    {(issue || expired) && <button type="button" className="feature-button whitespace-nowrap" disabled={disabled} onClick={onRefresh}>견적 다시 확인</button>}
  </div>
}
