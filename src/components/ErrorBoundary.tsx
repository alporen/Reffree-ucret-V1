import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
}

export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uygulama render hatası:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] px-4 text-[var(--text)]">
          <div className="panel max-w-md p-6 text-center">
            <AlertTriangle size={36} className="mx-auto text-[var(--gold)]" />
            <h1 className="mt-3 text-lg font-bold">Beklenmeyen bir hata oluştu</h1>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Sayfa yüklenirken bir sorun çıktı. Sayfayı yenileyerek devam edebilirsiniz.
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="btn-primary inline-flex items-center gap-2 text-sm"
              >
                <RotateCcw size={16} /> Sayfayı yenile
              </button>
              <button
                type="button"
                onClick={() => { window.location.href = '/'; }}
                className="btn-ghost text-sm"
              >
                Ana sayfa
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
