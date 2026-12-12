import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Candle, CandleInterval } from '../../lib/candle-data'
import type { LiveQuote } from '../../lib/market/api'
import { shareAssetLink, shareClipboardText, shareSnapshot, storyImage, type ShareSnapshot } from '../../lib/asset-share'
import { kakaoConfigured, loadKakao, sendKakao } from '../../lib/kakao-share'
import { shareChannels, type ShareChannel } from '../../lib/share-channels'
import { KakaoCardDialog } from './KakaoCardDialog'
import { OrneIcon } from '../../shared/icons/OrneIcon'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'
import './asset-share.css'

export function AssetShareActions({ id, name, symbol, icon, quote, getBars, interval, shareStoryMarketData }: {
  id: string; name: string; symbol: string; icon: string; quote: LiveQuote; getBars: (target: CandleInterval, kakao: boolean) => Candle[] | ((signal: AbortSignal) => Promise<Candle[]>); interval: CandleInterval; shareStoryMarketData: boolean
}) {
  return <ShareActions capture={channel => {
    if (channel === 'copy' || (channel === 'instagram' && !shareStoryMarketData)) return shareAssetLink(id, name, symbol)
    const target = channel === 'kakao' && interval.endsWith('m') ? '5m' : interval
    const bars = getBars(target, channel === 'kakao')
    return { ...shareSnapshot(id, name, symbol, quote, typeof bars === 'function' ? [] : bars, target, icon), loadBars: typeof bars === 'function' ? bars : undefined }
  }} />
}

export function ShareActions({ capture, copyLabel = '링크 복사' }: { capture: ((channel: ShareChannel) => ShareSnapshot) | null; copyLabel?: string }) {
  const kakaoButton = useRef<HTMLButtonElement>(null)
  const [kakaoCard, setKakaoCard] = useState<Exclude<ShareSnapshot, { kind: 'performance' }> | null>(null)
  const instagramButton = useRef<HTMLButtonElement>(null)
  const [snapshot, setSnapshot] = useState<ShareSnapshot | null>(null)
  const [status, setStatus] = useState(''), [error, setError] = useState(''), [ready, setReady] = useState(false)
  const [copyNotice, setCopyNotice] = useState(0)
  useEffect(() => {
    if (!copyNotice) return
    const timer = window.setTimeout(() => setCopyNotice(0), 2400)
    return () => window.clearTimeout(timer)
  }, [copyNotice])
  const enabled = capture !== null
  useEffect(() => {
    if (!enabled || !shareChannels.kakao || !kakaoConfigured) return
    let active = true
    void loadKakao().then(() => { if (active) setReady(true) }).catch(() => {})
    return () => { active = false }
  }, [enabled])
  async function copy() {
    if (!capture) return
    const current = capture('copy')
    const text = shareClipboardText(current)
    setError('')
    try {
      await navigator.clipboard.writeText(text)
      setStatus(current.kind === 'performance' ? '공유 문구를 복사했습니다.' : '')
      if (current.kind !== 'performance') setCopyNotice(count => count + 1)
    }
    catch { setCopyNotice(0); setError(current.kind === 'performance' ? `복사하지 못했습니다. 다음 문구를 직접 복사해 주세요. ${text}` : `링크를 복사하지 못했습니다. 주소를 직접 복사해 주세요. ${text}`); setStatus('') }
  }
  function kakao() {
    if (!capture) return
    setError(''); setStatus('')
    if (!kakaoConfigured) { setError(`카카오 공유 설정을 준비 중입니다. ‘${copyLabel}’를 이용해 주세요.`); return }
    if (!ready) {
      setStatus('카카오 공유를 준비 중입니다. 잠시 후 다시 눌러 주세요.')
      void loadKakao().then(() => { setReady(true); setStatus('카카오 공유가 준비됐습니다. 버튼을 다시 눌러 주세요.') }).catch(e => { setStatus(''); setError(e.message) })
      return
    }
    const current = capture('kakao')
    if (current.kind !== 'performance') {
      setKakaoCard(current)
      return
    }
    try { sendKakao(current) }
    catch { setError(`카카오 공유창을 열지 못했습니다. 다시 시도하거나 ‘${copyLabel}’를 이용해 주세요.`) }
  }
  return <>
    <div className="detail-share-actions inline-flex shrink-0 items-center">
      {shareChannels.instagram && <button type="button" className="ob-button icon-button ghost detail-share detail-social-share is-instagram" aria-label="인스타그램 스토리 공유" ref={instagramButton} title="인스타그램 스토리 이미지 만들기" disabled={!enabled} onClick={() => { if (capture) { setError(''); setStatus(''); setSnapshot(capture('instagram')) } }}>
        <img src="/assets/social/instagram-official.png" width="32" height="32" alt="" />
      </button>}
      {shareChannels.kakao && <button type="button" className="ob-button icon-button ghost detail-share detail-social-share is-kakao" aria-label="카카오톡 공유" ref={kakaoButton} title="카카오톡 공유" disabled={!enabled} onClick={kakao}>
        <img src="/assets/social/kakaotalk-official.png" width="32" height="32" alt="" />
      </button>}
      <button type="button" className="ob-button icon-button ghost detail-share detail-copy-link" aria-label={copyLabel} title={copyLabel} disabled={!enabled} onClick={() => void copy()}>
        <OrneIcon name="share" size={18} />
        <svg className="detail-link-glyph" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m8.5 15.5 7-7M10 7l2.5-2.5a4.95 4.95 0 0 1 7 7L17 14M14 17l-2.5 2.5a4.95 4.95 0 0 1-7-7L7 10" />
        </svg>
      </button>
    </div>
    {(status || error) && <div className="asset-share-feedback" role={error ? 'alert' : 'status'}>{error || status}</div>}
    {copyNotice > 0 && createPortal(<div className="asset-copy-toast pointer-events-none z-100 [transform:translateX(-50%)] [background:var(--orne-brand-graphite)]" role="status">링크를 복사했습니다.</div>, document.body)}
    {kakaoCard && <KakaoCardDialog snapshot={kakaoCard} onClose={() => {
      setKakaoCard(null)
      requestAnimationFrame(() => kakaoButton.current?.focus())
    }} />}
    {snapshot && <StoryDialog key={snapshot.capturedAt} snapshot={snapshot} copyLabel={copyLabel} onClose={() => { setSnapshot(null); requestAnimationFrame(() => instagramButton.current?.focus()) }} />}
  </>
}

