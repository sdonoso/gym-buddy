import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, fmtKg, type Crew, type Day, type Exercise, type Routine } from '../api';

const blankExercise = (): Exercise => ({
  name: '',
  machine: '',
  sets: 3,
  targetReps: 10,
  targetWeight: 0,
  restSeconds: 90,
  notes: '',
});

type Draft = Pick<Routine, 'name' | 'description' | 'crewId' | 'days'>;

function move<T>(arr: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= arr.length) return arr;
  const copy = [...arr];
  [copy[i], copy[j]] = [copy[j], copy[i]];
  return copy;
}

export default function RoutineEditor() {
  const { id } = useParams();
  const isNew = !id;
  const nav = useNavigate();
  const [routine, setRoutine] = useState<Routine | null>(null);
  const [draft, setDraft] = useState<Draft | null>(
    isNew ? { name: '', description: '', crewId: null, days: [{ name: 'Day 1', exercises: [] }] } : null,
  );
  const [crews, setCrews] = useState<Crew[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(isNew);

  useEffect(() => {
    api.crews().then(setCrews);
    if (!isNew) {
      api
        .routine(Number(id))
        .then((r) => {
          setRoutine(r);
          setDraft({ name: r.name, description: r.description, crewId: r.crewId, days: r.days });
        })
        .catch((e) => setError(e.message));
    }
  }, [id, isNew]);

  if (error && !draft) return <p className="error">{error}</p>;
  if (!draft) return <p className="muted">Loading…</p>;

  const readOnly = !isNew && (!routine?.isOwner || !editing);
  const setDay = (i: number, d: Day) => setDraft({ ...draft, days: draft.days.map((x, k) => (k === i ? d : x)) });

  async function save() {
    setError('');
    setSaving(true);
    try {
      const body = {
        ...draft!,
        days: draft!.days.map((d) => ({ ...d, exercises: d.exercises.filter((e) => e.name.trim()) })),
      };
      const saved = isNew ? await api.createRoutine(body) : await api.saveRoutine(Number(id), body);
      setRoutine(saved);
      setDraft({ name: saved.name, description: saved.description, crewId: saved.crewId, days: saved.days });
      setEditing(false);
      if (isNew) nav(`/routines/${saved.id}`, { replace: true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function startDay(dayId: number) {
    try {
      await api.startSession(routine!.id, dayId);
      nav('/');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function copy() {
    const c = await api.copyRoutine(routine!.id);
    nav(`/routines/${c.id}`);
  }

  async function remove() {
    if (!confirm(`Delete “${routine!.name}”? Your workout history is kept.`)) return;
    await api.deleteRoutine(routine!.id);
    nav('/routines');
  }

  // ---------- Read-only view (also used for routines shared with me) ----------
  if (readOnly && routine) {
    return (
      <>
        <header className="row between">
          <button className="btn ghost" onClick={() => nav('/routines')}>
            ‹ Back
          </button>
          {routine.isOwner ? (
            <button className="btn" onClick={() => setEditing(true)}>
              ✏️ Edit
            </button>
          ) : (
            <button className="btn" onClick={copy}>
              📄 Copy to mine
            </button>
          )}
        </header>
        <h1>{routine.name}</h1>
        {routine.description && <p className="muted">{routine.description}</p>}
        <p className="muted small">
          {routine.isOwner
            ? routine.crewName
              ? `👥 Shared with ${routine.crewName}`
              : '🔒 Private'
            : `Shared by ${routine.ownerName}`}
        </p>
        {error && <p className="error">{error}</p>}
        {routine.days.map((d) => (
          <section key={d.id} className="card">
            <div className="row between">
              <h3>{d.name}</h3>
              {d.exercises.length > 0 && (
                <button className="btn primary" onClick={() => startDay(d.id!)}>
                  ▶ Start
                </button>
              )}
            </div>
            {d.exercises.length === 0 && <p className="muted small">No exercises</p>}
            <ol className="ex-list">
              {d.exercises.map((e) => (
                <li key={e.id}>
                  <strong>{e.name}</strong>
                  {e.machine && <span className="chip">📍 {e.machine}</span>}
                  <div className="muted small">
                    {e.sets} × {e.targetReps} @ {fmtKg(e.targetWeight)} · rest {e.restSeconds}s
                    {e.notes && ` · ${e.notes}`}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </>
    );
  }

  // ---------- Edit mode ----------
  return (
    <>
      <header className="row between">
        <button className="btn ghost" onClick={() => (isNew ? nav('/routines') : setEditing(false))}>
          Cancel
        </button>
        <button className="btn primary" onClick={save} disabled={saving || !draft.name.trim()}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </header>
      {error && <p className="error">{error}</p>}
      <div className="card stack">
        <label>
          Routine name
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder="e.g. Push / Pull / Legs"
          />
        </label>
        <label>
          Description
          <input
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            placeholder="optional"
          />
        </label>
        <label>
          Share with crew
          <select
            value={draft.crewId ?? ''}
            onChange={(e) => setDraft({ ...draft, crewId: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">🔒 Private (only me)</option>
            {crews.map((c) => (
              <option key={c.id} value={c.id}>
                👥 {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {draft.days.map((day, di) => (
        <section key={day.id ?? `new-${di}`} className="card stack">
          <div className="row gap">
            <input
              className="grow day-name"
              value={day.name}
              onChange={(e) => setDay(di, { ...day, name: e.target.value })}
            />
            <button
              className="btn icon"
              onClick={() => setDraft({ ...draft, days: move(draft.days, di, -1) })}
              aria-label="Move day up"
            >
              ↑
            </button>
            <button
              className="btn icon"
              onClick={() => setDraft({ ...draft, days: move(draft.days, di, 1) })}
              aria-label="Move day down"
            >
              ↓
            </button>
            <button
              className="btn icon danger"
              aria-label="Delete day"
              onClick={() =>
                confirm(`Delete ${day.name}?`) && setDraft({ ...draft, days: draft.days.filter((_, k) => k !== di) })
              }
            >
              ✕
            </button>
          </div>

          {day.exercises.map((ex, ei) => {
            const setEx = (patch: Partial<Exercise>) =>
              setDay(di, { ...day, exercises: day.exercises.map((x, k) => (k === ei ? { ...x, ...patch } : x)) });
            return (
              <div key={ex.id ?? `new-${ei}`} className="ex-edit">
                <div className="row gap">
                  <input
                    className="grow"
                    placeholder="Exercise (e.g. Squat)"
                    value={ex.name}
                    onChange={(e) => setEx({ name: e.target.value })}
                  />
                  <button
                    className="btn icon"
                    onClick={() => setDay(di, { ...day, exercises: move(day.exercises, ei, -1) })}
                    aria-label="Move up"
                  >
                    ↑
                  </button>
                  <button
                    className="btn icon"
                    onClick={() => setDay(di, { ...day, exercises: move(day.exercises, ei, 1) })}
                    aria-label="Move down"
                  >
                    ↓
                  </button>
                  <button
                    className="btn icon danger"
                    onClick={() => setDay(di, { ...day, exercises: day.exercises.filter((_, k) => k !== ei) })}
                    aria-label="Remove"
                  >
                    ✕
                  </button>
                </div>
                <input
                  placeholder="📍 Machine / station (e.g. Leg press #2)"
                  value={ex.machine}
                  onChange={(e) => setEx({ machine: e.target.value })}
                />
                <div className="grid4">
                  <NumField label="Sets" value={ex.sets} onChange={(v) => setEx({ sets: v })} min={1} />
                  <NumField label="Reps" value={ex.targetReps} onChange={(v) => setEx({ targetReps: v })} min={1} />
                  <NumField
                    label="Kg"
                    value={ex.targetWeight}
                    onChange={(v) => setEx({ targetWeight: v })}
                    step={0.5}
                  />
                  <NumField
                    label="Rest s"
                    value={ex.restSeconds}
                    onChange={(v) => setEx({ restSeconds: v })}
                    step={15}
                  />
                </div>
                <input
                  placeholder="Notes (optional)"
                  value={ex.notes}
                  onChange={(e) => setEx({ notes: e.target.value })}
                />
              </div>
            );
          })}
          <button
            className="btn"
            onClick={() => setDay(di, { ...day, exercises: [...day.exercises, blankExercise()] })}
          >
            + Add exercise
          </button>
        </section>
      ))}

      <button
        className="btn big"
        onClick={() =>
          setDraft({ ...draft, days: [...draft.days, { name: `Day ${draft.days.length + 1}`, exercises: [] }] })
        }
      >
        + Add day
      </button>
      {!isNew && routine?.isOwner && (
        <button className="btn ghost danger" onClick={remove}>
          Delete routine
        </button>
      )}
    </>
  );
}

function NumField(props: { label: string; value: number; onChange: (v: number) => void; min?: number; step?: number }) {
  return (
    <label className="small">
      {props.label}
      <input
        type="number"
        inputMode="decimal"
        value={Number.isNaN(props.value) ? '' : props.value}
        min={props.min ?? 0}
        step={props.step ?? 1}
        onChange={(e) => props.onChange(e.target.value === '' ? 0 : Number(e.target.value))}
      />
    </label>
  );
}
