import React from 'react';

type AppErrorBoundaryState = {
  hasError: boolean;
};

export class AppErrorBoundary extends React.Component<
  React.PropsWithChildren,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): AppErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('YUKU: terjadi kesalahan saat aplikasi ditampilkan.', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main
          className="flex min-h-[100dvh] items-center justify-center bg-white px-5 py-10 text-slate-900"
          role="alert"
          aria-live="assertive"
        >
          <section className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-purple-50 text-xl font-bold text-[#53169D]" aria-hidden="true">
              !
            </div>
            <h1 className="text-lg font-bold">YUKU belum dapat ditampilkan</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Terjadi kendala saat membuka halaman. Data akun dan booking Anda tidak dihapus.
              Muat ulang aplikasi untuk mencoba kembali.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 min-h-11 w-full rounded-xl bg-[#53169D] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#42117F] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#53169D]"
            >
              Muat ulang aplikasi
            </button>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}
