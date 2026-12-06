import { useState } from 'react'
import { Link } from 'react-router-dom'
import { contactEmail, contactMailto } from '../../lib/contact'
import { WithdrawalDialog } from './WithdrawalDialog'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import { useMemberProfile } from '../../lib/account/profile-context'
import { ProfileAvatar } from '../../shared/ui/ProfileAvatar'
import '../../shared/ui/feature-layout.css'
import './my-page.css'
import './account-page.css'

export function AccountPage({signedIn,onSignOut,login}:{signedIn:boolean;onSignOut:()=>void;login:{provider:'kakao'|'google';signedInAt:string}|null}) {
  const member = useMemberProfile()
  const nickname = member.profile?.nickname
  const [dialog,setDialog]=useState<'logout'|'withdraw'|null>(null)
  if(!signedIn)return <div className="feature-page account-page w-full"><div className="feature-heading gap-5"><h1>계정 관리</h1></div><div className="feature-empty text-center [background:var(--ob-feature-panel)]"><h2>로그인 후 계정을 관리할 수 있어요</h2><p>닉네임과 로그인 정보를 확인하세요</p><Link to="/login" state={{returnTo:'/me/account'}} className="feature-button primary whitespace-nowrap">로그인</Link></div></div>
  return <div className="feature-page account-page w-full"><div className="feature-heading gap-5"><div><h1>계정 관리</h1><p>닉네임과 로그인 정보를 확인하세요</p></div></div>
    <div className="account-layout">
    <div className="account-content"><section id="account-profile" className="account-section scroll-mt-23.75"><header><h2>닉네임</h2><p>가입할 때 정해지는 고정 닉네임이에요.</p></header>
      {member.loading ? null : member.error || !nickname
        ? <p role="status">{member.error || '닉네임을 확인할 수 없어요.'} <button className="feature-text-link" onClick={member.reload}>다시 확인</button></p>
        : <div className="flex items-center gap-3"><ProfileAvatar profile={{ name: nickname }} className="account-initial" /><strong>{nickname}</strong></div>}</section>
    <section id="account-login" className="account-section scroll-mt-23.75"><header><h2>로그인 정보</h2><p>오르네에 로그인할 때 사용하는 방식이에요</p></header><div className="account-provider flex items-center gap-[13px] [background:var(--ob-feature-panel)]"><span className={`provider-symbol w-10 h-10 inline-flex items-center justify-center ${login?.provider==='kakao'?'kakao':''}`}>{login?.provider==='google'?<img src="/assets/auth/google-g.png" alt="" width="22" height="22"/>:login?.provider==='kakao'?'K':'—'}</span><div><h3>{login?.provider==='kakao'?'카카오':login?.provider==='google'?'Google':'로그인 방식 확인 필요'}</h3><p>{login?'현재 로그인에 사용한 계정':'다시 로그인하면 이용한 로그인 방식이 표시돼요'}</p></div>{login&&<span className="account-status [background:var(--orne-surface-12)]">사용 중</span>}</div><dl className="account-login-facts"><div><dt>최근 로그인</dt><dd>{login?new Intl.DateTimeFormat('ko-KR',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Seoul'}).format(new Date(login.signedInAt)):'정보 없음'}{login&&<small>한국 시간 기준</small>}</dd></div><div><dt>비밀번호</dt><dd>소셜 계정에서 관리해요<small>오르네에서는 비밀번호를 설정하지 않아요</small></dd></div></dl><div className="account-logout-row items-center gap-5"><p>현재 브라우저의 오르네 로그인 상태를 종료해요</p><button className="feature-button whitespace-nowrap" onClick={()=>setDialog('logout')}>로그아웃</button></div></section>
    <section id="account-privacy" className="account-section scroll-mt-23.75"><header><h2>개인정보</h2><p>계정 정보의 이용 기준과 문의 방법을 확인하세요</p></header><div className="account-resource-links grid-cols-[1fr_1fr] gap-3.5"><Link to="/privacy"><span>개인정보 처리방침<small>수집 항목과 이용 목적</small></span><span aria-hidden="true">↗</span></Link><a href={contactMailto} title={contactEmail}><span>개인정보 문의<small>열람·정정·삭제에 관한 문의</small></span><span aria-hidden="true">↗</span></a></div></section>
    <section id="account-leave" className="account-section account-withdraw scroll-mt-23.75"><header><h2>회원 탈퇴</h2><p>계정을 정리하기 전에 대회와 개인정보 처리 내용을 확인해주세요</p></header><div className="account-withdraw-row flex items-center justify-between gap-6"><p>로그아웃과 회원 탈퇴는 달라요.<br />안내를 확인하는 것만으로는 탈퇴되지 않아요.</p><button className="feature-button whitespace-nowrap" onClick={()=>setDialog('withdraw')}>탈퇴 안내 보기</button></div></section></div></div>
    {dialog==='withdraw'&&<WithdrawalDialog onClose={()=>setDialog(null)} />}
    {dialog==='logout'&&<FeatureDialog variant="confirmation" title="로그아웃" onClose={()=>setDialog(null)}><div className="feature-dialog-content"><h3>현재 브라우저에서 로그아웃할까요?</h3><p>프로필과 대회 기록은 유지돼요. 마켓과 경제 캘린더는 로그인 없이 볼 수 있어요.</p><div className="account-dialog-actions"><button className="feature-button whitespace-nowrap" onClick={()=>setDialog(null)}>취소</button><button className="feature-button primary whitespace-nowrap" onClick={onSignOut}>로그아웃</button></div></div></FeatureDialog>}
  </div>
}
