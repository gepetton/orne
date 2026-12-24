import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { ShareSnapshot } from '../../lib/asset-share'
import { renderKakaoCard } from '../../lib/kakao-card'
import { hasQuoteCard, readMarketCover, sendKakao, uploadKakaoCard } from '../../lib/kakao-share'
import { FeatureDialog } from '../../shared/ui/FeatureDialog'

export function KakaoCardDialog({ snapshot, anchor, onClose }: {
  snapshot: Exclude<ShareSnapshot, { kind: 'performance' }>; anchor?: RefObject<HTMLElement | null>; onClose: () => void
}) {
  const body = useRef<HTMLDivElement>(null)
  // On wider screens the card opens as a small bubble under the Kakao button; phones show it as a bottom sheet in CSS.
  useLayoutEffect(() => {
    const dialog = body.current?.closest('dialog')
    const target = anchor?.current
    if (!dialog || !target) return
    const place = () => {
      const button = target.getBoundingClientRect(), width = Math.min(320, window.innerWidth - 32)
      const left = Math.max(16, Math.min(button.right - width, window.innerWidth - 16 - width))
      dialog.dataset.anchored = ''
      dialog.style.setProperty('--kakao-card-top', `${button.bottom + 10}px`)
      dialog.style.setProperty('--kakao-card-left', `${left}px`)
      dialog.style.setProperty('--kakao-card-arrow', `${button.left + button.width / 2 - left}px`)
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [anchor])
  const [preview, setPreview] = useState('')
  const [uploaded, setUploaded] = useState('')
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const prepared = useRef<{ snapshot: typeof snapshot; file: File } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    let localUrl = ''
    async function prepare() {
      try {
        const file = prepared.current?.snapshot === snapshot ? prepared.current.file
          : hasQuoteCard(snapshot) ? await renderKakaoCard(snapshot, controller.signal) : await readMarketCover(snapshot.id)
        if (!active) return
        prepared.current = { snapshot, file }
        localUrl = URL.createObjectURL(file)
        setPreview(localUrl)
        const url = await uploadKakaoCard(file)
        if (active) setUploaded(url)
      } catch {
        if (active) setError('공유 이미지를 준비하지 못했어요.')
      }
    }
    void Promise.resolve().then(() => { return active ? prepare() : undefined })
    return () => {
      active = false
      controller.abort()
      if (localUrl) URL.revokeObjectURL(localUrl)
    }
  }, [snapshot, attempt])

  function send() {
    if (!uploaded) return
    try {
      sendKakao(snapshot, uploaded)
      onClose()
    } catch {
      setError('카카오톡을 열지 못했어요. 다시 눌러 주세요.')
    }
  }
  return <FeatureDialog title="카카오톡 공유" className="kakao-card-dialog" onClose={onClose}>
    <div ref={body} className="kakao-card-body" aria-busy={!uploaded && !error}>
      {preview && <img src={preview} alt={hasQuoteCard(snapshot) ? `${snapshot.name} 추정가 ${snapshot.price} ${snapshot.cardChange}` : `${snapshot.name} 종목 표지`} />}
      {error && <p role="alert">{error}</p>}
      {error && !uploaded ? <button onClick={() => {
        setError('')
        setPreview('')
        setAttempt(n => n + 1)
      }}>다시 준비하기</button> : <button className="kakao-card-send items-center justify-center gap-2" disabled={!uploaded} onClick={send}>
        <img src="/assets/social/kakaotalk-official.png" width="24" height="24" alt="" />
        카카오톡으로 보내기
      </button>}
    </div>
  </FeatureDialog>
}
