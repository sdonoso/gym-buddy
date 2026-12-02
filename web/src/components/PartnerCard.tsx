import { fmtClock, serverNow, type Presence } from '../api';
import { useTick } from '../state';

/** Live status of a crew-mate who is training right now. */
export default function PartnerCard({ p, compact = false }: { p: Presence; compact?: boolean }) {
  useTick(1000);
  const resting = p.restEndsAt ? (Date.parse(p.restEndsAt) - serverNow()) / 1000 : null;
  const restLabel = resting === null ? null : resting > 0 ? `resting ${fmtClock(resting)}` : 'about to start next set';

  if (compact) {
    return (
      <div className="partner compact">
        <span className="dot" /> <strong>{p.displayName}</strong>
        {p.exercise ? (
          <>
            {' · '}{p.exercise.name}
            {p.exercise.machine && <> · 📍 {p.exercise.machine}</>}
            {' · '}set {Math.min(p.exercise.setsDone + 1, p.exercise.setsTotal)}/{p.exercise.setsTotal}
          </>
        ) : ' · warming up'}
        {restLabel && <span className="muted"> · {restLabel}</span>}
      </div>
    );
  }

  return (
    <div className="card partner">
      <div className="row between">
        <div><span className="dot" /> <strong>{p.displayName}</strong></div>
        <span className="muted small">⏱ {fmtClock((serverNow() - Date.parse(p.startedAt)) / 1000)}</span>
      </div>
      <div className="muted small">{p.routineName} · {p.dayName}</div>
      {p.exercise ? (
        <div className="partner-now">
          <div className="partner-ex">{p.exercise.name}</div>
          {p.exercise.machine && <div className="chip big-chip">📍 {p.exercise.machine}</div>}
          <div className="small">
            Exercise {p.exerciseIndex + 1}/{p.exerciseCount} · {p.exercise.setsDone}/{p.exercise.setsTotal} sets done
            {restLabel && <> · <span className="accent">{restLabel}</span></>}
          </div>
        </div>
      ) : (
        <div className="small">Getting started…</div>
      )}
      <div className="progress thin">
        <div style={{ width: `${(p.totalSetsDone / Math.max(1, p.totalSetsPlanned)) * 100}%` }} />
      </div>
    </div>
  );
}