function StoryDialog({ snapshot, copyLabel, onClose }: { snapshot: ShareSnapshot; copyLabel: string; onClose: () => void }) {
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null)
  const [error, setError] = useState(''), [status, setStatus] = useState(''), [revision, setRevision] = useState(0)
  const [sharing, setSharing] = useState(false)
  const performance = snapshot.kind === 'performance'
  const previewAlt = snapshot.kind === 'performance' ? `${snapshot.label} ${snapshot.value} 스토리 미리보기`
    : snapshot.kind === 'asset-link' ? `${snapshot.name} 스토리 미리보기`
    : `${snapshot.name} ${snapshot.price} ${snapshot.change} 스토리 미리보기`
  useEffect(() => {
    let active = true, url = ''
    void storyImage(snapshot).then(blob => {
      if (!active) return
      url = URL.createObjectURL(blob); setImage({ blob, url })
    }).catch(e => { if (active) setError(e.message) })
    return () => { active = false; if (url) URL.revokeObjectURL(url) }
  }, [snapshot, revision])
  const file = image ? new File([image.blob], `orne-${snapshot.id}-story.png`, { type: 'image/png' }) : null
  const canShare = file && typeof navigator.canShare === 'function' && typeof navigator.share === 'function' && navigator.canShare({ files: [file] })
  async function systemShare() {
    if (!file || sharing) return
    setSharing(true); setError(''); setStatus('')
    try { await navigator.share({ files: [file] }); setStatus('공유창 처리가 완료됐습니다. 게시 여부는 선택한 앱에서 확인해 주세요.') }
    catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) setError('공유창을 열지 못했습니다. 이미지 저장을 이용해 주세요.') }
    finally { setSharing(false) }
  }
  return <FeatureDialog title="인스타그램 스토리 이미지" onClose={onClose}>
    <div className="asset-share-panel">
      <div className="asset-share-preview aspect-9/16 place-items-center text-(--orne-text-61) [background:var(--orne-surface-12)]" aria-busy={!image && !error}>
        {image ? <img src={image.url} alt={previewAlt} width="1080" height="1920" />
          : <p role="status">{error || '이미지를 만들고 있습니다.'}</p>}
      </div>
      <div className="asset-share-options items-stretch">
        <p>이미지를 저장한 뒤 인스타그램 앱의 스토리에 올려 주세요.</p>
        <p className="asset-share-caption">{performance ? (snapshot.id === 'arena' ? '대회 이름과 평가 시점의 내 순위를 공유합니다.' : '보유 종목의 평가 수익률을 공유합니다.')
          : snapshot.kind === 'asset-link' ? '종목명과 오르네 상세 주소가 이미지에 들어갑니다.'
          : '가격과 차트는 이 창을 연 시점의 정보입니다.'}</p>
        {image && <a className="asset-share-primary" href={image.url} download={`orne-${snapshot.id}-story.png`}>이미지 저장</a>}
        {canShare && <button type="button" disabled={sharing} onClick={() => void systemShare()}>{sharing ? '공유창을 여는 중…' : '다른 앱으로 공유'}</button>}
        <button type="button" onClick={async () => {
          setError(''); try { await navigator.clipboard.writeText(shareClipboardText(snapshot)); setStatus(performance ? '공유 문구를 복사했습니다.' : '링크를 복사했습니다.') }
          catch { setError(`복사하지 못했습니다. ${shareClipboardText(snapshot)}`) }
        }}>{copyLabel}</button>
        {error && <p role="alert">{error}</p>}
        {error && !image && <button type="button" onClick={() => { setError(''); setRevision(n => n + 1) }}>다시 만들기</button>}
        {status && <p role="status">{status}</p>}
      </div>
    </div>
  </FeatureDialog>
}
