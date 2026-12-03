import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, fmtClock, fmtDate, type SessionSummary } from '../api';
import { ExerciseList } from './Progress';

export default function HistoryPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'exercises' ? 'exercises' : 'workouts';

  return (
    <>
      <h1>History</h1>
      <div className="segmented" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'workouts'}
          className={tab === 'workouts' ? 'on' : ''}
          onClick={() => setParams({})}
        >
          Workouts
        </button>
        <button
          role="tab"
          aria-selected={tab === 'exercises'}
          className={tab === 'exercises' ? 'on' : ''}
          onClick={() => setParams({ tab: 'exercises' })}
        >
          Progress by exercise
        </button>
      </div>
      {tab === 'workouts' ? <WorkoutList /> : <ExerciseList />}
    </>
  );
}

function WorkoutList() {
  const [list, setList] = useState<SessionSummary[] | null>(null);
  useEffect(() => {
    api.history().then(setList);
  }, []);

  if (!list) return <p className="muted">Loading…</p>;
  if (list.length === 0) return <div className="card muted">Finished workouts will show up here.</div>;
  return (
    <>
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
