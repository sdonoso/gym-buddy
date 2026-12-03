import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, fmtClock, serverNow, type Presence, type Session } from '../api';
import { useAuth, useLive, useTick } from '../state';

/** Live status of a crew-mate who is training right now. */
export default function PartnerCard({
  p,
  compact = false,
  onJoined,
}: {
  p: Presence;
  compact?: boolean;
  /** Called after joining this partner's workout; defaults to opening the Workout tab. */
  onJoined?: (s: Session) => void;
}) {
  useTick(1000);
  const { user } = useAuth();
  const { presence } = useLive();
  const nav = useNavigate();
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');

  const resting = p.restEndsAt ? (Date.parse(p.restEndsAt) - serverNow()) / 1000 : null;
  const restLabel = resting === null ? null : resting > 0 ? `resting ${fmtClock(resting)}` : 'about to start next set';
  const others = p.with.filter((b) => b.userId !== user?.id);
  const withMe = p.with.some((b) => b.userId === user?.id);
  const iAmTraining = !!(user && presence[user.id]);

  async function join() {
    setError('');
    setJoining(true);
    try {
      const s = await api.joinSession(p.sessionId);
      if (onJoined) onJoined(s);
      else nav('/');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setJoining(false);
    }
  }

  if (compact) {
    return (
      <div className={`partner compact ${withMe ? 'together' : ''}`}>
        <span className="dot" /> <strong>{p.displayName}</strong>
        {withMe && ' 🤝'}
        {p.exercise ? (
          <>
            {' · '}
            {p.exercise.name}
            {p.exercise.machine && <> · 📍 {p.exercise.machine}</>}
            {' · '}set {Math.min(p.exercise.setsDone + 1, p.exercise.setsTotal)}/{p.exercise.setsTotal}
          </>
        ) : (
          ' · warming up'
        )}
        {restLabel && <span className="muted"> · {restLabel}</span>}
      </div>
    );
  }

  return (
    <div className="card partner">
      <div className="row between">
        <div>
          <span className="dot" /> <strong>{p.displayName}</strong>
        </div>
        <span className="muted small">⏱ {fmtClock((serverNow() - Date.parse(p.startedAt)) / 1000)}</span>
      </div>
      <div className="muted small">
        {p.routineName} · {p.dayName}
        {withMe ? ' · 🤝 with you' : others.length > 0 && ` · 🤝 with ${others.map((b) => b.displayName).join(', ')}`}
      </div>
      {p.exercise ? (
        <div className="partner-now">
          <div className="partner-ex">{p.exercise.name}</div>
          {p.exercise.machine && <div className="chip big-chip">📍 {p.exercise.machine}</div>}
          <div className="small">
            Exercise {p.exerciseIndex + 1}/{p.exerciseCount} · {p.exercise.setsDone}/{p.exercise.setsTotal} sets done
            {restLabel && (
              <>
                {' '}
                · <span className="accent">{restLabel}</span>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="small">Getting started…</div>
      )}
      <div className="progress thin">
        <div style={{ width: `${(p.totalSetsDone / Math.max(1, p.totalSetsPlanned)) * 100}%` }} />
      </div>
      {!iAmTraining && (
        <button className="btn primary wide join-btn" disabled={joining} onClick={join}>
          🤝 Train together — start {p.dayName}
        </button>
      )}
      {error && <p className="error small">{error}</p>}
    </div>
  );
}
