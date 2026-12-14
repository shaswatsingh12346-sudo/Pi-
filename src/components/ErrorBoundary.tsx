import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { PiLogo } from './PiLogo';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Kuch unexpected error aa gaya.',
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Pi App ErrorBoundary:', error, info);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#05060f] p-4 text-slate-100">
          <div className="w-full max-w-md rounded-3xl border border-rose-400/30 bg-[#12152e] p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex justify-center">
              <PiLogo size={42} />
            </div>
            <AlertTriangle className="mx-auto mb-2 h-8 w-8 text-amber-400" />
            <h2 className="text-lg font-bold text-white">Thodi dikkat aa gayi</h2>
            <p className="mt-2 text-xs text-slate-300">
              Page ko reload karke dubara try karo. Agar Firestore permission issue ho toh rules ya login check karo.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-[#5b5bff] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#4949e0]"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Reload Page</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
