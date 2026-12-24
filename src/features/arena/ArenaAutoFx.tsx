import { moneyLabel } from '../../lib/currency'
import type { AutoFxEstimate } from '../../lib/arena/fx'
import { OrderReviewValue, OrderReviewValues } from '../../shared/trading/OrderReviewDialog'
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
  return <div>
    {estimate && <OrderReviewValues>
      <OrderReviewValue label="원화 최대 출금액" exact={estimate.requiredDebitAmount}>{moneyLabel(estimate.requiredDebitAmount, 'KRW')}</OrderReviewValue>
      <OrderReviewValue label="포함된 환전 수수료" exact={estimate.feeAmount}>{moneyLabel(estimate.feeAmount, 'KRW')}</OrderReviewValue>
    </OrderReviewValues>}
    {(issue || expired) && <button type="button" className="feature-button mt-3 whitespace-nowrap" disabled={disabled} onClick={onRefresh}>견적 다시 확인</button>}
  </div>
}
