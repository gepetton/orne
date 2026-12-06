import { Component, type ReactNode } from 'react'
import { ChunkLoadError } from '../../lib/lazy-with-reload'

type Props = { children: ReactNode; message?: string; homeLink?: boolean }

export class ErrorBoundary extends Component<Props, { failed: boolean; reload: boolean }> {
  state = { failed: false, reload: false }

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, reload: error instanceof ChunkLoadError }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <div className="feature-empty text-center [background:var(--ob-feature-panel)]" role="alert">
      <p>{this.props.message ?? '이 화면을 표시할 수 없습니다.'}</p>
      <button type="button" className="underline" onClick={() => {
        if (this.state.reload) window.location.reload()
        else this.setState({ failed: false, reload: false })
      }}>다시 시도</button>
      {this.props.homeLink && <a href="/" className="ml-4 underline">마켓으로 이동</a>}
    </div>
  }
}
