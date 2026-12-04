import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { withdrawAccount } from '../../lib/auth/session'
import { freshAccountAfterWithdrawal } from '../../lib/auth/signup-contract'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'

export function WithdrawalDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const [step, setStep] = useState<'notice' | 'confirm'>('notice')
  const [acknowledged, setAcknowledged] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  async function submit() {
    if (lock.current || !acknowledged || confirmation !== '탈퇴') return
    lock.current = true; setBusy(true); setError('')
    try {
      const result = await withdrawAccount(uncertain)
      if (result === 'complete') { navigate('/login', { replace: true, state: { notice: '탈퇴가 완료됐어요.' } }); return }
      setUncertain(result === 'unconfirmed')
      setError(result === 'unconfirmed' ? '탈퇴 처리 결과를 확인하지 못했어요. 결과 확인을 다시 눌러 주세요.' : '현재 계정은 탈퇴되지 않았어요. 다시 시도해 주세요.')
    } catch { setError('계정 상태를 확인하지 못했어요. 다시 로그인해 확인해 주세요.') }
    finally { lock.current = false; setBusy(false) }
  }
  return <FeatureDialog title={step === 'notice' ? '탈퇴 전 확인해주세요' : '회원 탈퇴 확인'} dismissible={!busy} onClose={onClose}>
    <div className="feature-dialog-content">
      {step === 'notice' ? <>
        <div className="withdraw-fact"><h3>계정 이용과 공개 프로필</h3><p>계정 접근이 차단되고 닉네임이 삭제돼요. 대회 공개 닉네임과 보유 종목 공개 설정도 해제돼요. 친구 관계와 대기 중인 친구 요청은 정리돼요.</p></div>
        <div className="withdraw-fact"><h3>거래 기록은 보존돼요</h3><p>대회 참가·주문·보유·손익과 금융 기록은 보존돼요. 탈퇴가 보유 포지션을 자동 매도하거나 모든 데이터를 삭제하는 것은 아니에요.</p></div>
        <div className="withdraw-fact"><h3>재가입과 소셜 계정</h3><p>{freshAccountAfterWithdrawal
          ? '다시 로그인해 가입하면 새 회원으로 시작해요. 이전 모의매매·대회 기록은 복원되지 않아요. 같은 대회에 두 번 참가할 수는 없어요.'
          : '새로 로그인한 뒤 명시적으로 재가입할 수 있어요. 기존 회원과 대회 기록이 이어지며 시작금이 다시 지급되지는 않아요.'} Google·카카오 계정 자체가 삭제되거나 소셜 연결이 해제되지는 않아요.</p><Link to="/privacy" target="_blank" rel="noopener" className="underline">개인정보 처리방침</Link></div>
        <label className="withdraw-ack flex cursor-pointer items-start gap-2.25 text-(--orne-text-38)"><input type="checkbox" checked={acknowledged} onChange={e=>setAcknowledged(e.target.checked)} />탈퇴 처리와 기록 보존 내용을 확인했어요</label>
        <div className="account-dialog-actions"><button className="feature-button whitespace-nowrap" onClick={onClose}>계속 이용하기</button><button className="feature-button primary whitespace-nowrap" disabled={!acknowledged} onClick={()=>setStep('confirm')}>확인 단계로</button></div>
      </> : <>
        <p>확인을 위해 아래에 <strong>탈퇴</strong>를 입력해 주세요. 탈퇴하기를 누르면 실제 요청이 전송돼요.</p>
        <label htmlFor="withdraw-confirm">확인 문구</label><input id="withdraw-confirm" className="feature-input" autoComplete="off" disabled={busy || uncertain} value={confirmation} onChange={e=>setConfirmation(e.target.value)} />
        {error && <p role="alert">{error}</p>}
        <div className="account-dialog-actions"><button className="feature-button whitespace-nowrap" disabled={busy} onClick={onClose}>취소</button><button className="feature-button account-danger-button whitespace-nowrap" disabled={busy || confirmation !== '탈퇴'} aria-busy={busy} onClick={()=>{void submit()}}>{busy ? '확인 중…' : uncertain ? '탈퇴 결과 다시 확인' : '탈퇴하기'}</button></div>
      </>}
    </div>
  </FeatureDialog>
}
