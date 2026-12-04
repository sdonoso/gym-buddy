import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, LiveProvider, useAuth } from './state';
import { LangProvider, useT } from './i18n';
import Icon from './components/Icon';
import NowBar from './components/NowBar';
import { ConfirmProvider, OfflineBar, ToastProvider } from './components/ui';
import { Welcome, LoginPage, SignupPage } from './pages/Login';
import HomePage from './pages/Home';
import WorkoutPage from './pages/Workout';
import SummaryPage from './pages/Summary';
import RoutinesPage from './pages/Routines';
import RoutineEditor from './pages/RoutineEditor';
import ImportRoutine from './pages/ImportRoutine';
import CrewPage from './pages/Crew';
import HistoryPage from './pages/History';
import HistoryDetail from './pages/HistoryDetail';
import ProgressPage from './pages/Progress';
import ProfilePage from './pages/Profile';
import { registerServiceWorker } from './push';
import './styles.css';

registerServiceWorker();

function TabBar() {
  const { t } = useT();
  const { pathname } = useLocation();
  // Focus screens (workout, summary) and the profile have no tab bar.
  if (pathname.startsWith('/workout') || pathname === '/profile') return null;
  const tabs = [
    { to: '/', icon: 'home', label: t('nav.home') },
    { to: '/routines', icon: 'list', label: t('nav.routines') },
    { to: '/crew', icon: 'users', label: t('nav.crew') },
    { to: '/history', icon: 'calendar', label: t('nav.history') },
  ] as const;
  return (
    <nav className="tabbar" aria-label={t('nav.label')}>
      <NowBar />
      <div className="tabbar-inner">
        {tabs.map((tab) => (
          <NavLink key={tab.to} to={tab.to} end={tab.to === '/'}>
            <Icon name={tab.icon} size={24} stroke={1.8} />
            {tab.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

function Shell() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) {
    return (
      <div className="app">
        <Routes>
          <Route path="/" element={<Welcome />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    );
  }
  return (
    <LiveProvider>
      <ToastProvider>
        <ConfirmProvider>
          <OfflineBar />
          <main className="app">
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/workout" element={<WorkoutPage />} />
              <Route path="/workout/:id/done" element={<SummaryPage />} />
              <Route path="/routines" element={<RoutinesPage />} />
              <Route path="/routines/new" element={<RoutineEditor />} />
              <Route path="/routines/import" element={<ImportRoutine />} />
              <Route path="/routines/:id" element={<RoutineEditor />} />
              <Route path="/crew" element={<CrewPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/history/:id" element={<HistoryDetail />} />
              <Route path="/progress/:name" element={<ProgressPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          <TabBar />
        </ConfirmProvider>
      </ToastProvider>
    </LiveProvider>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <LangProvider>
        <AuthProvider>
          <Shell />
        </AuthProvider>
      </LangProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
