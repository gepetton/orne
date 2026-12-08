import { adminTime, useAdminRead } from '../../lib/admin/api'
import { useAdminCommands } from '../../lib/admin/command-context'
import { ReadState } from './AdminLiveUI'
type SiteState = { maintenance: boolean; version: number; updatedAt: string }
export function AdminMaintenance() {
  const { revision, locked, propose } = useAdminCommands()
  const query = useAdminRead<SiteState>('/maintenance', revision)
  const state = query.data
  return <section className="admin-live-section admin-maintenance" data-on={state?.maintenance ? '' : undefined} aria-label="사이트 점검 설정">
    <div className="admin-section-heading justify-between">
      <div>
        <h2>사이트 점검</h2>
        {state && <p className="admin-helper">{state.maintenance ? '방문자에게 점검 화면을 표시합니다.' : '방문자에게 서비스 화면을 표시합니다.'}</p>}
      </div>
      <button type="button" role="switch" aria-label="사이트 점검" aria-checked={state?.maintenance ?? false} disabled={!state || locked} className="admin-maintenance-switch min-h-10" onClick={() => { if (state) propose({ title: state.maintenance ? '사이트 점검 해제' : '사이트 점검 시작', path: '/admin/maintenance/commands', body: { expectedVersion: state.version, data: { maintenance: !state.maintenance } }, before: { maintenance: state.maintenance } }) }}>
        <span>{state ? state.maintenance ? 'ON' : 'OFF' : '상태 미확인'}</span>
        {state && <span className="admin-switch-track flex items-center" aria-hidden="true"><span /></span>}
      </button>
    </div>
    <ReadState read={query} />
    <p className="admin-helper">이 설정은 웹 화면에만 적용됩니다. 관리자 접근과 API 거래 접수, 수집 및 정산은 계속됩니다.</p>
    {state && <p className="admin-helper">마지막 변경 {adminTime(state.updatedAt)}. 열려 있는 화면에는 최대 30초 안에 반영됩니다.</p>}
  </section>
}
