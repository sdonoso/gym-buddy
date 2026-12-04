import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  api,
  fmtClock,
  fmtPlan,
  fmtSet,
  serverNow,
  supersetOf,
  type Presence,
  type Session,
  type SessionExercise,
} from '../api';
import { useAuth, useLive, useTick } from '../state';
import { useT } from '../i18n';
import Icon from '../components/Icon';
import { Avatar, BackButton, ErrorNote, Loading, Sheet, useConfirm } from '../components/ui';
import { PartnerRow } from '../components/PartnerCard';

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

  if (error)
    return (
      <div className="page no-tabbar">
        <BackButton to="/" />
        <ErrorNote>{error}</ErrorNote>
      </div>
    );
  if (session === undefined)
    return (
      <div className="page no-tabbar">
        <Loading />
      </div>
    );
  if (!session) return <Navigate to="/" replace />;
  return <ActiveWorkout session={session} setSession={setSession} />;
}

function ActiveWorkout({ session, setSession }: { session: Session; setSession: (s: Session | null) => void }) {
  const { t } = useT();
  const ask = useConfirm();
  const nav = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const [showCrew, setShowCrew] = useState(false);
  const closeCrew = useCallback(() => setShowCrew(false), []);
  const { user } = useAuth();
  useTick(1000);

  const { presence } = useLive();
  const current = session.exercises.find((e) => e.id === session.currentExerciseId) ?? session.exercises[0];
  // Crew-mates in this linked workout, with their live status.
  const buddies = session.with.map((b) => presence[b.userId]).filter((p): p is Presence => !!p);
  // Everyone in my crews training right now (shown only when I open it).
  const crewNow = Object.values(presence).filter((p) => p.userId !== user?.id);
  const buddiesOn = (name: string) => buddies.filter((b) => b.exercise?.name.toLowerCase() === name.toLowerCase());
  const elapsed = (serverNow() - Date.parse(session.startedAt)) / 1000;
  const group = current ? supersetOf(session.exercises, current) : [];
  const nextInGroup = current?.supersetWithNext ? group[group.indexOf(current) + 1] : undefined;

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
    if (
      !(await ask({
        message: done ? t('workout.confirmFinish') : t('workout.confirmFinishEmpty'),
        action: t('dialog.finish'),
      }))
    )
      return;
    await run(async () => {
      const s = await api.finishSession(session.id);
      nav(`/workout/${s.id}/done`, { replace: true });
    });
  }

  async function discard() {
    if (!(await ask({ message: t('workout.confirmDiscard'), action: t('dialog.discard') }))) return;
    await run(async () => {
      await api.discardSession(session.id);
      setSession(null);
    });
  }

  return (
    <>
      <header className="hero">
        <div className="top-bar">
          <BackButton to="/" label={t('nav.home')} />
          <span className="small muted ellipsis" style={{ padding: '0 8px' }}>
            {session.dayName}
          </span>
          <span className="row" style={{ gap: 8 }}>
            {crewNow.length > 0 && (
              <button
                className="crew-pill"
                onClick={() => setShowCrew(true)}
                aria-label={t('workout.crewNow', crewNow.length)}
              >
                <Icon name="users" size={16} />
                <span className="num">{crewNow.length}</span>
              </button>
            )}
            <span className="pill-clock num" aria-label={t('workout.elapsed')}>
              {fmtClock(elapsed)}
            </span>
          </span>
        </div>
        {buddies.map((b) => (
          <BuddyLine key={b.userId} b={b} />
        ))}
        {current && (
          <ExerciseNav
            exercises={session.exercises}
            current={current}
            disabled={busy}
            onGo={(id) => run(() => api.updateSession(session.id, { currentExerciseId: id }))}
          />
        )}
        {current && (
          <div className="stack tight">
            <h1 className="slab" style={{ margin: 0, fontSize: 34, fontWeight: 500, lineHeight: 1.05 }}>
              {current.name}
            </h1>
            {(current.machine || group.length > 1) && (
              <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                {current.machine && (
                  <span className="tag">
                    <Icon name="pin" size={15} />
                    {current.machine}
                  </span>
                )}
                {group.length > 1 && (
                  <span className="tag">
                    {t('workout.superset')} {group.indexOf(current) + 1}/{group.length}
                  </span>
                )}
              </div>
            )}
            <div className="small muted">
              {nextInGroup
                ? t('workout.targetSuperset', fmtPlan(current, current.targetSets), nextInGroup.name)
                : t('workout.target', fmtPlan(current, current.targetSets), fmtClock(current.restSeconds))}
            </div>
            {current.notes && <div className="small muted">{current.notes}</div>}
            {current.sets.length === 0 && (
              <button
                className="link-btn row"
                style={{ alignSelf: 'flex-start', gap: 6, color: 'var(--on-dark-muted)', padding: '8px 0' }}
                onClick={() => setSwapping(true)}
                disabled={busy}
              >
                <Icon name="swap" size={16} />
                {t('workout.swap')}
              </button>
            )}
          </div>
        )}
      </header>

      <div className="page no-tabbar" style={{ paddingTop: 18 }}>
        {current && buddiesOn(current.name).map((b) => <BuddyHere key={b.userId} b={b} />)}
        <ErrorNote>{error}</ErrorNote>
        {current && (
          <ExerciseSets
            key={`${current.id}-${current.name}`}
            ex={current}
            busy={busy}
            onLog={(reps, weight) => run(() => api.logSet(session.id, current.id, reps, weight))}
            onEditSet={(id, patch) => run(() => api.updateSet(id, patch))}
            onDeleteSet={async (id) =>
              (await ask({ message: t('workout.confirmDeleteSet'), action: t('dialog.delete') })) &&
              run(() => api.deleteSet(id))
            }
            onNext={() => {
              const next =
                session.exercises.find((e) => e.position > current.position && e.sets.length < e.targetSets) ??
                session.exercises.find((e) => e.sets.length < e.targetSets);
              if (next) run(() => api.updateSession(session.id, { currentExerciseId: next.id }));
            }}
            hasNext={session.exercises.some((e) => e.id !== current.id && e.sets.length < e.targetSets)}
          />
        )}

        <div className="row" style={{ marginTop: 8 }}>
          <button className="btn text" onClick={discard} disabled={busy}>
            {t('workout.discard')}
          </button>
          <button className="btn grow" onClick={finish} disabled={busy}>
            <Icon name="check" size={18} />
            {t('workout.finish')}
          </button>
        </div>
      </div>

      {showCrew && (
        <Sheet title={t('workout.crewTitle')} onClose={closeCrew}>
          {crewNow.length === 0 ? (
            <p className="small muted" style={{ margin: 0 }}>
              {t('home.nobodyTraining')}
            </p>
          ) : (
            crewNow.map((p) => {
              const together = session.with.some((b) => b.userId === p.userId);
              return (
                <div key={p.userId} className="stack tight">
                  <PartnerRow p={p} />
                  {together ? (
                    <span className="small muted" style={{ paddingLeft: 4 }}>
                      {t('join.together')}
                    </span>
                  ) : (
                    <button
                      className="btn small"
                      style={{ alignSelf: 'flex-start' }}
                      disabled={busy}
                      onClick={() => {
                        setShowCrew(false);
                        run(() => api.linkSession(session.id, p.sessionId));
                      }}
                    >
                      <Icon name="users-plus" size={16} />
                      {t('join.link', p.displayName)}
                    </button>
                  )}
                </div>
              );
            })
          )}
          {session.with.length > 0 && (
            <button
              className="btn text"
              style={{ alignSelf: 'flex-start' }}
              disabled={busy}
              onClick={() => {
                setShowCrew(false);
                run(() => api.unlinkSession(session.id));
              }}
            >
              {t('join.leave')}
            </button>
          )}
        </Sheet>
      )}

      {swapping && current && (
        <SwapSheet
          ex={current}
          onCancel={() => setSwapping(false)}
          onSave={(name, machine) => {
            setSwapping(false);
            run(() => api.swapExercise(session.id, current.id, name, machine));
          }}
        />
      )}

      {session.restEndsAt && (
        <RestScreen
          session={session}
          buddies={buddies}
          onAdd={(s) => run(() => api.updateSession(session.id, { addRestSeconds: s }))}
          onDone={() => run(() => api.endRest(session.id))}
        />
      )}
    </>
  );
}

