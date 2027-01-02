import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { withdrawAccount, withdrawalNotices } from '../../lib/auth/session'
import { useDocumentVersion } from '../../lib/auth/document-version'
import { isMemberDataPolicy, signupDocumentPath } from '../../lib/policies/signup-documents'
import { DocumentVersionNotice } from '../../shared/site/DocumentVersionNotice'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'

/** Facts of the documents the member signs up with today; the trial document and the later ones treat a withdrawn account differently. */
function WithdrawalFacts({ version, suspended }: { version: string; suspended: boolean }) {
  const policy = <Link to={signupDocumentPath('privacy', version)} target="_blank" rel="noopener" className="underline">개인정보 처리방침</Link>
  return isMemberDataPolicy(version) ? <>
    {suspended && <div className="withdraw-fact"><h3>운영자가 확인한 뒤 처리해요</h3><p>이용정지 중이라 요청을 접수하면 운영자가 확인한 뒤 탈퇴를 처리해요. 아래 내용은 탈퇴가 처리될 때 적용돼요. 남은 정지 기간(최대 1년) 동안에는 다시 가입할 수 없어요.</p></div>}
    <div className="withdraw-fact"><h3>바로 지워지고 되돌릴 수 없어요</h3><p>로그인 계정과 닉네임, 친구와 차단 정보, 채팅에 쓴 글, 가입 동의 기록이 바로 삭제돼요. 오류로 로그인 계정을 바로 지우지 못하면 5일 안에 삭제해요.</p></div>
    <div className="withdraw-fact"><h3>거래와 대회 기록은 이름을 뗀 채 남아요</h3><p>대회 순위와 장부를 유지하기 위해 닉네임과 로그인 정보를 떼어 내고 보관해요. 내부 회원 번호와 가입일, 마지막 로그인 날짜, 탈퇴일은 기록과 함께 남아요.</p></div>
    <div className="withdraw-fact"><h3>다시 가입하면 새 회원이에요</h3><p>이전 거래 기록과 대회 성적은 새 계정으로 옮길 수 없어요. 끝나지 않은 대회에 참가했다면 다시 가입해도 그 대회에는 다시 참가할 수 없어요.</p></div>
    <div className="withdraw-fact"><h3>카카오와 Google 연결</h3><p>카카오로 가입했다면 카카오 연결도 끊겨요. Google 계정에 남은 연결 표시는 Google 계정 설정에서 지울 수 있어요.</p>{policy}</div>
  </> : <>
    <div className="withdraw-fact"><h3>계정 이용과 공개 프로필</h3><p>계정 접근이 차단되고 닉네임이 삭제돼요. 대회 공개 닉네임과 보유 종목 공개 설정도 해제돼요. 친구 관계와 대기 중인 친구 요청은 정리돼요.</p></div>
    <div className="withdraw-fact"><h3>거래 기록은 보존돼요</h3><p>대회 참가·주문·보유·손익과 금융 기록은 보존돼요. 탈퇴가 보유 포지션을 자동 매도하거나 모든 데이터를 삭제하는 것은 아니에요.</p></div>
    <div className="withdraw-fact"><h3>재가입과 소셜 계정</h3><p>새로 로그인한 뒤 명시적으로 재가입할 수 있어요. 기존 회원과 대회 기록이 이어지며 시작금이 다시 지급되지는 않아요. Google·카카오 계정 자체가 삭제되거나 소셜 연결이 해제되지는 않아요.</p>{policy}</div>
  </>
}

/** `suspended`: opened from the login page by a suspended member. `preview`: development only, shows every step and sends nothing. */
export function WithdrawalDialog({ onClose, suspended = false, preview = false }: { onClose: () => void; suspended?: boolean; preview?: boolean }) {
  const { documents, retry } = useDocumentVersion()
  const navigate = useNavigate()
  const [step, setStep] = useState<'notice' | 'confirm'>('notice')
  const [acknowledged, setAcknowledged] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [changed, setChanged] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false)
  async function submit() {
    if (lock.current || !acknowledged || confirmation !== '탈퇴') return
    if (import.meta.env.DEV && preview) { setError('미리보기라 탈퇴 요청을 보내지 않았어요.'); return }
    lock.current = true; setBusy(true); setError('')
    try {
      const result = await withdrawAccount(uncertain)
      if (result === 'complete' || result === 'received') { navigate('/login', { replace: true, state: { notice: withdrawalNotices[result] } }); return }
      setUncertain(result === 'unconfirmed')
      setChanged(result === 'changed')
      setError({
        unconfirmed: suspended ? '요청이 접수됐는지 확인하지 못했어요. 다시 눌러 주세요.' : '탈퇴 처리 결과를 확인하지 못했어요. 결과 확인을 다시 눌러 주세요.',
        unavailable: '지금은 탈퇴를 처리할 수 없어요. 계정은 그대로예요. 잠시 뒤 다시 시도해 주세요.',
        changed: '계정 상태가 바뀌었어요. 새로고침한 뒤 다시 시도해 주세요.',
        active: '현재 계정은 탈퇴되지 않았어요. 다시 시도해 주세요.',
      }[result])
    } catch { setError('계정 상태를 확인하지 못했어요. 다시 로그인해 확인해 주세요.') }
    finally { lock.current = false; setBusy(false) }
  }
  return <FeatureDialog title={step === 'notice' ? '탈퇴 전 확인해주세요' : '회원 탈퇴 확인'} dismissible={!busy} onClose={onClose}>
    <div className="feature-dialog-content">
      {documents.status !== 'known' ? <DocumentVersionNotice status={documents.status} onRetry={retry} /> : step === 'notice' ? <>
        <WithdrawalFacts version={documents.version} suspended={suspended} />
        <label className="withdraw-ack flex cursor-pointer items-start gap-2.25 text-(--orne-text-38)"><input type="checkbox" checked={acknowledged} onChange={e=>setAcknowledged(e.target.checked)} />탈퇴 처리와 기록 보존 내용을 확인했어요</label>
        <div className="account-dialog-actions"><button className="feature-button whitespace-nowrap" onClick={onClose}>{suspended ? '취소' : '계속 이용하기'}</button><button className="feature-button primary whitespace-nowrap" disabled={!acknowledged} onClick={()=>setStep('confirm')}>확인 단계로</button></div>
      </> : <>
        <p>확인을 위해 아래에 <strong>탈퇴</strong>를 입력해 주세요. 탈퇴하기를 누르면 실제 요청이 전송돼요.</p>
        <label htmlFor="withdraw-confirm">확인 문구</label><input id="withdraw-confirm" className="feature-input" autoComplete="off" disabled={busy || uncertain} value={confirmation} onChange={e=>setConfirmation(e.target.value)} />
        {error && <p role="alert">{error}</p>}
        {changed && <button type="button" className="feature-button whitespace-nowrap" onClick={() => window.location.reload()}>새로고침</button>}
        <div className="account-dialog-actions"><button className="feature-button whitespace-nowrap" disabled={busy} onClick={onClose}>취소</button><button className="feature-button account-danger-button whitespace-nowrap" disabled={busy || changed || confirmation !== '탈퇴'} aria-busy={busy} onClick={()=>{void submit()}}>{busy ? '확인 중…' : uncertain ? suspended ? '다시 요청하기' : '탈퇴 결과 다시 확인' : '탈퇴하기'}</button></div>
      </>}
    </div>
  </FeatureDialog>
}
