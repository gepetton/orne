import { Link } from 'react-router-dom'
import { EmptyState } from '../ui/ui'
import type { SiteFeature } from '../../lib/site/site-features'
import { useSiteFeatures } from '../../lib/site/use-site-features'

const titles: Record<SiteFeature, string> = {
  market: '마켓은 준비 중이에요', practice: '모의매매는 준비 중이에요', arena: 'Arena는 준비 중이에요', account: '로그인과 회원 기능은 준비 중이에요',
}

// Shown where a closed area's address is opened directly: the link may come from a bookmark or a
// share, so the visitor learns the area is coming rather than meeting a silent redirect.
export function FeatureClosed({ feature }: { feature: SiteFeature }) {
  const features = useSiteFeatures()
  const marketOpen = feature !== 'market' && features.market
  return <div className="standard-page" data-feature-closed={feature}>
    <EmptyState icon="clock-3" title={titles[feature]} description={marketOpen ? '지금은 마켓에서 시세와 지표를 볼 수 있어요.' : '조금만 기다려 주세요.'}>
      {marketOpen && <Link to="/" className="ob-button primary">마켓 보기</Link>}
    </EmptyState>
  </div>
}
