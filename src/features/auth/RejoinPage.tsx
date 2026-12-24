import { useState } from 'react'
import { Link } from 'react-router-dom'
import { completeRejoin } from '../../lib/auth/session'
import { signupDocumentPath, trialPolicyVersion } from '../../lib/policies/signup-documents'
import './signup/signup.css'

export function RejoinPage({ busy, error, onCancel }: { busy: boolean; error: string | null; onCancel: () => void | Promise<void> }) {
  const [acknowledged, setAcknowledged] = useState(false)
  return <div className="signup-shell grid-rows-[auto_1fr_auto] [background:var(--signup-paper)]"><main className="signup-main" aria-labelledby="rejoin-title">
    <div className="signup-heading"><p className="signup-eyebrow">재가입</p><h1 id="rejoin-title">기존 계정으로<br />다시 시작할까요?</h1></div>
    <p className="signup-intro">탈퇴한 계정이에요. 재가입을 선택해야 다시 이용할 수 있어요.</p>
    <p className="my-4 text-sm leading-7">이전 회원 식별자와 대회·거래 기록은 이어져요. 닉네임은 자동으로 정해지며, 대회 시작금은 다시 지급되지 않아요. 공개 닉네임과 보유 종목 공개 설정도 자동으로 복원되지 않아요.</p>
    <label className="signup-select-all flex cursor-pointer items-center gap-3"><input type="checkbox" disabled={busy} checked={acknowledged} onChange={e=>setAcknowledged(e.target.checked)} /><span>기록 보존과 재가입 내용을 확인했어요</span></label>
    <p className="signup-privacy"><Link to={signupDocumentPath('terms', trialPolicyVersion)} target="_blank">이용약관</Link> · <Link to={signupDocumentPath('privacy', trialPolicyVersion)} target="_blank">개인정보 처리방침</Link></p>
    <button className="signup-submit h-14 w-full justify-between" disabled={busy || !acknowledged} aria-busy={busy} onClick={()=>{void completeRejoin()}}>{busy ? '처리 중…' : '기존 계정으로 재가입'}</button>
    {error && <p role="alert" className="signup-notice">{error}</p>}
    <div className="signup-cancel text-center"><button disabled={busy} onClick={()=>{void onCancel()}}>재가입하지 않고 나가기</button></div>
  </main></div>
}
