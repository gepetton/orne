import { amountText, type AmountFormat } from './amount-text'

type AmountProps = Omit<AmountFormat, 'value'> & { value?: string | null; showRawValue?: boolean }

/** A percentage after its amount, in brackets of the same colour. */
export function BracketedPercent({ value, showRawValue }: { value: string; showRawValue?: boolean }) {
  return <span className="activity-amount" data-direction={amountText({ value, unit: '%' }).direction}>(<CompactAmount value={value} unit="%" showRawValue={showRawValue} />)</span>
}

export function CompactAmount({ value, showRawValue = true, ...format }: AmountProps) {
  if (value == null) return <span className="activity-missing text-(--terminal-muted)">—</span>
  const { text, direction } = amountText({ value, ...format })
  return <span className="activity-amount" data-direction={direction} title={showRawValue ? value : undefined}>{text}</span>
}
