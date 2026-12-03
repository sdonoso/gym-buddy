import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, fmtDate, fmtKg, type ExerciseSummary, type ProgressPoint } from '../api';
import LineChart from '../components/LineChart';

/** List of every exercise you've logged → tap one to see its progress. */
export function ExerciseList() {
  const [list, setList] = useState<ExerciseSummary[] | null>(null);
  useEffect(() => {
    api.exercises().then(setList);
  }, []);
  if (!list) return <p className="muted">Loading…</p>;
  if (list.length === 0)
    return <div className="card muted">Finish a workout to start tracking progress per exercise.</div>;
  return (
    <>
      {list.map((e) => (
        <Link key={e.name} to={`/progress/${encodeURIComponent(e.name)}`} className="card link row between">
          <div>
            <strong>{e.name}</strong>
            <div className="muted small">
              {e.sessions} workout{e.sessions === 1 ? '' : 's'} · last {fmtDate(e.lastAt)}
            </div>
          </div>
          <span className="small">best {fmtKg(e.bestWeight)} ›</span>
        </Link>
      ))}
    </>
  );
}

export default function ProgressPage() {
  const { name = '' } = useParams();
  const nav = useNavigate();
  const [data, setData] = useState<ProgressPoint[] | null>(null);

  useEffect(() => {
    api.progress(name).then(setData);
  }, [name]);

  if (!data) return <p className="muted">Loading…</p>;
  const best = data.reduce((a, p) => (p.topWeight > a.topWeight ? p : a), data[0]);
  const best1rm = Math.max(...data.map((p) => p.est1RM));
  const first = data[0];
  const latest = data.at(-1);
  const change = first && latest ? latest.topWeight - first.topWeight : 0;

  return (
    <>
      <button className="btn ghost" onClick={() => nav(-1)}>
        ‹ Back
      </button>
      <h1>{name}</h1>
      {data.length === 0 ? (
        <div className="card muted">No finished workouts with this exercise yet.</div>
      ) : (
        <>
          <div className="card stats big-stats">
            <div>
              <strong>{fmtKg(best.topWeight)}</strong>
              <span>best set ({best.topReps} reps)</span>
            </div>
            <div>
              <strong>{fmtKg(best1rm)}</strong>
              <span>est. 1RM</span>
            </div>
            <div>
              <strong>
                {change >= 0 ? '+' : ''}
                {fmtKg(change)}
              </strong>
              <span>since first</span>
            </div>
            <div>
              <strong>{data.length}</strong>
              <span>workouts</span>
            </div>
          </div>

          <div className="card">
            <LineChart
              title="Top set weight"
              format={fmtKg}
              points={data.map((p) => ({
                date: p.date,
                value: p.topWeight,
                detail: `${p.topReps} reps · ${p.dayName}`,
              }))}
            />
          </div>
          <div className="card">
            <LineChart
              title="Volume (reps × kg)"
              format={(v) => `${Math.round(v).toLocaleString()} kg`}
              points={data.map((p) => ({
                date: p.date,
                value: p.volume,
                detail: `${p.sets.length} sets · ${p.totalReps} reps`,
              }))}
            />
          </div>

          <h2>All workouts</h2>
          <div className="card">
            <table className="sets">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Sets (reps×kg)</th>
                  <th>1RM</th>
                </tr>
              </thead>
              <tbody>
                {[...data].reverse().map((p) => (
                  <tr key={p.sessionId} onClick={() => nav(`/history/${p.sessionId}`)} className="clickable">
                    <td className="nowrap">
                      {new Date(p.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                    </td>
                    <td className="small">{p.sets.map((s) => `${s.reps}×${s.weight}`).join(', ')}</td>
                    <td className="muted">{Math.round(p.est1RM)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
