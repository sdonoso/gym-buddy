import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type RoutineSummary } from '../api';
import { useLive } from '../state';

export default function RoutinesPage() {
  const [list, setList] = useState<RoutineSummary[] | null>(null);
  const { crewVersion } = useLive();

  useEffect(() => {
    api.routines().then(setList);
  }, [crewVersion]);

  if (!list) return <p className="muted">Loading…</p>;
  const mine = list.filter((r) => r.isOwner);
  const shared = list.filter((r) => !r.isOwner);

  return (
    <>
      <header className="row between">
        <h1>Routines</h1>
        <Link to="/routines/new" className="btn primary">
          + New
        </Link>
      </header>

      {mine.length === 0 && (
        <div className="card muted">
          No routines yet. Create one with days like “Day 1 – Legs”, “Day 2 – Full body”.
        </div>
      )}
      {mine.map((r) => (
        <RoutineRow key={r.id} r={r} />
      ))}

      {shared.length > 0 && (
        <>
          <h2>Shared with me</h2>
          {shared.map((r) => (
            <RoutineRow key={r.id} r={r} />
          ))}
        </>
      )}
    </>
  );
}

function RoutineRow({ r }: { r: RoutineSummary }) {
  return (
    <Link to={`/routines/${r.id}`} className="card link">
      <div className="row between">
        <strong>{r.name}</strong>
        <span className="muted">
          {r.dayCount} day{r.dayCount === 1 ? '' : 's'}
        </span>
      </div>
      <div className="muted small">
        {r.isOwner ? (r.crewName ? `👥 Shared with ${r.crewName}` : '🔒 Private') : `by ${r.ownerName} · ${r.crewName}`}
      </div>
    </Link>
  );
}
