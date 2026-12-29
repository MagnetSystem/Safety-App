import { Outlet } from "react-router-dom";

export default function AuthLayout() {
  return (
    <div className="auth-sky relative isolate grid min-h-dvh lg:grid-cols-2">
      <div className="hidden flex-col p-12 lg:flex xl:p-16">
        <p className="font-display text-6xl font-semibold tracking-[-0.05em] text-ink xl:text-7xl">Sayaa</p>
        <div className="my-auto pb-24">
          <h1 className="text-4xl leading-[1.1] text-ink xl:text-5xl 2xl:text-6xl">
            <span className="block">Every report heard.</span> <span className="block">Every SOS answered.</span>
          </h1>
          <p className="mt-6 max-w-md text-lg leading-relaxed text-slate-700">
            See alerts, reply to reports and work with your safety team in one place.
          </p>
        </div>
      </div>
      <div className="flex items-center justify-center p-4 sm:p-10">
        <div className="w-full max-w-md">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
