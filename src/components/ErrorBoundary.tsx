import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Neočekivana greška u aplikaciji.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('FaksWars ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#E7D7BA] text-[#2A1D12] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#F5ECD9] border border-[#B99C72] rounded-2xl p-6 space-y-4 shadow-md">
            <h2 className="text-xl font-bold text-[#9E2A2B]">Došlo je do greške</h2>
            <p className="text-sm text-[#4F3B27] leading-relaxed">
              Aplikacija je naišla na problem pri učitavanju podataka. Osveži stranicu ili pokušaj ponovo.
            </p>
            <div className="text-xs font-mono bg-[#EAD9BC] border border-[#C7AE88] rounded-lg p-3 text-[#5C442E] break-all">
              {this.state.errorMessage}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 px-4 rounded-xl bg-[#9E2A2B] text-[#FAF3E6] font-semibold text-sm hover:bg-[#822021] transition-colors"
            >
              Osveži FaksWars
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
