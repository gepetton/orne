import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { Link } from 'react-router-dom'
import { memberApi } from '../../lib/account/api'
import { useMemberProfile } from '../../lib/account/profile-context'
import { arenaError, competitionHref, competitionPath, readAccount, tradeHref, type Account, type Competition } from '../../lib/arena/api'
import type { useArenaRead } from '../../lib/arena/use-arena'
import { authStore } from '../../lib/auth/session'

type AdmissionProps = {
  competition: Competition
  signedIn: boolean
  account: ReturnType<typeof useArenaRead<Account | null>>
  banner?: boolean
  onJoined?: () => void
}

export function ArenaAdmission({ competition, signedIn, account, banner = false, onJoined }: AdmissionProps) {
  const profile = useMemberProfile()
  const [open, setOpen] = useState(false)
  const nickname = profile.profile?.nickname
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [error, setError] = useState('')
  const lock = useRef(false), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  async function join(checkOnly = false) {
    if (lock.current || (!checkOnly && !nickname)) return
    lock.current = true; setBusy(true); setError('')
    const owner = account.memberId
    const current = () => alive.current && owner === authStore.getSnapshot().user?.member.id
    try {
      // Natural member/competition uniqueness makes rejoining idempotent; read first after a lost response.
      const existing = await readAccount(competition.id)
      if (!current()) return
      if (existing) { setUncertain(false); account.reload(); onJoined?.(); return }
      if (checkOnly) { setUncertain(false); setError('참가 기록이 아직 없어요. 동의 내용을 확인한 뒤 다시 참가할 수 있어요.'); return }
      setUncertain(true)
      await memberApi<Account>(`${competitionPath(competition.id)}/join`, { method: 'POST', body: { nicknamePublicConsent: true } })
      if (current()) { setUncertain(false); account.reload(); onJoined?.() }
    } catch (e) { if (current()) setError(arenaError(e)) }
    finally { lock.current = false; if (current()) setBusy(false) }
  }
  if (!signedIn) return competition.registrationOpen ? <Link className="feature-button light whitespace-nowrap" to="/login" state={{ returnTo: competitionHref(competition.id) }}>참가하기</Link> : null
  if (account.loading) return null
  if (account.error) return <div role="alert">{account.error} <button className="feature-button whitespace-nowrap" onClick={account.reload}>다시 확인</button></div>
  if (account.data) return <Link className="feature-button light whitespace-nowrap" to={tradeHref(competition.id)}>{account.data.tradingEnabled ? '거래하기' : '내 계좌 보기'}</Link>
  if (!competition.registrationOpen) return <span>참가 접수가 종료됐어요.</span>
  const steps = <div className="arena-admission">
    {profile.loading ? null : profile.error ? <p role="alert">{profile.error} <button onClick={profile.reload}>다시 확인</button></p> : !nickname ? <p role="status">닉네임을 확인할 수 없어요. <button onClick={profile.reload}>다시 확인</button></p> : <>
      <div className="arena-admission-notice grid gap-2">
        <p>대회에 참가하면 닉네임 <strong>‘{nickname}’</strong>, 순위, 수익률이 순위표에 공개돼요.</p>
        <p>누구나 대회가 끝난 뒤에도 순위표를 볼 수 있어요. 회원 탈퇴 시 순위표에서 닉네임이 삭제돼요.</p>
      </div>
      <div className="arena-admission-actions flex flex-wrap justify-end gap-2">
        {banner
          ? <button type="button" className="feature-button whitespace-nowrap" disabled={busy} onClick={() => setOpen(false)}>취소</button>
          : !busy && <Link className="feature-button whitespace-nowrap" to={competitionHref(competition.id)}>취소</Link>}
        <button type="button" className={banner ? 'feature-button whitespace-nowrap primary' : 'feature-button whitespace-nowrap light'} disabled={busy} onClick={() => void join(uncertain)}>{busy ? '확인 중…' : uncertain ? '참가 결과 확인' : '공개에 동의하고 참가하기'}</button>
      </div>
    </>}
    {banner && (profile.loading || profile.error || !nickname) && <div className="arena-admission-actions flex flex-wrap justify-end gap-2">
      <button type="button" className="feature-button whitespace-nowrap" disabled={busy} onClick={() => setOpen(false)}>취소</button>
    </div>}
    {error && <p role="alert">{error}</p>}
    {uncertain && !busy && <p>응답을 확인하지 못했어요. 참가 결과부터 다시 확인해 주세요.</p>}
  </div>
  if (!banner) return steps
  return <>
    <button type="button" className="feature-button light whitespace-nowrap" aria-haspopup="dialog" onClick={() => {
      if (!uncertain) setError('')
      setOpen(true)
    }}>참가하기</button>
    {open && createPortal(<FeatureDialog variant="confirmation" title="대회 참가" dismissible={!busy} onClose={() => setOpen(false)} className="arena-join-dialog">
      <div className="feature-dialog-content">{steps}</div>
    </FeatureDialog>, document.body)}
  </>
}
