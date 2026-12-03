import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  api,
  fmtClock,
  fmtKg,
  serverNow,
  type Routine,
  type RoutineSummary,
  type Presence,
  type Session,
  type SessionExercise,
} from '../api';
import { useAuth, useLive, useTick } from '../state';
import PartnerCard from '../components/PartnerCard';

export default function WorkoutPage() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [error, setError] = useState('');
  const { selfVersion } = useLive();

  // Initial load + resync whenever my workout changes (another device, or a reconnect).
  useEffect(() => {
    api
      .activeSession()
      .then(setSession)
      .catch((e) => setError(e.message));
  }, [selfVersion]);

  if (error) return <p className="error">{error}</p>;
  if (session === undefined) return <p className="muted">Loading…</p>;
  return session ? (
    <ActiveWorkout session={session} setSession={setSession} />
  ) : (
    <StartWorkout onStarted={setSession} />
  );
}

// ------------------------------------------------------------------ start
function StartWorkout({ onStarted }: { onStarted: (s: Session) => void }) {
  const [routines, setRoutines] = useState<RoutineSummary[] | null>(null);
  const [selected, setSelected] = useState<Routine | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.routines().then((list) => {
      setRoutines(list);
      const last = Number(localStorage.getItem('gymbuddy.lastRoutine'));
      const pick = list.find((r) => r.id === last) ?? list[0];
      if (pick) api.routine(pick.id).then(setSelected);
    });
  }, []);

  async function start(dayId: number) {
    try {
      localStorage.setItem('gymbuddy.lastRoutine', String(selected!.id));
      onStarted(await api.startSession(selected!.id, dayId));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <h1>Let’s train 💪</h1>
      <PartnersNow onJoined={onStarted} />
      {routines?.length === 0 && (
        <div className="card">
          <p>You don’t have a routine yet.</p>
          <Link to="/routines/new" className="btn primary">
            Create your first routine
          </Link>
        </div>
      )}
      {routines && routines.length > 0 && (
        <div className="card stack">
          <label>
            Routine
            <select value={selected?.id ?? ''} onChange={(e) => api.routine(Number(e.target.value)).then(setSelected)}>
              {routines.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {r.isOwner ? '' : ` (by ${r.ownerName})`}
                </option>
              ))}
            </select>
          </label>
          {error && <p className="error">{error}</p>}
          {selected?.days.map((d) => (
            <button
              key={d.id}
              className="btn big day-btn"
              disabled={d.exercises.length === 0}
              onClick={() => start(d.id!)}
            >
              <span>▶ {d.name}</span>
              <span className="muted small">{d.exercises.length} exercises</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

function PartnersNow({ compact = false, onJoined }: { compact?: boolean; onJoined?: (s: Session) => void }) {
  const { presence } = useLive();
  const { user } = useAuth();
  const others = Object.values(presence).filter((p) => p.userId !== user?.id);
  if (others.length === 0) return compact ? null : <p className="muted small">No crew-mates training right now.</p>;
  return (
    <div className="stack">
      {!compact && <h2>Training now</h2>}
      {others.map((p) => (
        <PartnerCard key={p.userId} p={p} compact={compact} onJoined={onJoined} />
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ active
function ActiveWorkout({ session, setSession }: { session: Session; setSession: (s: Session | null) => void }) {
  const nav = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useTick(1000);

  const { presence } = useLive();
  const current = session.exercises.find((e) => e.id === session.currentExerciseId) ?? session.exercises[0];
  // Crew-mates in this linked workout, with their live status.
  const buddies = session.with.map((b) => presence[b.userId]).filter((p): p is Presence => !!p);
  const buddiesOn = (name: string) => buddies.filter((b) => b.exercise?.name.toLowerCase() === name.toLowerCase());
  const elapsed = (serverNow() - Date.parse(session.startedAt)) / 1000;

  async function run(fn: () => Promise<Session | void>) {
    setError('');
    setBusy(true);
    try {
      const s = await fn();
      if (s) setSession(s);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    const done = session.exercises.reduce((a, e) => a + e.sets.length, 0);
    if (!confirm(done ? 'Finish and save this workout?' : 'No sets logged. Finish anyway?')) return;
    await run(async () => {
      const s = await api.finishSession(session.id);
      setSession(null);
      nav(`/history/${s.id}`);
    });
  }

  async function discard() {
    if (!confirm('Discard this workout? Nothing will be saved.')) return;
    await run(async () => {
      await api.discardSession(session.id);
      setSession(null);
    });
  }

  return (
    <>
      <header className="workout-head">
        <div>
          <div className="muted small">{session.routineName}</div>
          <h1>{session.dayName}</h1>
          {session.with.length > 0 && (
            <div className="small accent">🤝 with {session.with.map((b) => b.displayName).join(', ')}</div>
          )}
        </div>
        <div className="elapsed">⏱ {fmtClock(elapsed)}</div>
      </header>

      <PartnersNow compact />

      <div className="ex-tabs">
        {session.exercises.map((e) => {
          const complete = e.sets.length >= e.targetSets;
          return (
            <button
              key={e.id}
              className={`ex-tab ${e.id === current?.id ? 'active' : ''} ${complete ? 'complete' : ''}`}
              onClick={() => run(() => api.updateSession(session.id, { currentExerciseId: e.id }))}
            >
              {complete ? '✓ ' : ''}
              {e.name}
              <span className="small">
                {e.sets.length}/{e.targetSets}
                {buddiesOn(e.name)
                  .map((b) => ` · 🤝 ${b.displayName}`)
                  .join('')}
              </span>
            </button>
          );
        })}
      </div>

      {error && <p className="error">{error}</p>}
      {current && (
        <ExerciseCard
          key={current.id}
          ex={current}
          buddies={buddiesOn(current.name)}
          busy={busy}
          onLog={(reps, weight) => run(() => api.logSet(session.id, current.id, reps, weight))}
          onEditSet={(id, patch) => run(() => api.updateSet(id, patch))}
          onDeleteSet={(id) => confirm('Delete this set?') && run(() => api.deleteSet(id))}
          onNext={() => {
            const next =
              session.exercises.find((e) => e.position > current.position && e.sets.length < e.targetSets) ??
              session.exercises.find((e) => e.sets.length < e.targetSets);
            if (next) run(() => api.updateSession(session.id, { currentExerciseId: next.id }));
          }}
        />
      )}

      <div className="row gap">
        <button className="btn ghost danger" onClick={discard} disabled={busy}>
          Discard
        </button>
        <button className="btn primary grow big" onClick={finish} disabled={busy}>
          🏁 Finish workout
        </button>
      </div>

      {session.restEndsAt && (
        <RestTimer
          endsAt={session.restEndsAt}
          lastSetAt={lastSetTime(session)}
          next={nextUp(session)}
          onAdd={(s) => run(() => api.updateSession(session.id, { addRestSeconds: s }))}
          onDone={() => run(() => api.endRest(session.id))}
        />
      )}
    </>
  );
}

function lastSetTime(s: Session) {
  const times = s.exercises.flatMap((e) => e.sets.map((x) => x.completedAt));
  return times.sort().at(-1) ?? s.startedAt;
}
function nextUp(s: Session) {
  const cur = s.exercises.find((e) => e.id === s.currentExerciseId);
  if (cur && cur.sets.length < cur.targetSets) return `${cur.name} · set ${cur.sets.length + 1}/${cur.targetSets}`;
  const next = s.exercises.find((e) => e.sets.length < e.targetSets);
  return next ? `${next.name}${next.machine ? ` · 📍 ${next.machine}` : ''}` : 'All sets done — finish when ready 🎉';
}

// ------------------------------------------------------------------ exercise
function ExerciseCard(props: {
  ex: SessionExercise;
  busy: boolean;
  onLog: (reps: number, weight: number) => void;
  onEditSet: (id: number, patch: { reps?: number; weight?: number }) => void;
  onDeleteSet: (id: number) => void;
  onNext: () => void;
  buddies: Presence[];
}) {
  const { ex } = props;
  const n = ex.sets.length;
  // Prefill: what I just did this set > what I did last time for this set > routine target.
  const suggest = () => {
    const last = ex.sets.at(-1);
    const prev = ex.previous[n] ?? ex.previous.at(-1);
    return {
      reps: last?.reps ?? prev?.reps ?? ex.targetReps,
      weight: last?.weight ?? prev?.weight ?? ex.targetWeight,
    };
  };
  const [reps, setReps] = useState(suggest().reps);
  const [weight, setWeight] = useState(suggest().weight);
  useEffect(() => {
    const s = suggest();
    setReps(s.reps);
    setWeight(s.weight);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);

  const done = n >= ex.targetSets;

  return (
    <section className="card stack">
      <div>
        <h2 className="ex-name">{ex.name}</h2>
        {ex.machine && <span className="chip big-chip">📍 {ex.machine}</span>}
        <div className="muted small">
          Target {ex.targetSets} × {ex.targetReps} @ {fmtKg(ex.targetWeight)} · rest {ex.restSeconds}s
        </div>
        {props.buddies.map((b) => (
          <BuddyHere key={b.userId} b={b} />
        ))}
        {ex.previous.length > 0 && (
          <div className="muted small">Last time: {ex.previous.map((p) => `${p.reps}×${p.weight}`).join(', ')}</div>
        )}
      </div>

      {ex.sets.length > 0 && (
        <table className="sets">
          <thead>
            <tr>
              <th>Set</th>
              <th>Reps</th>
              <th>Kg</th>
              <th>Rest</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {ex.sets.map((s) => (
              <tr key={s.id}>
                <td>{s.setNumber}</td>
                <td>
                  <InlineNum value={s.reps} onSave={(v) => props.onEditSet(s.id, { reps: v })} />
                </td>
                <td>
                  <InlineNum value={s.weight} onSave={(v) => props.onEditSet(s.id, { weight: v })} />
                </td>
                <td className="muted">{s.restSeconds != null ? fmtClock(s.restSeconds) : '—'}</td>
                <td>
                  <button className="btn icon ghost" onClick={() => props.onDeleteSet(s.id)} aria-label="Delete set">
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="steppers">
        <Stepper label="Reps" value={reps} onChange={setReps} step={1} />
        <Stepper label="Kg" value={weight} onChange={setWeight} step={2.5} />
      </div>

      <button
        className={`btn big ${done ? '' : 'primary'}`}
        disabled={props.busy}
        onClick={() => props.onLog(reps, weight)}
      >
        ✓ Done set {n + 1}
        {done ? ' (extra)' : ` of ${ex.targetSets}`}
      </button>
      {done && (
        <button className="btn primary big" onClick={props.onNext}>
          Next exercise →
        </button>
      )}
    </section>
  );
}

function Stepper({
  label,
  value,
  onChange,
  step,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  step: number;
}) {
  return (
    <div className="stepper">
      <span className="muted small">{label}</span>
      <div className="row">
        <button className="btn icon" onClick={() => onChange(Math.max(0, +(value - step).toFixed(2)))}>
          −
        </button>
        <input
          type="number"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(Number(e.target.value) || 0)}
        />
        <button className="btn icon" onClick={() => onChange(+(value + step).toFixed(2))}>
          +
        </button>
      </div>
    </div>
  );
}

function InlineNum({ value, onSave }: { value: number; onSave: (v: number) => void }) {
  return (
    <input
      className="inline-num"
      type="number"
      inputMode="decimal"
      defaultValue={value}
      key={value}
      onBlur={(e) => {
        const v = Number(e.target.value);
        if (!Number.isNaN(v) && v !== value) onSave(v);
      }}
    />
  );
}

// ------------------------------------------------------------------ rest timer
function RestTimer(props: {
  endsAt: string;
  lastSetAt: string;
  next: string;
  onAdd: (s: number) => void;
  onDone: () => void;
}) {
  useTick(250);
  const remaining = (Date.parse(props.endsAt) - serverNow()) / 1000;
  const total = Math.max(1, (Date.parse(props.endsAt) - Date.parse(props.lastSetAt)) / 1000);
  const over = remaining <= 0;
  const buzzed = useRef(false);

  useEffect(() => {
    if (over && !buzzed.current) {
      buzzed.current = true;
      navigator.vibrate?.([300, 150, 300]);
      beep();
    }
  }, [over]);

  const pct = Math.min(1, Math.max(0, 1 - remaining / total));
  return (
    <div className={`rest-overlay ${over ? 'over' : ''}`}>
      <div className="muted">{over ? 'Rest is over — go!' : 'Resting'}</div>
      <div className="rest-clock">{over ? `+${fmtClock(-remaining)}` : fmtClock(remaining)}</div>
      <div className="progress">
        <div style={{ width: `${pct * 100}%` }} />
      </div>
      <div className="muted small">Next: {props.next}</div>
      <div className="row gap">
        <button className="btn big" onClick={() => props.onAdd(-15)}>
          −15s
        </button>
        <button className="btn big" onClick={() => props.onAdd(15)}>
          +15s
        </button>
      </div>
      <button className="btn primary big wide" onClick={props.onDone}>
        {over ? 'Ready ▶' : 'Skip rest ▶'}
      </button>
    </div>
  );
}

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.2, ctx.currentTime);
    o.start();
    o.stop(ctx.currentTime + 0.4);
  } catch {
    /* audio not available */
  }
}

/** "Ana is on this machine" — helps two people alternate sets on the same station. */
function BuddyHere({ b }: { b: Presence }) {
  const resting = b.restEndsAt ? (Date.parse(b.restEndsAt) - serverNow()) / 1000 : null;
  const ex = b.exercise!;
  return (
    <div className="buddy-here small">
      🤝 <strong>{b.displayName}</strong> · {ex.setsDone}/{ex.setsTotal} sets ·{' '}
      {resting !== null && resting > 0 ? (
        <span className="accent">resting {fmtClock(resting)} — your turn</span>
      ) : ex.setsDone >= ex.setsTotal ? (
        'done here'
      ) : (
        <span>on it now</span>
      )}
    </div>
  );
}
