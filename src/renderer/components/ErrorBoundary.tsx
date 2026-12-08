// src/renderer/renderer/components/ErrorBoundary.tsx
// React Error Boundary — 捕获渲染错误，防止白屏闪退

import { Component, type ReactNode } from 'react'

interface Props {
  children: ReactNode
  section?: string
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error(`[ErrorBoundary${this.props.section ? `:${this.props.section}` : ''}] 渲染错误:`, error.message, errorInfo.componentStack)
  }

  render(): ReactNode {
    if (this.state.hasError) {
      const section = this.props.section || '应用'
      return (
        <div style={{
          padding: '20px',
          color: 'var(--text-primary, #333)',
          fontSize: '13px',
          background: 'var(--bg-primary, #fff)',
          height: '100%',
          overflow: 'auto'
        }}>
          <h3 style={{ margin: '0 0 8px', color: '#e74c3c' }}>{section}遇到了错误</h3>
          <pre style={{
            background: 'var(--bg-secondary, #f5f5f5)',
            color: 'var(--text-primary, #333)',
            padding: '12px',
            borderRadius: '4px',
            overflow: 'auto',
            whiteSpace: 'pre-wrap',
            maxHeight: '200px'
          }}>
            {this.state.error?.message}
          </pre>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            style={{
              marginTop: '12px',
              padding: '6px 16px',
              cursor: 'pointer',
              border: '1px solid var(--border-color, #d9d9d9)',
              borderRadius: '4px',
              background: 'var(--bg-primary, #fff)',
              color: 'var(--text-primary, #333)'
            }}
          >
            重试
          </button>
        </div>
      )
    }

    return this.props.children
  }
}
