import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../lib/auth/use-auth'
import { invitation, useExampleGroups } from './groups-example'

const enter = 'mt-8 flex h-12 w-full cursor-pointer items-center justify-center rounded-xl bg-(--orne-brand-navy) text-[15px] font-semibold text-(--orne-paper) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--orne-brand-steel) dark:bg-(--orne-accent-18) dark:text-(--orne-brand-navy)'

/** DEVELOPMENT ONLY. What an invitation link opens: ?groups=demo&invite=…, with &as=member for somebody who is logged in. */
export default function GroupInviteExample() {
  const { pathname, search } = useLocation(), navigate = useNavigate(), auth = useAuth()
  const params = new URLSearchParams(search), groups = useExampleGroups(params.get('mine') === 'none')
  if (!params.has('invite')) return null
  const join = () => {
    groups.join()
    params.delete('invite'); params.delete('as')
    void navigate({ pathname, search: `?${params}` }, { replace: true })
    document.querySelector<HTMLElement>('[data-side-fold="chat"][aria-expanded="false"]')?.click()
  }
  return createPortal(<section aria-label="그룹 초대" className="fixed inset-x-0 top-(--ob-header) bottom-0 z-30 grid place-items-center overflow-y-auto bg-(--ob-background) p-6 text-(--ob-text)">
    <div className="w-full max-w-[360px] pb-[8vh] text-center">
      <p className="text-[14px] text-(--ob-text-muted)">친구 그룹</p>
      <h1 className="mt-2 text-[26px] leading-9 font-bold tracking-[-.02em] break-keep"><bdi>{invitation.name}</bdi></h1>
      <p className="mt-4 text-[15px] leading-6 break-keep"><bdi>{invitation.by}</bdi>님이 초대했어요</p>
      <p className="text-[14px] leading-6 text-(--ob-text-muted)">지금 {invitation.count}명</p>
      {auth.user || params.get('as') === 'member' ? <button type="button" className={enter} onClick={join}>들어가기</button>
        : <Link className={enter} to="/login" state={{ returnTo: pathname + search }}>로그인하고 들어가기</Link>}
    </div>
  </section>, document.body)
}
