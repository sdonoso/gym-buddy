import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, fmtClock, fmtPlan, type Crew, type Day, type Exercise, type Routine } from '../api';
import { useT } from '../i18n';
import Icon from '../components/Icon';
import { BackButton, ErrorNote, Loading, useConfirm } from '../components/ui';
import { LAST_ROUTINE_KEY } from '../nextDay';

const blankExercise = (): Exercise => ({
  name: '',
  machine: '',
  sets: 3,
  repsMin: 8,
  repsMax: 12,
  unit: 'reps',
  targetWeight: 0,
  restSeconds: 90,
  supersetWithNext: false,
  notes: '',
});

/** Ready to send: blank exercises dropped, a reversed range put the right way round. */
const cleanDay = (d: Day): Day => {
  const exercises = d.exercises.filter((e) => e.name.trim());
  return {
    ...d,
    exercises: exercises.map((e, i) => ({
      ...e,
      repsMin: Math.min(e.repsMin, e.repsMax),
      repsMax: Math.max(e.repsMin, e.repsMax),
      supersetWithNext: e.supersetWithNext && i < exercises.length - 1,
    })),
  };
};

type Draft = Pick<Routine, 'name' | 'description' | 'crewId' | 'days'>;

function move<T>(arr: T[], i: number, dir: -1 | 1): T[] {
  const j = i + dir;
  if (j < 0 || j >= arr.length) return arr;
  const copy = [...arr];
  [copy[i], copy[j]] = [copy[j], copy[i]];
  return copy;
}

