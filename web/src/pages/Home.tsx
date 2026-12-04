import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  api,
  fmtClock,
  serverNow,
  type Day,
  type Routine,
  type RoutineSummary,
  type Session,
  type SessionSummary,
} from '../api';
import { useAuth, useLive, useTick } from '../state';
import { useT } from '../i18n';
import Icon from '../components/Icon';
import { Rack, TiltedBar } from '../components/Art';
import { PartnerRow } from '../components/PartnerCard';
import { Avatar, Chev, ErrorNote, Loading, Title, useToast } from '../components/ui';

export const LAST_ROUTINE_KEY = 'gymbuddy.lastRoutine';

/** Rough length of a day: each set takes ~40s plus its rest. */
const estimateMinutes = (d: Day) =>
  Math.max(5, Math.round(d.exercises.reduce((a, e) => a + e.sets * (40 + e.restSeconds), 0) / 60 / 5) * 5);

const daysAgo = (iso: string) => {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((day(new Date()) - day(new Date(iso))) / 86_400_000);
};

export default function HomePage() {
  const { t } = useT();
  const { user } = useAuth();
  const { presence, selfVersion } = useLive();
  const nav = useNavigate();
  const [active, setActive] = useState<Session | null | undefined>(undefined);
  const [routines, setRoutines] = useState<RoutineSummary[] | null>(null);
  const [routine, setRoutine] = useState<Routine | null>(null);
  const [history, setHistory] = useState<SessionSummary[]>([]);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const [starting, setStarting] = useState<number | null>(null);
  const [copying, setCopying] = useState(false);
  const toast = useToast();

  useEffect(() => {
    api
      .activeSession()
      .then(setActive)
      .catch(() => setActive(null));
  }, [selfVersion]);

  useEffect(() => {
    api.history().then(setHistory, () => {});
    api.routines().then(
      (list) => {
        setRoutines(list);
        const last = Number(localStorage.getItem(LAST_ROUTINE_KEY));
        const pick = list.find((r) => r.id === last) ?? list.find((r) => r.isOwner) ?? list[0];
        if (pick) api.routine(pick.id).then(setRoutine, (e) => setError(e.message));
      },
      (e) => setError(e.message),
    );
  }, []);

  function choose(id: number) {
    setPicking(false);
    localStorage.setItem(LAST_ROUTINE_KEY, String(id));
    api.routine(id).then(setRoutine, (e) => setError(e.message));
  }

  /** Someone else's routine: make a copy of my own, editable, and train from that. */
  async function copyToMine() {
    if (!routine) return;
    setCopying(true);
    try {
      const c = await api.copyRoutine(routine.id);
      localStorage.setItem(LAST_ROUTINE_KEY, String(c.id));
      setRoutine(c);
      setRoutines(await api.routines());
      toast({ text: t('home.copied'), action: { label: t('common.edit'), to: `/routines/${c.id}` } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCopying(false);
    }
  }

  async function start(day: Day) {
    if (!routine || !day.id) return;
    setError('');
    setStarting(day.id);
    try {
      localStorage.setItem(LAST_ROUTINE_KEY, String(routine.id));
      await api.startSession(routine.id, day.id);
      nav('/workout');
    } catch (e) {
      setError((e as Error).message);
      setStarting(null);
    }
  }

  const others = Object.values(presence).filter((p) => p.userId !== user?.id);
  const firstName = user?.displayName.split(' ')[0] ?? '';

  // Next day = the one after the last day I finished in this routine.
  const done = routine ? history.filter((h) => h.routineName === routine.name) : [];
  const lastFor = (d: Day) => done.find((h) => h.dayName === d.name);
  let nextIdx = 0;
  if (routine && done[0]) {
    const i = routine.days.findIndex((d) => d.name === done[0].dayName);
    if (i >= 0) nextIdx = (i + 1) % routine.days.length;
  }

  return (
    <div className="page">
      <div className="top-bar">
        <Link to="/profile" aria-label={t('profile.title')} style={{ textDecoration: 'none' }}>
          <Avatar name={user?.displayName ?? ''} />
        </Link>
      </div>

      <Title light={t('home.hello', firstName)} bold={t('home.today')} />
      <ErrorNote>{error}</ErrorNote>

      {active === undefined || routines === null ? (
        <Loading />
      ) : active ? (
        <ContinueCard s={active} />
      ) : routines.length === 0 ? (
        <div className="empty">
          <span>{t('home.noRoutine')}</span>
          <Link to="/routines/new" className="btn primary">
            <Icon name="plus" size={20} />
            {t('routines.createFirst')}
          </Link>
        </div>
      ) : (
        routine && (
          <>
            {!routine.isOwner && (
              <div className="owner-banner">
                <Avatar name={routine.ownerName} size="sm" variant="outline" />
                <div className="grow" style={{ minWidth: 0 }}>
                  <span className="tiny muted" style={{ display: 'block' }}>
                    {t('home.ownersRoutine', routine.ownerName)}
                  </span>
                  <span className="strong ellipsis" style={{ display: 'block' }}>
                    {routine.name}
                  </span>
                </div>
                <button className="btn small" onClick={copyToMine} disabled={copying}>
                  <Icon name="copy" size={16} />
                  {t('routines.copy')}
                </button>
              </div>
            )}
            {routines.length > 1 && (
              <div className="row between">
                <span className="small muted ellipsis">{routine.isOwner ? routine.name : ''}</span>
                <button className="link-btn" onClick={() => setPicking(!picking)} aria-expanded={picking}>
                  {t('home.changeRoutine')}
                </button>
              </div>
            )}
            {picking && (
              <div className="chips" role="listbox" aria-label={t('nav.routines')}>
                {routines.map((r) => (
                  <button
                    key={r.id}
                    role="option"
                    aria-selected={r.id === routine.id}
                    className={`chip ${r.id === routine.id ? 'on' : ''}`}
                    onClick={() => choose(r.id)}
                  >
                    {r.name}
                    {!r.isOwner && <span className="muted"> · {t('routines.by', r.ownerName)}</span>}
                  </button>
                ))}
              </div>
            )}
            {routine.days.map((d, i) => {
              const isNext = i === nextIdx;
              const last = lastFor(d);
              const empty = d.exercises.length === 0;
              // Tapping the card shows the day; only the Start button starts the workout.
              return (
                <div key={d.id} className={`card feature ${isNext ? 'dark' : ''}`}>
                  <div className="body">
                    {isNext && <span className="label-caps muted">{t('home.upNext')}</span>}
                    <Link to={`/routines/${routine.id}#day-${d.id}`} className="name stretched">
                      {d.name}
                    </Link>
                    <span className="small muted">
                      {empty
                        ? t('home.noExercises')
                        : `${t('common.exercises', d.exercises.length)} · ${t('home.aboutMin', estimateMinutes(d))}`}
                    </span>
                    {last && <span className="tiny muted">{t('home.lastTime', daysAgo(last.startedAt))}</span>}
                    {!empty && (
                      <button
                        className={`btn small above ${isNext ? 'light' : 'primary-sm'}`}
                        style={{ marginTop: 'auto', alignSelf: 'flex-start', minHeight: 44, padding: '0 16px' }}
                        onClick={() => start(d)}
                        disabled={starting !== null}
                        aria-label={`${t('home.start')} ${d.name}`}
                      >
                        <Icon name="play" size={14} />
                        {starting === d.id ? t('common.wait') : t('home.start')}
                      </button>
                    )}
                  </div>
                  <span className="art" style={isNext ? { right: 12, bottom: 14 } : undefined}>
                    {isNext ? <TiltedBar /> : <Rack />}
                  </span>
                </div>
              );
            })}
          </>
        )
      )}

      <div className="row between" style={{ marginTop: 4 }}>
        <h2 className="section-title" style={{ margin: 0 }}>
          {t('home.trainingNow')}
        </h2>
        <Link to="/crew" className="link-btn">
          {t('home.seeCrew')}
        </Link>
      </div>
      {others.length === 0 ? (
        <p className="small muted">{t('home.nobodyTraining')}</p>
      ) : (
        others.slice(0, 3).map((p) => <PartnerRow key={p.userId} p={p} />)
      )}
    </div>
  );
}

function ContinueCard({ s }: { s: Session }) {
  useTick(1000);
  const { t } = useT();
  const doneSets = s.exercises.reduce((a, e) => a + e.sets.length, 0);
  const planned = s.exercises.reduce((a, e) => a + e.targetSets, 0);
  const elapsed = (serverNow() - Date.parse(s.startedAt)) / 1000;
  return (
    <Link to="/workout" className="card feature dark">
      <div className="body">
        <span className="label-caps muted">{t('home.inProgress')}</span>
        <span className="name">{s.dayName}</span>
        <span className="small muted">
          {t('home.setsDone', doneSets, planned)} · <span className="num">{fmtClock(elapsed)}</span>
        </span>
        <span className="row" style={{ marginTop: 'auto', paddingTop: 10, gap: 10 }}>
          <Chev />
          <span className="strong">{t('home.continue')}</span>
        </span>
      </div>
      <span className="art" style={{ right: 12, bottom: 14 }}>
        <TiltedBar />
      </span>
    </Link>
  );
}
