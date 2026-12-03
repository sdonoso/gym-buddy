import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, fmtClock, fmtDate, fmtKg, fmtNum, fmtSet, type Session } from '../api';
import { useT } from '../i18n';
import Icon from '../components/Icon';
import { ErrorNote, Loading, useToast } from '../components/ui';

interface Best {
  name: string;
  unit: 'reps' | 'seconds';
  reps: number;
  weight: number;
  up: number;
}

export function sessionStats(s: Session) {
  const duration = s.finishedAt ? (Date.parse(s.finishedAt) - Date.parse(s.startedAt)) / 1000 : 0;
  const sets = s.exercises.flatMap((e) => e.sets);
  // Seconds held are not reps: timed exercises add no volume.
  const volume = s.exercises
    .filter((e) => e.unit === 'reps')
    .flatMap((e) => e.sets)
    .reduce((a, x) => a + x.reps * x.weight, 0);
  return { duration, sets: sets.length, volume };
}

/** Heaviest set of an exercise (ties broken by reps). */
export const topSet = (sets: { reps: number; weight: number }[]) =>
  sets.reduce((a, x) => (x.weight > a.weight || (x.weight === a.weight && x.reps > a.reps) ? x : a), sets[0]);

/** "New best": heavier than any earlier workout with the same exercise. */
async function findBests(s: Session): Promise<Best[]> {
  const out: Best[] = [];
  await Promise.all(
    s.exercises
      .filter((e) => e.sets.length > 0)
      .map(async (e) => {
        const points = await api.progress(e.name);
        const earlier = points.filter((p) => p.sessionId !== s.id && Date.parse(p.date) < Date.parse(s.startedAt));
        if (earlier.length === 0) return;
        const before = Math.max(...earlier.map((p) => p.topWeight));
        const top = topSet(e.sets);
        if (top.weight > before)
          out.push({ name: e.name, unit: e.unit, reps: top.reps, weight: top.weight, up: top.weight - before });
      }),
  );
  return out;
}

export default function SummaryPage() {
  const { t } = useT();
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const [s, setS] = useState<Session | null>(null);
  const [bests, setBests] = useState<Best[]>([]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.session(Number(id)).then(
      (x) => {
        setS(x);
        setNotes(x.notes);
        findBests(x).then(setBests, () => {});
      },
      (e) => setError(e.message),
    );
  }, [id]);

  if (error && !s)
    return (
      <div className="page no-tabbar">
        <ErrorNote>{error}</ErrorNote>
      </div>
    );
  if (!s)
    return (
      <div className="page no-tabbar">
        <Loading />
      </div>
    );

  const stats = sessionStats(s);

  async function saveNotes() {
    if (notes === s!.notes) return;
    try {
      setS(await api.updateSession(s!.id, { notes }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function done() {
    await saveNotes();
    toast({ text: t('summary.saved'), action: { label: t('summary.view'), to: `/history/${s!.id}` } });
    nav('/', { replace: true });
  }

  return (
    <>
      <header className="hero" style={{ paddingTop: 'calc(var(--safe-top) + 44px)', gap: 18 }}>
        <div>
          <h1 className="title">
            <span className="light" style={{ color: 'var(--on-dark-muted)' }}>
              {t('summary.wellDone')}
            </span>
            <span className="bold">{s.dayName}</span>
          </h1>
          <div className="small muted" style={{ marginTop: 6 }}>
            {fmtDate(s.startedAt)}
            {s.with.length > 0 && ` · ${t('summary.trainedWith', s.with.map((b) => b.displayName).join(', '))}`}
          </div>
        </div>
        <div className="hero-stats">
          <div>
            <strong>{fmtClock(stats.duration)}</strong>
            <span>{t('stats.duration')}</span>
          </div>
          <div>
            <strong>{stats.sets}</strong>
            <span>{t('stats.sets')}</span>
          </div>
          <div>
            <strong>{fmtNum(Math.round(stats.volume))}</strong>
            <span>{t('stats.kgLifted')}</span>
          </div>
        </div>
      </header>

      <div className="page no-tabbar" style={{ paddingTop: 20 }}>
        {bests.map((b) => (
          <div key={b.name} className="card outline row">
            <span className="chev" style={{ width: 40, height: 40 }}>
              <Icon name="trophy" size={20} />
            </span>
            <div className="small">
              <strong>{t('summary.newBest', b.name)}</strong>
              <br />
              <span className="muted">{t('summary.bestDetail', fmtSet(b.reps, b.weight, b.unit), fmtKg(b.up))}</span>
            </div>
          </div>
        ))}

        <div className="list">
          {s.exercises.map((e) => {
            const vol = e.unit === 'reps' ? e.sets.reduce((a, x) => a + x.reps * x.weight, 0) : 0;
            const top = e.sets.length ? topSet(e.sets) : null;
            return (
              <div key={e.id} className="list-row">
                <div className="grow">
                  <div className="strong">{e.name}</div>
                  <div className="tiny muted">
                    {top
                      ? `${t('common.sets', e.sets.length)} · ${t('summary.best', fmtSet(top.reps, top.weight, e.unit))}`
                      : t('history.skipped')}
                  </div>
                </div>
                {vol > 0 && <span className="value num">{fmtKg(Math.round(vol))}</span>}
              </div>
            );
          })}
        </div>

        <label className="field">
          {t('summary.notes')}
          <textarea
            className="soft"
            rows={2}
            maxLength={1000}
            placeholder={t('summary.notesPlaceholder')}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={saveNotes}
          />
        </label>
        <ErrorNote>{error}</ErrorNote>

        <div className="stack push-down">
          <button className="btn primary block" onClick={done}>
            {t('common.done')}
            <Icon name="check" size={20} />
          </button>
          <Link to={`/history/${s.id}`} className="btn text block">
            {t('summary.details')}
          </Link>
        </div>
      </div>
    </>
  );
}
