import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { CarScreenPreview } from './components/CarScreenPreview.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected rendering error',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            width: '100%',
            height: '100%',
            background: '#101114',
            color: '#f0f2f5',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            padding: 24,
            textAlign: 'center',
            fontFamily: 'system-ui, sans-serif',
          }}
        >
          <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: '0.14em' }}>
            IGNIS LAUNCHER
          </div>
          <div style={{ fontSize: 12, color: 'rgba(240,242,245,0.6)', maxWidth: 460 }}>
            {this.state.message}
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              marginTop: 6,
              padding: '10px 22px',
              borderRadius: 9999,
              border: '1px solid rgba(255,255,255,0.2)',
              background: 'rgba(255,255,255,0.08)',
              color: '#f0f2f5',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Reload Launcher
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <CarScreenPreview>
      <App />
    </CarScreenPreview>
  </RootErrorBoundary>
);

const isAndroidAssetHost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'appassets.androidplatform.net' ||
    window.location.protocol === 'file:');

if (
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  !isAndroidAssetHost &&
  (window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        window.setTimeout(() => {
          reg.update().catch(() => {});
        }, 4000);
      })
      .catch(() => {
        // Service worker unavailable in restricted iframe preview
      });
  });
}
