import React from 'react';
import type { FirestoreErrorInfo } from '../firebase';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  detail: string | null;
}

function parseFriendlyError(error: Error): { message: string; detail: string | null } {
  try {
    const parsed = JSON.parse(error.message) as Partial<FirestoreErrorInfo>;
    if (parsed && typeof parsed.error === 'string' && parsed.operationType) {
      if (parsed.error.toLowerCase().includes('quota exceeded')) {
        return {
          message:
            'Kuota harian layanan database tercapai. Data lokal di perangkat Anda tetap aman dan akan kembali sinkron setelah kuota direset.',
          detail: parsed.error,
        };
      }
      if (parsed.error.toLowerCase().includes('permission')) {
        return {
          message:
            'Akses sinkronisasi cloud ditolak. Pastikan Anda masuk dengan akun Google terverifikasi yang memiliki ruang kerja ini.',
          detail: `${parsed.operationType} (${parsed.path ?? '-'})`,
        };
      }
      return {
        message: 'Terjadi gangguan sinkronisasi data cloud.',
        detail: parsed.error,
      };
    }
  } catch {
    // not JSON error
  }
  return {
    message: error.message || 'Terjadi kesalahan pada aplikasi.',
    detail: null,
  };
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      detail: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const parsed = parseFriendlyError(error);
    return {
      hasError: true,
      message: parsed.message,
      detail: parsed.detail,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Extracker ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-light-surface text-light-on-surface flex items-center justify-center p-gutter-lg">
          <div className="max-w-lg w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-gutter-lg flex flex-col gap-gutter-md shadow-sm">
            <div className="flex items-center gap-gutter-sm text-light-error">
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                error
              </span>
              <h1 className="font-headline text-title-lg">Gangguan Sinkronisasi Data</h1>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {this.state.message}
            </p>
            {this.state.detail && (
              <p className="font-mono text-mono-sm bg-light-surface-container-low border border-light-outline-variant rounded p-gutter-sm text-light-on-surface-variant break-words">
                {this.state.detail}
              </p>
            )}
            <div className="flex flex-wrap gap-gutter-sm justify-end pt-1">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '', detail: null })}
                className="px-gutter-md py-gutter-sm rounded border border-light-outline-variant font-label text-label-md hover:bg-light-surface-container-low"
              >
                Coba Lagi
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-gutter-md py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-md"
              >
                Muat Ulang Aplikasi
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
