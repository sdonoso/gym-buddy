import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, NavLink, Route, Routes } from 'react-router-dom';
import { AuthProvider, LiveProvider, useAuth } from './state';
import Login from './pages/Login';
import WorkoutPage from './pages/Workout';
import RoutinesPage from './pages/Routines';
import RoutineEditor from './pages/RoutineEditor';
import CrewPage from './pages/Crew';
import HistoryPage from './pages/History';
import HistoryDetail from './pages/HistoryDetail';
import ProgressPage from './pages/Progress';
import { registerServiceWorker } from './push';
import './styles.css';

registerServiceWorker();

function Shell() {
  const { user, loading } = useAuth();
  if (loading) return <div className="center muted">Loading…</div>;
  if (!user) return <Login />;
  return (
    <LiveProvider>
      <main className="page">
        <Routes>
          <Route path="/" element={<WorkoutPage />} />
          <Route path="/routines" element={<RoutinesPage />} />
          <Route path="/routines/new" element={<RoutineEditor />} />
          <Route path="/routines/:id" element={<RoutineEditor />} />
          <Route path="/crew" element={<CrewPage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/history/:id" element={<HistoryDetail />} />
          <Route path="/progress/:name" element={<ProgressPage />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
      <nav className="tabbar">
        <NavLink to="/" end>
          🏋️<span>Workout</span>
        </NavLink>
        <NavLink to="/routines">
          📋<span>Routines</span>
        </NavLink>
        <NavLink to="/crew">
          👥<span>Crew</span>
        </NavLink>
        <NavLink to="/history">
          📈<span>History</span>
        </NavLink>
      </nav>
    </LiveProvider>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
