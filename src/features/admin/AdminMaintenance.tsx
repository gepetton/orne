import { adminTime, useAdminRead } from '../../lib/admin/api'
import { useAdminCommands } from '../../lib/admin/command-context'
import { siteFeatureKeys, siteFeatureLabels, type SiteFeature } from '../../lib/site/site-features'
import { ReadState } from './AdminLiveUI'
type SiteState = { maintenance: boolean; version: number; updatedAt: string }
type AreaState = { features: Record<SiteFeature, boolean>; version: number; updatedAt: string | null }
const areaNotes: Record<SiteFeature, string> = {
  market: '시세·지표 화면. 닫아도 시세 API·스트림·데이터 CDN은 계속 응답합니다.',
  practice: '개인 모의매매 화면과 주문·조회 API.',
  arena: 'Arena 화면, 대회 조회·참가·대회 거래 API.',
  account: '로그인·가입·세션 발급과 내 정보·친구 등 회원 API. 관리자 로그인은 닫아도 유지됩니다.',
}
const objectLabel: Record<SiteFeature, string> = { market: '마켓을', practice: '모의매매를', arena: 'Arena를', account: '로그인·회원 기능을' }
// Opening exposes the area's write APIs to every visitor; closing refuses them for members mid-use.
function areaWarning(area: SiteFeature, open: boolean) {
  if (open && area === 'market') return '마켓을 닫습니다. 마켓 화면이 준비 중 안내로 바뀝니다. 시세 API·스트림·데이터 CDN은 계속 응답합니다.'
  if (open) return `${objectLabel[area]} 닫습니다. 화면에서 메뉴가 사라지고 서버가 해당 API를 거절(503 FEATURE_CLOSED)합니다. 대회 엔진·봇·정산·수집 같은 백그라운드 처리는 계속됩니다.`
  return `${objectLabel[area]} 공개합니다. 점검 모드가 꺼져 있으면 방문자 누구나 바로 이 영역을 쓰고 요청을 보낼 수 있습니다.`
}
export function AdminMaintenance() {
  const { revision, locked, propose } = useAdminCommands()
  const query = useAdminRead<SiteState>('/maintenance', revision)
  const areas = useAdminRead<AreaState>('/site-features', revision)
  const state = query.data, open = areas.data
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
    <div className="admin-site-areas mt-4 pt-3" role="group" aria-label="영역별 공개">
      <h3 className="text-sm font-semibold">영역별 공개</h3>
      <p className="admin-helper">점검 모드가 켜져 있으면 모든 영역이 방문자에게 닫힙니다. 점검을 끄면 아래에서 공개한 영역만 보입니다. 닫힌 영역의 API는 서버가 거절합니다.</p>
      <ReadState read={areas} />
      <ul className="m-0 list-none p-0">
        {siteFeatureKeys.map(area => {
          const current = open?.features[area]
          return <li key={area} className="admin-site-area flex items-center justify-between gap-4 py-2">
            <div className="min-w-0"><strong className="text-[13px]">{siteFeatureLabels[area]}</strong><p className="admin-helper m-0">{areaNotes[area]}</p></div>
            <button type="button" role="switch" aria-label={`${siteFeatureLabels[area]} 공개`} aria-checked={current ?? false} disabled={!open || locked} className="admin-maintenance-switch min-h-10 shrink-0"
              onClick={() => { if (open) propose({ title: `${siteFeatureLabels[area]} ${open.features[area] ? '닫기' : '공개'}`, path: '/admin/site-features/commands', body: { expectedVersion: open.version, data: { [area]: !open.features[area] } }, before: { [area]: open.features[area] }, warning: areaWarning(area, open.features[area]) }) }}>
              <span>{open ? current ? '공개' : '닫힘' : '상태 미확인'}</span>
              {open && <span className="admin-switch-track flex items-center" aria-hidden="true"><span /></span>}
            </button>
          </li>
        })}
      </ul>
      {open && <p className="admin-helper">마지막 변경 {open.updatedAt ? adminTime(open.updatedAt) : '없음(초기값)'}. 버전 {open.version}.</p>}
    </div>
  </section>
}
