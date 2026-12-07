import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// Prevent unhandled async rejections from tearing down the live VJ Control Deck
if (typeof window !== 'undefined') {
  window.addEventListener('unhandledrejection', (e) => {
    e.preventDefault();
    console.warn('[kagura] prevented unhandled rejection:', e.reason);
  });
}

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[kagura] UI boundary caught error:', error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 14,
            padding: 24,
            background: '#0f1219',
            color: '#f2f5fc',
            fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
            textAlign: 'center'
          }}
        >
          <h2 style={{ margin: 0, fontSize: 18 }}>KAGURA VJ vừa gặp lỗi tạm thời</h2>
          <p style={{ margin: 0, maxWidth: 480, opacity: 0.78, fontSize: 13 }}>
            {this.state.error.message || 'Lỗi không xác định khi dựng giao diện.'}
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ error: null });
              window.location.reload();
            }}
            style={{
              padding: '8px 18px',
              borderRadius: 8,
              border: 'none',
              background: '#e85d3f',
              color: '#fff',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Khôi phục giao diện
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
