import { Component } from 'react';
import { Coffee, RotateCcw } from 'lucide-react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled UI error:', error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen flex items-center justify-center p-6"
          style={{ background: '#FFFDF5', fontFamily: "'Be Vietnam Pro', system-ui, sans-serif" }}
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
            <h1 className="text-xl font-bold text-[#1E293B]">
              Đã xảy ra lỗi
            </h1>
            <p className="text-sm text-slate-600">
              Vui lòng tải lại trang để tiếp tục.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white border-2 border-[#1E293B] transition hover:-translate-y-0.5"
              style={{ background: '#8B5CF6', boxShadow: '3px 3px 0px 0px #1E293B' }}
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