export default function RoutineEditor() {
  const { t } = useT();
  const ask = useConfirm();
  const { id } = useParams();
  const isNew = !id;
  const nav = useNavigate();
  // A routine imported from text arrives here as an unsaved draft.
  const imported = (useLocation().state as { draft?: Draft } | null)?.draft;
  const [routine, setRoutine] = useState<Routine | null>(null);
  const [draft, setDraft] = useState<Draft | null>(
    isNew
      ? (imported ?? { name: '', description: '', crewId: null, days: [{ name: t('editor.dayN', 1), exercises: [] }] })
      : null,
  );
  const [crews, setCrews] = useState<Crew[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(isNew);
  const [dayIdx, setDayIdx] = useState(0);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    api.crews().then(setCrews, () => {});
    if (!isNew) {
      api.routine(Number(id)).then(
        (r) => {
          setRoutine(r);
          setDraft({ name: r.name, description: r.description, crewId: r.crewId, days: r.days });
        },
        (e) => setError(e.message),
      );
    }
  }, [id, isNew]);

  // Opened from a Home day card (#day-12): bring that day into view.
  const hash = useLocation().hash;
  useEffect(() => {
    if (hash && routine) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash, routine]);

  if (error && !draft)
    return (
      <div className="page">
        <BackButton to="/routines" />
        <ErrorNote>{error}</ErrorNote>
      </div>
    );
  if (!draft)
    return (
      <div className="page">
        <Loading />
      </div>
    );

  const readOnly = !isNew && (!routine?.isOwner || !editing);

  async function save() {
    setError('');
    setSaving(true);
    try {
      const body = {
        ...draft!,
        days: draft!.days.map(cleanDay),
      };
      const saved = isNew ? await api.createRoutine(body) : await api.saveRoutine(Number(id), body);
      setRoutine(saved);
      setDraft({ name: saved.name, description: saved.description, crewId: saved.crewId, days: saved.days });
      setEditing(false);
      setOpen(null);
      if (isNew) nav(`/routines/${saved.id}`, { replace: true });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function startDay(dayId: number) {
    try {
      localStorage.setItem(LAST_ROUTINE_KEY, String(routine!.id));
      await api.startSession(routine!.id, dayId);
      nav('/workout');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function copy() {
    try {
      const c = await api.copyRoutine(routine!.id);
      nav(`/routines/${c.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function remove() {
    if (!(await ask({ message: t('editor.confirmDelete', routine!.name), action: t('dialog.delete') }))) return;
    await api.deleteRoutine(routine!.id);
    nav('/routines');
  }

  // ---------- Read-only view (also for routines shared with me) ----------
  if (readOnly && routine) {
    return (
      <div className="page">
        <div className="top-bar">
          <BackButton to="/routines" />
          {routine.isOwner ? (
            <button className="btn small" onClick={() => setEditing(true)}>
              <Icon name="pencil" size={16} />
              {t('common.edit')}
            </button>
          ) : (
            <button className="btn small" onClick={copy}>
              <Icon name="copy" size={16} />
              {t('routines.copyToMine')}
            </button>
          )}
        </div>
        <div>
          <h1 className="title">
            <span className="bold">{routine.name}</span>
          </h1>
          {routine.description && (
            <p className="muted" style={{ marginTop: 6 }}>
              {routine.description}
            </p>
          )}
          <div className="small muted meta" style={{ marginTop: 6 }}>
            <Icon name={routine.isOwner && !routine.crewName ? 'lock' : 'users'} size={14} />
            {routine.isOwner
              ? routine.crewName
                ? t('routines.sharedWith', routine.crewName)
                : t('routines.private')
              : t('routines.sharedBy', routine.ownerName)}
          </div>
        </div>
        <ErrorNote>{error}</ErrorNote>
        {routine.days.map((d) => (
          <section key={d.id} id={`day-${d.id}`} className="card stack" style={{ scrollMarginTop: 16 }}>
            <div className="row between">
              <h2 className="slab" style={{ margin: 0, fontSize: 19, fontWeight: 500 }}>
                {d.name}
              </h2>
              {d.exercises.length > 0 && (
                <button className="btn small primary-sm" onClick={() => startDay(d.id!)}>
                  <Icon name="play" size={14} />
                  {t('home.start')}
                </button>
              )}
            </div>
            {d.exercises.length === 0 ? (
              <p className="small muted">{t('home.noExercises')}</p>
            ) : (
              <div className="list">
                {d.exercises.map((e, i) => (
                  <div key={e.id} className="list-row" style={{ borderColor: 'var(--chip-line)' }}>
                    <div className="grow">
                      <div className="strong">{e.name}</div>
                      <div className="small muted">{exerciseLine(e, t, d.exercises[i + 1])}</div>
                      {e.notes && <div className="small faint">{e.notes}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
    );
  }

  // ---------- Edit mode ----------
  const day = draft.days[Math.min(dayIdx, draft.days.length - 1)];
  const di = draft.days.indexOf(day);
  const setDay = (d: Day) => setDraft({ ...draft, days: draft.days.map((x, k) => (k === di ? d : x)) });

  function addDay() {
    const days = [...draft!.days, { name: t('editor.dayN', draft!.days.length + 1), exercises: [] }];
    setDraft({ ...draft!, days });
    setDayIdx(days.length - 1);
    setOpen(null);
  }
  async function deleteDay() {
    if (draft!.days.length === 1) return;
    if (!(await ask({ message: t('editor.confirmDeleteDay', day.name), action: t('dialog.delete') }))) return;
    setDraft({ ...draft!, days: draft!.days.filter((_, k) => k !== di) });
    setDayIdx(Math.max(0, di - 1));
    setOpen(null);
  }
  function addExercise() {
    setDay({ ...day, exercises: [...day.exercises, blankExercise()] });
    setOpen(day.exercises.length);
  }

  return (
    <div className="page">
      <div className="top-bar">
        {isNew ? (
          <BackButton to="/routines" label={t('common.cancel')} />
        ) : (
          <button
            className="icon-btn edge"
            aria-label={t('common.cancel')}
            onClick={() => {
              setDraft({
                name: routine!.name,
                description: routine!.description,
                crewId: routine!.crewId,
                days: routine!.days,
              });
              setEditing(false);
              setOpen(null);
            }}
          >
            <Icon name="x" size={22} />
          </button>
        )}
        <span className="title-sm">{isNew ? t('editor.newTitle') : t('editor.editTitle')}</span>
        <button className="btn small primary-sm" onClick={save} disabled={saving || !draft.name.trim()}>
          {saving ? t('common.saving') : t('common.save')}
        </button>
      </div>
      <ErrorNote>{error}</ErrorNote>
      {isNew && imported && <div className="alert">{t('import.check')}</div>}

      <label className="field">
        <span className="sr-only">{t('editor.name')}</span>
        <input
          className="slab"
          style={{
            fontSize: 24,
            fontWeight: 700,
            border: 0,
            borderBottom: '1.5px solid var(--ink)',
            borderRadius: 0,
            padding: 0,
          }}
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          placeholder={t('editor.namePlaceholder')}
          maxLength={80}
        />
      </label>
      <label className="field">
        {t('editor.description')}
        <input
          className="soft"
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          placeholder={t('editor.optional')}
        />
      </label>

      <div className="field" role="radiogroup" aria-label={t('editor.whoSees')}>
        {t('editor.whoSees')}
        <div className="chips">
          <button
            role="radio"
            aria-checked={draft.crewId === null}
            className={`chip ${draft.crewId === null ? 'on' : ''}`}
            onClick={() => setDraft({ ...draft, crewId: null })}
          >
            <Icon name="lock" size={14} />
            {t('editor.onlyMe')}
          </button>
          {crews.map((c) => (
            <button
              key={c.id}
              role="radio"
              aria-checked={draft.crewId === c.id}
              className={`chip ${draft.crewId === c.id ? 'on' : ''}`}
              onClick={() => setDraft({ ...draft, crewId: c.id })}
            >
              <Icon name="users" size={14} />
              {c.name}
            </button>
          ))}
        </div>
      </div>

      <div className="chips" role="tablist" aria-label={t('editor.days')}>
        {draft.days.map((d, k) => (
          <button
            key={d.id ?? `new-${k}`}
            role="tab"
            aria-selected={k === di}
            className={`chip ${k === di ? 'on' : ''}`}
            onClick={() => {
              setDayIdx(k);
              setOpen(null);
            }}
          >
            {d.name || t('editor.dayN', k + 1)}
          </button>
        ))}
        <button className="chip" onClick={addDay} aria-label={t('editor.addDay')}>
          <Icon name="plus" size={16} />
        </button>
      </div>

      <div className="row" style={{ gap: 4 }}>
        <label className="grow field">
          <span className="sr-only">{t('editor.dayName')}</span>
          <input className="soft" value={day.name} onChange={(e) => setDay({ ...day, name: e.target.value })} />
        </label>
        <button
          className="icon-btn"
          aria-label={t('editor.moveDayLeft')}
          disabled={di === 0}
          onClick={() => {
            setDraft({ ...draft, days: move(draft.days, di, -1) });
            setDayIdx(di - 1);
          }}
        >
          <Icon name="chevron-left" size={20} />
        </button>
        <button
          className="icon-btn"
          aria-label={t('editor.moveDayRight')}
          disabled={di === draft.days.length - 1}
          onClick={() => {
            setDraft({ ...draft, days: move(draft.days, di, 1) });
            setDayIdx(di + 1);
          }}
        >
          <Icon name="chevron-right" size={20} />
        </button>
        <button
          className="icon-btn"
          aria-label={t('editor.deleteDay')}
          disabled={draft.days.length === 1}
          onClick={deleteDay}
        >
          <Icon name="trash" size={20} />
        </button>
      </div>

      {day.exercises.map((ex, ei) => {
        const setEx = (patch: Partial<Exercise>) =>
          setDay({ ...day, exercises: day.exercises.map((x, k) => (k === ei ? { ...x, ...patch } : x)) });
        if (open !== ei) {
          return (
            <button
              key={ex.id ?? `new-${ei}`}
              className="ex-card collapsed"
              style={{ background: 'none', textAlign: 'left' }}
              onClick={() => setOpen(ei)}
              aria-label={`${t('common.edit')} ${ex.name || t('editor.untitled')}`}
            >
              <div className="row between">
                <div className="grow">
                  <div className="strong">{ex.name || t('editor.untitled')}</div>
                  <div className="small muted">{exerciseLine(ex, t, day.exercises[ei + 1])}</div>
                </div>
                <Icon name="pencil" size={18} />
              </div>
            </button>
          );
        }
        return (
          <div key={ex.id ?? `new-${ei}`} className="ex-card">
            <label className="field">
              {t('editor.exercise')}
              <input
                value={ex.name}
                onChange={(e) => setEx({ name: e.target.value })}
                placeholder={t('editor.exercisePlaceholder')}
                autoFocus={!ex.name}
              />
            </label>
            <label className="field">
              {t('editor.machine')}
              <input
                value={ex.machine}
                onChange={(e) => setEx({ machine: e.target.value })}
                placeholder={t('editor.machinePlaceholder')}
              />
            </label>
            <div className="row between">
              <span className="small muted">{t('editor.counts')}</span>
              <div className="segmented compact" role="radiogroup" aria-label={t('editor.counts')}>
                {(['reps', 'seconds'] as const).map((u) => (
                  <button
                    key={u}
                    type="button"
                    role="radio"
                    aria-checked={ex.unit === u}
                    onClick={() => setEx({ unit: u })}
                  >
                    {u === 'reps' ? t('editor.countReps') : t('editor.countSeconds')}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid4">
              <MiniField label={t('editor.sets')} value={ex.sets} onChange={(v) => setEx({ sets: v })} min={1} />
              <MiniField
                label={t('editor.min')}
                value={ex.repsMin}
                onChange={(v) => setEx({ repsMin: v, repsMax: Math.max(v, ex.repsMax) })}
                min={1}
                step={ex.unit === 'seconds' ? 5 : 1}
              />
              <MiniField
                label={t('editor.max')}
                value={ex.repsMax}
                onChange={(v) => setEx({ repsMax: v })}
                min={1}
                step={ex.unit === 'seconds' ? 5 : 1}
              />
              <MiniField
                label={t('workout.kg')}
                value={ex.targetWeight}
                onChange={(v) => setEx({ targetWeight: v })}
                step={0.5}
              />
            </div>
            {ei < day.exercises.length - 1 && (
              <div className="row between" style={{ gap: 12 }}>
                <div className="grow">
                  <div className="strong small">{t('editor.superset')}</div>
                  {ex.supersetWithNext && (
                    <div className="tiny muted">
                      {t('editor.supersetHint', day.exercises[ei + 1].name || t('editor.untitled'))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="switch"
                  role="switch"
                  aria-checked={ex.supersetWithNext}
                  aria-label={t('editor.superset')}
                  onClick={() => setEx({ supersetWithNext: !ex.supersetWithNext })}
                />
              </div>
            )}
            {!(ex.supersetWithNext && ei < day.exercises.length - 1) && (
              <div className="grid4">
                <MiniField
                  label={t('editor.restSeconds')}
                  value={ex.restSeconds}
                  onChange={(v) => setEx({ restSeconds: v })}
                  step={15}
                />
              </div>
            )}
            <label className="field">
              {t('editor.notes')}
              <input
                className="soft"
                value={ex.notes}
                onChange={(e) => setEx({ notes: e.target.value })}
                placeholder={t('editor.optional')}
              />
            </label>
            <div className="row between">
              <div className="row" style={{ gap: 0 }}>
                <button
                  className="icon-btn"
                  aria-label={t('editor.moveUp')}
                  disabled={ei === 0}
                  onClick={() => {
                    setDay({ ...day, exercises: move(day.exercises, ei, -1) });
                    setOpen(ei - 1);
                  }}
                >
                  <Icon name="arrow-up" size={20} />
                </button>
                <button
                  className="icon-btn"
                  aria-label={t('editor.moveDown')}
                  disabled={ei === day.exercises.length - 1}
                  onClick={() => {
                    setDay({ ...day, exercises: move(day.exercises, ei, 1) });
                    setOpen(ei + 1);
                  }}
                >
                  <Icon name="arrow-down" size={20} />
                </button>
                <button
                  className="icon-btn"
                  aria-label={t('editor.removeExercise')}
                  onClick={() => {
                    setDay({ ...day, exercises: day.exercises.filter((_, k) => k !== ei) });
                    setOpen(null);
                  }}
                >
                  <Icon name="trash" size={20} />
                </button>
              </div>
              <button className="btn small" onClick={() => setOpen(null)}>
                <Icon name="check" size={16} />
                {t('common.done')}
              </button>
            </div>
          </div>
        );
      })}

      <button className="btn block" onClick={addExercise}>
        <Icon name="plus" size={20} />
        {t('editor.addExercise')}
      </button>

      {!isNew && routine?.isOwner && (
        <button className="btn danger" onClick={remove} style={{ alignSelf: 'center' }}>
          {t('editor.deleteRoutine')}
        </button>
      )}
    </div>
  );
}

function exerciseLine(e: Exercise, t: ReturnType<typeof useT>['t'], next?: Exercise) {
  return [
    e.machine,
    fmtPlan(e, e.sets),
    e.supersetWithNext && next
      ? t('editor.thenNext', next.name || t('editor.untitled'))
      : t('workout.restShort', fmtClock(e.restSeconds)),
  ]
    .filter(Boolean)
    .join(' · ');
}

function MiniField(props: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  step?: number;
}) {
  return (
    <label className="mini-field">
      <input
        type="number"
        inputMode="decimal"
        aria-label={props.label}
        value={Number.isNaN(props.value) ? '' : props.value}
        min={props.min ?? 0}
        step={props.step ?? 1}
        onChange={(e) => props.onChange(e.target.value === '' ? 0 : Number(e.target.value))}
      />
      <span>{props.label}</span>
    </label>
  );
}