/**
 * Where am I in the workout: one bar segment per exercise (filled as sets get done),
 * arrows to move freely (sets can be left undone), and the full list on tap.
 */
function ExerciseNav({
  exercises,
  current,
  disabled,
  onGo,
}: {
  exercises: SessionExercise[];
  current: SessionExercise;
  disabled: boolean;
  onGo: (id: number) => void;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const i = exercises.indexOf(current);
  const prev = exercises[i - 1];
  const next = exercises[i + 1];
  return (
    <>
      <div className="ex-bar" aria-hidden="true">
        {exercises.map((e) => (
          <span key={e.id} className={e.id === current.id ? 'on' : ''}>
            <i style={{ width: `${Math.min(100, (e.sets.length / Math.max(1, e.targetSets)) * 100)}%` }} />
          </span>
        ))}
      </div>
      <div className="ex-nav">
        <button
          className="icon-btn"
          aria-label={t('workout.prevExercise')}
          disabled={!prev || disabled}
          onClick={() => prev && onGo(prev.id)}
        >
          <Icon name="chevron-left" size={22} />
        </button>
        <button className="ex-nav-label" onClick={() => setOpen(true)} aria-haspopup="dialog">
          {t('workout.exerciseOf', i + 1, exercises.length)}
          <Icon name="list" size={16} />
        </button>
        <button
          className="icon-btn"
          aria-label={t('workout.nextExercise')}
          disabled={!next || disabled}
          onClick={() => next && onGo(next.id)}
        >
          <Icon name="chevron-right" size={22} />
        </button>
      </div>
      {open && (
        <Sheet title={t('workout.exercises')} onClose={close}>
          <ol className="ex-list">
            {exercises.map((e, k) => {
              const done = e.sets.length >= e.targetSets;
              return (
                <li key={e.id}>
                  <button
                    className={e.id === current.id ? 'on' : ''}
                    aria-current={e.id === current.id ? 'step' : undefined}
                    onClick={() => {
                      setOpen(false);
                      if (e.id !== current.id) onGo(e.id);
                    }}
                  >
                    <span className="ex-num">{done ? <Icon name="check" size={16} stroke={2.4} /> : k + 1}</span>
                    <span className="grow ellipsis">{e.name}</span>
                    <span className="small muted num">
                      {e.sets.length}/{e.targetSets}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </Sheet>
      )}
    </>
  );
}

/** Swap the exercise for today only: another name (and station), same sets, reps and rest. */
function SwapSheet({
  ex,
  onCancel,
  onSave,
}: {
  ex: SessionExercise;
  onCancel: () => void;
  onSave: (name: string, machine: string) => void;
}) {
  const { t } = useT();
  const [name, setName] = useState('');
  const [machine, setMachine] = useState('');
  const [known, setKnown] = useState<string[]>([]);
  useEffect(() => {
    api.exercises().then(
      (l) => setKnown(l.map((e) => e.name).filter((n) => n !== ex.name)),
      () => {},
    );
  }, [ex.name]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onCancel]);
  return (
    <div className="sheet-backdrop" onClick={onCancel}>
      <form
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="swap-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSave(name.trim(), machine.trim());
        }}
      >
        <p id="swap-title" className="sheet-msg" style={{ marginBottom: 0 }}>
          {t('workout.swapTitle', ex.name)}
        </p>
        <p className="small muted" style={{ margin: '0 0 4px' }}>
          {t('workout.swapHint')}
        </p>
        <label className="field">
          {t('workout.swapName')}
          <input
            className="soft"
            value={name}
            onChange={(e) => setName(e.target.value)}
            list="swap-known"
            maxLength={80}
            autoFocus
            required
          />
          <datalist id="swap-known">
            {known.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
        <label className="field">
          {t('workout.swapMachine')}
          <input className="soft" value={machine} onChange={(e) => setMachine(e.target.value)} maxLength={60} />
        </label>
        <button className="btn primary block" disabled={!name.trim()} style={{ marginTop: 4 }}>
          {t('workout.swapSave')}
        </button>
        <button type="button" className="btn block" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </form>
    </div>
  );
}

function ExerciseSets(props: {
  ex: SessionExercise;
  busy: boolean;
  hasNext: boolean;
  onLog: (reps: number, weight: number) => void;
  onEditSet: (id: number, patch: { reps?: number; weight?: number }) => void;
  onDeleteSet: (id: number) => void;
  onNext: () => void;
}) {
  const { t } = useT();
  const { ex } = props;
  const n = ex.sets.length;
  // Prefill: what I just did this set > what I did last time for this set > routine target.
  const suggest = () => {
    const last = ex.sets.at(-1);
    const prev = ex.previous[n] ?? ex.previous.at(-1);
    return {
      reps: last?.reps ?? prev?.reps ?? ex.repsMax,
      weight: last?.weight ?? prev?.weight ?? ex.targetWeight,
    };
  };
  const [reps, setReps] = useState(suggest().reps);
  const [weight, setWeight] = useState(suggest().weight);
  const [editing, setEditing] = useState<number | null>(null);
  useEffect(() => {
    const s = suggest();
    setReps(s.reps);
    setWeight(s.weight);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);

  const complete = n >= ex.targetSets;
  const prevThis = ex.previous[n];
  const timed = ex.unit === 'seconds';
  const countLabel = timed ? t('workout.seconds') : t('workout.reps');
  // A hold with no weight (plank) needs no kg stepper; reps exercises keep it to add weight later.
  const showWeight = !timed || weight > 0 || ex.targetWeight > 0;
  const planned = Array.from({ length: Math.max(0, ex.targetSets - n - 1) }, (_, i) => n + 2 + i);
  const plannedLabel = (setNo: number) => {
    const p = ex.previous[setNo - 1];
    return fmtSet(p?.reps ?? ex.repsMax, p?.weight ?? ex.targetWeight, ex.unit);
  };

  return (
    <>
      <div className="set-list">
        {ex.sets.map((s) =>
          editing === s.id ? (
            <div key={s.id} className="set-row" style={{ gridTemplateColumns: '56px auto auto 1fr 44px' }}>
              <span className="faint">{t('workout.set', s.setNumber)}</span>
              <InlineNum label={countLabel} value={s.reps} onSave={(v) => props.onEditSet(s.id, { reps: v })} />
              <InlineNum
                label={t('workout.kg')}
                value={s.weight}
                onSave={(v) => props.onEditSet(s.id, { weight: v })}
              />
              <button className="icon-btn" aria-label={t('workout.deleteSet')} onClick={() => props.onDeleteSet(s.id)}>
                <Icon name="trash" size={20} />
              </button>
              <button className="icon-btn" aria-label={t('common.done')} onClick={() => setEditing(null)}>
                <Icon name="check" size={20} />
              </button>
            </div>
          ) : (
            <div key={s.id} className="set-row">
              <span className="faint">{t('workout.set', s.setNumber)}</span>
              <span className="strong num">{fmtSet(s.reps, s.weight, ex.unit)}</span>
              <span className="small faint num">
                {s.restSeconds != null ? t('workout.restShort', fmtClock(s.restSeconds)) : ''}
              </span>
              <button
                className="icon-btn"
                aria-label={t('workout.editSet', s.setNumber)}
                onClick={() => setEditing(s.id)}
              >
                <Icon name="pencil" size={18} />
              </button>
            </div>
          ),
        )}

        <div className="set-current">
          <div className="row between">
            <strong>{complete ? t('workout.extraSet') : t('workout.set', n + 1)}</strong>
            {prevThis && (
              <span className="small faint">
                {t('workout.lastTime', fmtSet(prevThis.reps, prevThis.weight, ex.unit))}
              </span>
            )}
          </div>
          <div className="steppers">
            <Stepper
              unit={countLabel}
              value={reps}
              onChange={setReps}
              step={timed ? 5 : 1}
              less={t('workout.fewerReps')}
              more={t('workout.moreReps')}
            />
            {showWeight && (
              <Stepper
                unit={t('workout.kg')}
                value={weight}
                onChange={setWeight}
                step={2.5}
                less={t('workout.lessWeight')}
                more={t('workout.moreWeight')}
              />
            )}
          </div>
        </div>

        {planned.map((setNo) => (
          <div key={setNo} className="set-row planned">
            <span>{t('workout.set', setNo)}</span>
            <span className="num">{plannedLabel(setNo)}</span>
          </div>
        ))}
      </div>

      <button
        className={`btn block ${complete ? '' : 'primary'}`}
        disabled={props.busy}
        onClick={() => props.onLog(reps, weight)}
      >
        <Icon name="check" size={20} />
        {complete ? t('workout.logExtra') : t('workout.doneSet', n + 1, ex.targetSets)}
      </button>
      {complete && props.hasNext && (
        <button className="btn primary block" onClick={props.onNext} disabled={props.busy}>
          {t('workout.nextExercise')}
          <Icon name="arrow-right" size={20} />
        </button>
      )}
    </>
  );
}

function Stepper(props: {
  unit: string;
  value: number;
  onChange: (v: number) => void;
  step: number;
  less: string;
  more: string;
}) {
  const { value, onChange, step } = props;
  return (
    <div className="stepper">
      <button type="button" aria-label={props.less} onClick={() => onChange(Math.max(0, +(value - step).toFixed(2)))}>
        <Icon name="minus" size={22} />
      </button>
      <label className="readout">
        <input
          type="number"
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(Number(e.target.value) || 0)}
        />
        <span className="unit" style={{ display: 'block' }}>
          {props.unit}
        </span>
      </label>
      <button type="button" aria-label={props.more} onClick={() => onChange(+(value + step).toFixed(2))}>
        <Icon name="plus" size={22} />
      </button>
    </div>
  );
}

export function InlineNum({ value, onSave, label }: { value: number; onSave: (v: number) => void; label: string }) {
  return (
    <input
      className="inline-num"
      type="number"
      inputMode="decimal"
      aria-label={label}
      defaultValue={value}
      key={value}
      onBlur={(e) => {
        const v = Number(e.target.value);
        if (e.target.value !== '' && !Number.isNaN(v) && v !== value) onSave(v);
      }}
    />
  );
}

// ------------------------------------------------------------------ rest
/** The exercise of the most recent set (in a superset, not the same as the current one). */
function lastLogged(s: Session) {
  let best: { ex: SessionExercise; at: string } | null = null;
  for (const ex of s.exercises)
    for (const x of ex.sets) if (!best || x.completedAt >= best.at) best = { ex, at: x.completedAt };
  return best?.ex;
}

function lastSetTime(s: Session) {
  const times = s.exercises.flatMap((e) => e.sets.map((x) => x.completedAt));
  return times.sort().at(-1) ?? s.startedAt;
}

function RestScreen(props: { session: Session; buddies: Presence[]; onAdd: (s: number) => void; onDone: () => void }) {
  const { t } = useT();
  useTick(250);
  const { session } = props;
  const endsAt = session.restEndsAt!;
  const remaining = (Date.parse(endsAt) - serverNow()) / 1000;
  const total = Math.max(1, (Date.parse(endsAt) - Date.parse(lastSetTime(session))) / 1000);
  const over = remaining <= 0;
  const buzzed = useRef(false);

  useEffect(() => {
    if (over && !buzzed.current) {
      buzzed.current = true;
      navigator.vibrate?.([300, 150, 300]);
      beep();
    }
  }, [over]);

  // What was just done, and what comes next.
  const cur = session.exercises.find((e) => e.id === session.currentExerciseId);
  const last = lastLogged(session) ?? cur;
  const justDone = last ? t('workout.setsDoneOf', last.sets.length, last.targetSets) : '';
  const nextEx =
    cur && cur.sets.length < cur.targetSets ? cur : session.exercises.find((e) => e.sets.length < e.targetSets);
  let nextLine = t('workout.allDone');
  if (nextEx) {
    const i = nextEx.sets.length;
    const ref = nextEx.sets.at(-1) ?? nextEx.previous[i];
    const what = fmtSet(ref?.reps ?? nextEx.repsMax, ref?.weight ?? nextEx.targetWeight, nextEx.unit);
    const setLine = `${t('workout.set', i + 1)} · ${what}`;
    if (nextEx === last) nextLine = setLine;
    else if (nextEx === cur)
      nextLine = `${nextEx.name} · ${setLine}`; // next round of a superset
    else nextLine = `${nextEx.name}${nextEx.machine ? ` · ${nextEx.machine}` : ''}`;
  }
  const buddyThere = nextEx && props.buddies.find((b) => b.exercise?.name.toLowerCase() === nextEx.name.toLowerCase());

  const R = 136;
  const C = 2 * Math.PI * R;
  const pct = Math.min(1, Math.max(0, 1 - remaining / total));

  return (
    <div className={`rest ${over ? 'over' : ''}`} role="dialog" aria-modal="true" aria-label={t('rest.label')}>
      <div className="inner">
        <div className="row between" style={{ alignSelf: 'stretch', alignItems: 'flex-start' }}>
          <h2 className="title" style={{ fontSize: 26 }}>
            <span className="light" style={{ fontSize: 26 }}>
              {over ? t('rest.overLine1') : t('rest.line1')}
            </span>
            <span className="bold" style={{ fontSize: 26 }}>
              {over ? t('rest.overLine2') : t('rest.line2')}
            </span>
          </h2>
          {last && (
            <div className="small muted" style={{ textAlign: 'right' }}>
              {last.name}
              <br />
              {justDone}
            </div>
          )}
        </div>

        <div className="ring" style={{ marginTop: 12 }}>
          <svg viewBox="0 0 290 290" aria-hidden="true">
            <circle cx="145" cy="145" r={R} fill="none" stroke="var(--line)" strokeWidth="6" />
            <circle
              cx="145"
              cy="145"
              r={R}
              fill="none"
              stroke="var(--ink)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - pct)}
            />
          </svg>
          <div className="readout" role="timer" aria-live="off">
            <div className="clock">{over ? `+${fmtClock(-remaining)}` : fmtClock(remaining)}</div>
            <div className="small muted" style={{ marginTop: 8 }}>
              {over ? t('rest.overSub') : t('rest.ofRest', fmtClock(total))}
            </div>
          </div>
        </div>

        <div className="row" style={{ gap: 14 }}>
          <button className="btn pill" style={{ width: 84 }} onClick={() => props.onAdd(-15)}>
            {t('rest.minus15')}
          </button>
          <button className="btn pill" style={{ width: 84 }} onClick={() => props.onAdd(15)}>
            {t('rest.plus15')}
          </button>
        </div>

        <div className="next-card push-down">
          <span className="tile">
            <Icon name="barbell" size={28} stroke={1.8} />
          </span>
          <div className="grow">
            <div className="label-caps muted">{t('rest.next')}</div>
            <div className="strong">{nextLine}</div>
            {buddyThere && <div className="small muted">{t('rest.buddyThere', buddyThere.displayName)}</div>}
          </div>
        </div>

        <button className="btn primary block" onClick={props.onDone} autoFocus>
          {over ? t('rest.ready') : t('rest.skip')}
          <Icon name="arrow-right" size={20} />
        </button>
      </div>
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

/** Header line for someone I train with: what they're on right now, or their rest countdown. */
function BuddyLine({ b }: { b: Presence }) {
  const { t } = useT();
  const rest = b.restEndsAt ? (Date.parse(b.restEndsAt) - serverNow()) / 1000 : null;
  const ex = b.exercise;
  const status =
    rest !== null && rest > 0
      ? t('partner.resting', fmtClock(rest))
      : ex
        ? `${ex.name} · ${t('workout.setOf', Math.min(ex.setsDone + 1, ex.setsTotal), ex.setsTotal)}`
        : t('partner.warmingUp');
  return (
    <div className="buddy-line small">
      <Avatar name={b.displayName} size="xs" variant="soft" />
      <span className="strong">{b.displayName}</span>
      <span className="muted ellipsis num">{status}</span>
    </div>
  );
}

/** "Bob is on this rack, resting 1:12. Your turn now." — helps two people alternate sets. */
function BuddyHere({ b }: { b: Presence }) {
  const { t } = useT();
  const resting = b.restEndsAt ? (Date.parse(b.restEndsAt) - serverNow()) / 1000 : null;
  const ex = b.exercise!;
  const finished = ex.setsDone >= ex.setsTotal;
  return (
    <div className="buddy-note">
      <Avatar name={b.displayName} size="xs" />
      <div>
        {resting !== null && resting > 0 ? (
          <>
            {t('buddy.resting', b.displayName, fmtClock(resting))}
            <br />
            <span className="muted">{t('buddy.yourTurn')}</span>
          </>
        ) : finished ? (
          t('buddy.done', b.displayName)
        ) : (
          <>
            {t('buddy.onIt', b.displayName)}
            <br />
            <span className="muted">{t('buddy.setOf', ex.setsDone, ex.setsTotal)}</span>
          </>
        )}
      </div>
    </div>
  );
}
