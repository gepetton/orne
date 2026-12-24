import './reserved-order.css'

/** In the Arena review, under the won debit and conversion fee: a reserved order converts when placed, not when it goes out. */
export function ReservedFxNote() {
  return <p className="reserved-fx-note">예약을 접수하면 바로 달러로 환전돼요. 예약을 취소해도 원화로 되돌아가지 않고 달러로 남아요.</p>
}
