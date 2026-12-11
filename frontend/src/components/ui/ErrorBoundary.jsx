import { Component } from 'react';
import { Coffee, RotateCcw } from 'lucide-react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled UI error:', error, info);
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen flex items-center justify-center p-6"
          style={{ background: '#FFFDF5', fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
        >
          <div
            className="max-w-md w-full bg-white border-2 border-[#1E293B] rounded-2xl p-6 text-center space-y-4"
            style={{ boxShadow: '6px 6px 0px 0px #1E293B' }}
          >
            <div
              className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center border-2 border-[#1E293B]"
              style={{ background: '#F472B6', boxShadow: '3px 3px 0px 0px #1E293B' }}
            >
              <Coffee size={24} strokeWidth={2.5} color="#fff" />
            </div>
            <h1 className="text-xl font-bold text-[#1E293B]" style={{ fontFamily: "'Outfit', system-ui, sans-serif" }}>
              Something went wrong
            </h1>
            <p className="text-sm text-slate-600">
              {this.state.error?.message || 'An unexpected UI error occurred. Please reload the page.'}
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white border-2 border-[#1E293B] transition hover:-translate-y-0.5"
              style={{ background: '#8B5CF6', boxShadow: '3px 3px 0px 0px #1E293B', fontFamily: "'Outfit', system-ui, sans-serif" }}
            >
              <RotateCcw size={15} strokeWidth={2.5} />
              <span>Tải lại trang</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
