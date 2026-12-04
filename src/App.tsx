import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Shell from './components/layout';
import { ToastProvider } from './components/ui';
import { useStore } from './lib/store';
import { useMarketLoop } from './hooks/market';
import Login from './pages/Login';

const Overview = lazy(() => import('./pages/Overview'));
const Markets = lazy(() => import('./pages/Markets'));
const AssetDetail = lazy(() => import('./pages/AssetDetail'));
const Portfolio = lazy(() => import('./pages/Portfolio'));
const Trading = lazy(() => import('./pages/Trading'));
const Transactions = lazy(() => import('./pages/Transactions'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Atlas = lazy(() => import('./pages/Atlas'));
const ImportCenter = lazy(() => import('./pages/ImportCenter'));
const Studio = lazy(() => import('./pages/Studio'));

function PageFallback() {
  return (
    <div className="p-4 space-y-3 animate-fadein">
      <div className="h-8 w-64 bg-panel-raised/60 rounded-sm animate-pulse" />
      <div className="h-40 bg-panel-raised/40 rounded-sm animate-pulse" />
      <div className="h-64 bg-panel-raised/30 rounded-sm animate-pulse" />
    </div>
  );
}

function BootGate() {
  const account = useStore((s) => s.account);
  const seeded = useStore((s) => s.seeded);
  const booting = useStore((s) => s.booting);
  const bootstrap = useStore((s) => s.bootstrap);

  useEffect(() => {
    if (account && !seeded && !booting) void bootstrap();
  }, [account, seeded, booting, bootstrap]);

  useMarketLoop();

  if (!seeded || booting) {
    return (
      <div className="h-full flex items-center justify-center bg-base">
        <div className="panel shadow-panel w-[420px] max-w-[92vw] p-5 animate-fadein">
          <div className="flex items-center gap-2 mb-4">
            <span className="h-[7px] w-[7px] rounded-full bg-pos-bright animate-blink" />
            <span className="text-2xs font-mono tracking-[0.2em] text-ink-mid uppercase">
              Inicializando ambiente de simulação
            </span>
          </div>
          <div className="space-y-1.5 text-2xs font-mono text-ink-low">
            <p>&gt; conta virtual {account?.id ?? '—'} verificada</p>
            <p>&gt; buscando candles históricos reais na exchange…</p>
            <p>&gt; semeando capital inicial com preços verificados</p>
            <p>&gt; restaurando ledger, ordens e configurações</p>
          </div>
          <div className="mt-4 h-[3px] bg-panel-deep rounded-sm overflow-hidden">
            <div className="h-full w-1/2 bg-steel/60 animate-pulse" />
          </div>
        </div>
      </div>
    );
  }
  return null;
}

export default function App() {
  const account = useStore((s) => s.account);
  const location = useLocation();

  if (!account) {
    return (
      <ToastProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="*" element={<Navigate to="/login" replace state={{ from: location.pathname }} />} />
        </Routes>
      </ToastProvider>
    );
  }

  return (
    <ToastProvider>
      <BootGate />
      <Routes>
        <Route path="/login" element={<Navigate to="/" replace />} />
        <Route element={<Shell />}>
          <Route
            index
            element={
              <Suspense fallback={<PageFallback />}>
                <Overview />
              </Suspense>
            }
          />
          <Route
            path="markets"
            element={
              <Suspense fallback={<PageFallback />}>
                <Markets />
              </Suspense>
            }
          />
          <Route
            path="asset/:symbol"
            element={
              <Suspense fallback={<PageFallback />}>
                <AssetDetail />
              </Suspense>
            }
          />
          <Route
            path="portfolio"
            element={
              <Suspense fallback={<PageFallback />}>
                <Portfolio />
              </Suspense>
            }
          />
          <Route
            path="trading"
            element={
              <Suspense fallback={<PageFallback />}>
                <Trading />
              </Suspense>
            }
          />
          <Route
            path="transactions"
            element={
              <Suspense fallback={<PageFallback />}>
                <Transactions />
              </Suspense>
            }
          />
          <Route
            path="analytics"
            element={
              <Suspense fallback={<PageFallback />}>
                <Analytics />
              </Suspense>
            }
          />
          <Route
            path="atlas"
            element={
              <Suspense fallback={<PageFallback />}>
                <Atlas />
              </Suspense>
            }
          />
          <Route
            path="import"
            element={
              <Suspense fallback={<PageFallback />}>
                <ImportCenter />
              </Suspense>
            }
          />
          <Route
            path="studio"
            element={
              <Suspense fallback={<PageFallback />}>
                <Studio />
              </Suspense>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </ToastProvider>
  );
}