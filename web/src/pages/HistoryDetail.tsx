import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, fmtClock, fmtDate, fmtKg, type Session } from '../api';

export default function HistoryDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [s, setS] = useState<Session | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    api
      .session(Number(id))
      .then(setS)
      .catch((e) => setError(e.message));
  }, [id]);

  if (error && !s) return <p className="error">{error}</p>;
  if (!s) return <p className="muted">Loading…</p>;

  const duration = s.finishedAt ? (Date.parse(s.finishedAt) - Date.parse(s.startedAt)) / 1000 : 0;
  const allSets = s.exercises.flatMap((e) => e.sets);
  const volume = allSets.reduce((a, x) => a + x.reps * x.weight, 0);
  const rests = allSets.map((x) => x.restSeconds).filter((x): x is number => x != null);
  const avgRest = rests.length ? rests.reduce((a, b) => a + b, 0) / rests.length : null;

  async function apply(fn: () => Promise<Session>) {
    setError('');
    try {
      setS(await fn());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function removeWorkout() {
    if (!confirm('Delete this workout from your history? This cannot be undone.')) return;
    await api.discardSession(s!.id);
    nav('/history', { replace: true });
  }

  return (
    <>
      <header className="row between">
        <button className="btn ghost" onClick={() => nav('/history')}>
          ‹ History
        </button>
        <button className={`btn ${editing ? 'primary' : ''}`} onClick={() => setEditing(!editing)}>
          {editing ? 'Done' : '✏️ Edit'}
        </button>
      </header>
      <h1>{s.dayName}</h1>
      <p className="muted">
        {s.routineName} · {fmtDate(s.startedAt)}
      </p>
      {error && <p className="error">{error}</p>}
      <div className="card stats big-stats">
        <div>
          <strong>{fmtClock(duration)}</strong>
          <span>duration</span>
        </div>
        <div>
          <strong>{allSets.length}</strong>
          <span>sets</span>
        </div>
        <div>
          <strong>{Math.round(volume).toLocaleString()}</strong>
          <span>kg volume</span>
        </div>
        <div>
          <strong>{avgRest != null ? fmtClock(avgRest) : '—'}</strong>
          <span>avg rest</span>
        </div>
      </div>

      {s.exercises.map((e) => (
        <section key={e.id} className="card">
          <div className="row between">
            {e.sets.length > 0 ? (
              <Link to={`/progress/${encodeURIComponent(e.name)}`}>
                <strong>{e.name}</strong> <span className="muted">📈</span>
              </Link>
            ) : (
              <strong>{e.name}</strong>
            )}
            {e.machine && <span className="chip">📍 {e.machine}</span>}
          </div>
          <div className="muted small">
            Target {e.targetSets} × {e.targetReps} @ {fmtKg(e.targetWeight)}
          </div>
          {e.sets.length === 0 ? (
            <p className="muted small">Skipped</p>
          ) : (
            <table className="sets">
              <thead>
                <tr>
                  <th>Set</th>
                  <th>Reps</th>
                  <th>Weight</th>
                  <th>Rest</th>
                  {editing && <th />}
                </tr>
              </thead>
              <tbody>
                {e.sets.map((x) => (
                  <tr key={x.id}>
                    <td>{x.setNumber}</td>
                    {editing ? (
                      <>
                        <td>
                          <EditNum value={x.reps} onSave={(v) => apply(() => api.updateSet(x.id, { reps: v }))} />
                        </td>
                        <td>
                          <EditNum value={x.weight} onSave={(v) => apply(() => api.updateSet(x.id, { weight: v }))} />
                        </td>
                      </>
                    ) : (
                      <>
                        <td>{x.reps}</td>
                        <td>{fmtKg(x.weight)}</td>
                      </>
                    )}
                    <td className="muted">{x.restSeconds != null ? fmtClock(x.restSeconds) : '—'}</td>
                    {editing && (
                      <td>
                        <button
                          className="btn icon ghost danger"
                          aria-label="Delete set"
                          onClick={() => confirm('Delete this set?') && apply(() => api.deleteSet(x.id))}
                        >
                          ✕
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ))}

      {editing && (
        <button className="btn ghost danger" onClick={removeWorkout}>
          Delete this workout
        </button>
      )}
    </>
  );
}

function EditNum({ value, onSave }: { value: number; onSave: (v: number) => void }) {
  return (
    <input
      className="inline-num editable"
      type="number"
      inputMode="decimal"
      defaultValue={value}
      key={value}
      onBlur={(e) => {
        const v = Number(e.target.value);
        if (e.target.value !== '' && !Number.isNaN(v) && v !== value) onSave(v);
      }}
    />
  );
}
