import { Component, type ReactNode } from 'react'

export class ChartErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <div className="feature-empty" role="status">
      차트를 표시할 수 없습니다. <button type="button" className="underline" onClick={() => this.setState({ failed: false })}>다시 시도</button>
    </div>
  }
}
