import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtClock, fmtDate, type SessionSummary } from '../api';

export default function HistoryPage() {
  const [list, setList] = useState<SessionSummary[] | null>(null);
  useEffect(() => {
    api.history().then(setList);
  }, []);

  if (!list) return <p className="muted">Loading…</p>;
  return (
    <>
      <h1>History</h1>
      {list.length === 0 && <div className="card muted">Finished workouts will show up here.</div>}
      {list.map((s) => (
        <Link key={s.id} to={`/history/${s.id}`} className="card link">
          <div className="row between">
            <strong>{s.dayName}</strong>
            <span className="muted small">{fmtDate(s.startedAt)}</span>
          </div>
          <div className="muted small">{s.routineName}</div>
          <div className="stats">
            <span>⏱ {fmtClock(s.durationSeconds)}</span>
            <span>🏋️ {s.exerciseCount} ex</span>
            <span>✓ {s.setCount} sets</span>
            <span>Σ {Math.round(s.volume).toLocaleString()} kg</span>
          </div>
        </Link>
      ))}
    </>
  );
}
