import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, fmtClock, fmtDate, fmtNum, fmtPlan, type Session } from '../api';
import { useT } from '../i18n';
import Icon from '../components/Icon';
import { BackButton, ErrorNote, Loading, useConfirm } from '../components/ui';
import { InlineNum } from './Workout';
import { sessionStats } from './Summary';

export default function HistoryDetail() {
  const { t } = useT();
  const ask = useConfirm();
  const { id } = useParams();
  const nav = useNavigate();
  const [s, setS] = useState<Session | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    api.session(Number(id)).then(setS, (e) => setError(e.message));
  }, [id]);

  if (error && !s)
    return (
      <div className="page">
        <BackButton to="/history" />
        <ErrorNote>{error}</ErrorNote>
      </div>
    );
  if (!s)
    return (
      <div className="page">
        <Loading />
      </div>
    );

  const stats = sessionStats(s);
  const rests = s.exercises.flatMap((e) => e.sets.map((x) => x.restSeconds)).filter((x): x is number => x != null);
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
    if (!(await ask({ message: t('history.confirmDelete'), action: t('dialog.delete') }))) return;
    await api.discardSession(s!.id);
    nav('/history', { replace: true });
  }

  return (
    <div className="page">
      <div className="top-bar">
        <BackButton to="/history" label={t('nav.history')} />
        <button className={`btn small ${editing ? 'primary-sm' : ''}`} onClick={() => setEditing(!editing)}>
          <Icon name={editing ? 'check' : 'pencil'} size={16} />
          {editing ? t('common.done') : t('common.edit')}
        </button>
      </div>
      <div>
        <h1 className="title">
          <span className="light">{fmtDate(s.startedAt, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          <span className="bold">{s.dayName}</span>
        </h1>
        <div className="small muted" style={{ marginTop: 6 }}>
          {s.routineName}
          {s.with.length > 0 && ` · ${t('summary.trainedWith', s.with.map((b) => b.displayName).join(', '))}`}
        </div>
      </div>
      {editing && <div className="alert">{t('history.editingHint')}</div>}
      <ErrorNote>{error}</ErrorNote>

      <div className="stat-grid">
        <div className="stat">
          <strong>{fmtClock(stats.duration)}</strong>
          <span>{t('stats.duration')}</span>
        </div>
        <div className="stat">
          <strong>{stats.sets}</strong>
          <span>{t('stats.sets')}</span>
        </div>
        <div className="stat">
          <strong>{fmtNum(Math.round(stats.volume))}</strong>
          <span>{t('stats.kgLifted')}</span>
        </div>
        <div className="stat">
          <strong>{avgRest != null ? fmtClock(avgRest) : '-'}</strong>
          <span>{t('stats.avgRest')}</span>
        </div>
      </div>

      {s.notes && (
        <div className="card small">
          <div className="label-caps faint">{t('summary.notes')}</div>
          {s.notes}
        </div>
      )}

      {s.exercises.map((e) => (
        <section key={e.id} className="stack tight" style={{ marginTop: 6 }}>
          <div className="row between">
            {e.sets.length > 0 ? (
              <Link
                to={`/progress/${encodeURIComponent(e.name)}`}
                className="row"
                style={{ gap: 8, textDecoration: 'none' }}
              >
                <span className="slab" style={{ fontSize: 18, fontWeight: 500 }}>
                  {e.name}
                </span>
                <Icon name="chart" size={18} label={t('progress.see')} />
              </Link>
            ) : (
              <span className="slab" style={{ fontSize: 18, fontWeight: 500 }}>
                {e.name}
              </span>
            )}
          </div>
          <div className="small muted meta">
            {e.machine && (
              <>
                <Icon name="pin" size={14} />
                {e.machine} ·{' '}
              </>
            )}
            {t('history.target', fmtPlan(e, e.targetSets))}
          </div>
          {e.sets.length === 0 ? (
            <p className="small faint">{t('history.skipped')}</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t('history.colSet')}</th>
                  <th>{e.unit === 'seconds' ? t('workout.seconds') : t('workout.reps')}</th>
                  <th>{t('workout.kg')}</th>
                  <th>{t('history.colRest')}</th>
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
                          <InlineNum
                            label={e.unit === 'seconds' ? t('workout.seconds') : t('workout.reps')}
                            value={x.reps}
                            onSave={(v) => apply(() => api.updateSet(x.id, { reps: v }))}
                          />
                        </td>
                        <td>
                          <InlineNum
                            label={t('workout.kg')}
                            value={x.weight}
                            onSave={(v) => apply(() => api.updateSet(x.id, { weight: v }))}
                          />
                        </td>
                      </>
                    ) : (
                      <>
                        <td>{x.reps}</td>
                        <td>{fmtNum(x.weight)}</td>
                      </>
                    )}
                    <td className="faint">{x.restSeconds != null ? fmtClock(x.restSeconds) : '-'}</td>
                    {editing && (
                      <td style={{ width: 44 }}>
                        <button
                          className="icon-btn"
                          aria-label={t('workout.deleteSet')}
                          onClick={async () =>
                            (await ask({ message: t('workout.confirmDeleteSet'), action: t('dialog.delete') })) &&
                            apply(() => api.deleteSet(x.id))
                          }
                        >
                          <Icon name="trash" size={18} />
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
        <button className="btn danger" style={{ alignSelf: 'center' }} onClick={removeWorkout}>
          {t('history.delete')}
        </button>
      )}
    </div>
  );
}
