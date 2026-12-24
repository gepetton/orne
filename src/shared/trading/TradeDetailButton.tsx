/** Opens what an order filled at. Practice and the Arena show the same words and shape. */
export function TradeDetailButton({ name, side, onClick }: { name: string; side: string; onClick: () => void }) {
  return <small><button className="activity-detail" type="button" onClick={onClick} aria-label={`${name} ${side} 체결 상세`}>체결 상세 <span aria-hidden="true">›</span></button></small>
}
