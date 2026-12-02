import { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Toaster } from 'sonner';
import AppShell from './components/AppShell';
import RequireAuth from './components/RequireAuth';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { DUR } from './lib/motion';
import { MATCHES_CHANGED_EVENT, readMatches } from './lib/matches';
import { useSeason } from './lib/season';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import UpdatePasswordPage from './pages/UpdatePasswordPage';
import DashboardPage from './pages/DashboardPage';
import AddMatchPage from './pages/AddMatchPage';
import MonthlyPage from './pages/MonthlyPage';
import StatsPage from './pages/StatsPage';
import SettingsPage from './pages/SettingsPage';
import ProfilePage from './pages/ProfilePage';
import AdminPage from './pages/AdminPage';

function useIsMobile() {
  const [mobile, setMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = () => setMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return mobile;
}

function PageFade({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        transition={{ duration: DUR, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

function KorumaliShell() {
  const { session } = useAuth();
  const { sezonId, yukleniyor: sezonYukleniyor } = useSeason();
  const [toplam, setToplam] = useState<number | undefined>(undefined);

  const yenileToplam = useCallback(() => {
    if (!session || sezonYukleniyor) return;
    readMatches(sezonId ?? undefined).then(({ data }) => {
      setToplam(data.reduce((a, m) => a + m.total, 0));
    });
  }, [session, sezonId, sezonYukleniyor]);

  useEffect(() => {
    yenileToplam();
  }, [yenileToplam]);

  useEffect(() => {
    window.addEventListener(MATCHES_CHANGED_EVENT, yenileToplam);
    return () => window.removeEventListener(MATCHES_CHANGED_EVENT, yenileToplam);
  }, [yenileToplam]);

  return (
    <AppShell toplam={toplam}>
      <PageFade>
        <Outlet />
      </PageFade>
    </AppShell>
  );
}

function KorumaliLayout() {
  return (
    <RequireAuth>
      <KorumaliShell />
    </RequireAuth>
  );
}

function AppToaster() {
  const isMobile = useIsMobile();
  return (
    <Toaster
      richColors
      toastOptions={{ duration: 3000 }}
      position={isMobile ? 'top-center' : 'bottom-right'}
    />
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/giris" element={<LoginPage />} />
            <Route path="/kayit" element={<RegisterPage />} />
            <Route path="/sifre-sifirla" element={<ResetPasswordPage />} />
            <Route path="/sifre-yenile" element={<UpdatePasswordPage />} />
            <Route element={<KorumaliLayout />}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/mac-ekle" element={<AddMatchPage />} />
              <Route path="/aylik-tablo" element={<MonthlyPage />} />
              <Route path="/istatistikler" element={<StatsPage />} />
              <Route path="/ayarlar" element={<SettingsPage />} />
              <Route path="/profil" element={<ProfilePage />} />
              <Route path="/admin" element={<AdminPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <AppToaster />
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}
