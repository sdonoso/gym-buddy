import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, fmtDate, fmtKg, fmtNum, fmtSet, type ExerciseSummary, type ProgressPoint } from '../api';
import { useT } from '../i18n';
import LineChart from '../components/LineChart';
import { BackButton, Chev, ErrorNote, Loading } from '../components/ui';

/** Every exercise you've logged; tap one to see its progress. */
export function ExerciseList() {
  const { t } = useT();
  const [list, setList] = useState<ExerciseSummary[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.exercises().then(setList, (e) => setError(e.message));
  }, []);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!list) return <Loading rows={1} />;
  if (list.length === 0) return <div className="empty">{t('progress.empty')}</div>;
  return (
    <div className="list">
      {list.map((e) => (
        <Link key={e.name} to={`/progress/${encodeURIComponent(e.name)}`} className="list-row">
          <div className="grow">
            <div className="strong">{e.name}</div>
            <div className="small muted">
              {t('common.workouts', e.sessions)} ·{' '}
              {t('progress.last', fmtDate(e.lastAt, { day: 'numeric', month: 'short' }))}
            </div>
          </div>
          <span className="small strong" style={{ whiteSpace: 'nowrap' }}>
            {t('progress.best', e.bestWeight > 0 ? fmtKg(e.bestWeight) : fmtSet(e.bestReps, 0, e.unit))}
          </span>
          <Chev />
        </Link>
      ))}
    </div>
  );
}

export default function ProgressPage() {
  const { t } = useT();
  const { name = '' } = useParams();
  const nav = useNavigate();
  const [data, setData] = useState<ProgressPoint[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.progress(name).then(setData, (e) => setError(e.message));
  }, [name]);

  const shortDate = (iso: string) => fmtDate(iso, { day: 'numeric', month: 'short' });

  return (
    <div className="page">
      <div className="top-bar">
        <BackButton />
      </div>
      <h1 className="title">
        <span className="light">{t('progress.title')}</span>
        <span className="bold">{name}</span>
      </h1>
      <ErrorNote>{error}</ErrorNote>
      {!data ? (
        !error && <Loading rows={1} />
      ) : data.length === 0 ? (
        <div className="empty">{t('progress.noneYet')}</div>
      ) : (
        <ProgressBody data={data} shortDate={shortDate} onOpen={(id) => nav(`/history/${id}`)} />
      )}
    </div>
  );
}

function ProgressBody({
  data,
  shortDate,
  onOpen,
}: {
  data: ProgressPoint[];
  shortDate: (iso: string) => string;
  onOpen: (sessionId: number) => void;
}) {
  const { t } = useT();
  // Body weight and timed exercises: progress is in reps or seconds, not kg.
  if (!data.some((p) => p.topWeight > 0)) return <CountCharts data={data} shortDate={shortDate} onOpen={onOpen} />;
  const best = data.reduce((a, p) => (p.topWeight > a.topWeight ? p : a), data[0]);
  const best1rm = Math.max(...data.map((p) => p.est1RM));
  const change = data.at(-1)!.topWeight - data[0].topWeight;

  return (
    <>
      <div className="stat-grid">
        <div className="stat">
          <strong>{fmtKg(best.topWeight)}</strong>
          <span>{t('progress.bestSet', best.topReps)}</span>
        </div>
        <div className="stat">
          <strong>{fmtKg(Math.round(best1rm))}</strong>
          <span>{t('progress.est1rm')}</span>
        </div>
        <div className="stat">
          <strong>
            {change > 0 ? '+' : ''}
            {fmtKg(change)}
          </strong>
          <span>{t('progress.sinceFirst')}</span>
        </div>
        <div className="stat">
          <strong>{data.length}</strong>
          <span>{t('stats.workouts')}</span>
        </div>
      </div>

      <div className="card">
        <LineChart
          title={t('progress.topSet')}
          latest={t('progress.latest')}
          format={fmtKg}
          dateLabel={shortDate}
          points={data.map((p) => ({
            date: p.date,
            value: p.topWeight,
            detail: `${t('common.reps', p.topReps)} · ${p.dayName}`,
          }))}
        />
      </div>
      <div className="card">
        <LineChart
          title={t('progress.volume')}
          latest={t('progress.latest')}
          format={(v) => `${fmtNum(Math.round(v))} kg`}
          dateLabel={shortDate}
          points={data.map((p) => ({
            date: p.date,
            value: p.volume,
            detail: `${t('common.sets', p.sets.length)} · ${t('common.reps', p.totalReps)}`,
          }))}
        />
      </div>

      <h2 className="section-title">{t('progress.all')}</h2>
      <table className="table">
        <thead>
          <tr>
            <th>{t('progress.colDate')}</th>
            <th>{t('progress.colSets')}</th>
            <th>1RM</th>
          </tr>
        </thead>
        <tbody>
          {[...data].reverse().map((p) => (
            <tr key={p.sessionId} onClick={() => onOpen(p.sessionId)} className="clickable">
              <td style={{ whiteSpace: 'nowrap' }}>{shortDate(p.date)}</td>
              <td className="small">{p.sets.map((s) => `${s.reps}×${fmtNum(s.weight)}`).join(', ')}</td>
              <td className="faint">{Math.round(p.est1RM)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function CountCharts({
  data,
  shortDate,
  onOpen,
}: {
  data: ProgressPoint[];
  shortDate: (iso: string) => string;
  onOpen: (sessionId: number) => void;
}) {
  const { t } = useT();
  const unit = data.at(-1)!.unit;
  const fmt = (v: number) => fmtSet(v, 0, unit);
  const best = Math.max(...data.map((p) => p.topReps));
  const change = data.at(-1)!.topReps - data[0].topReps;
  return (
    <>
      <div className="stat-grid">
        <div className="stat">
          <strong>{fmt(best)}</strong>
          <span>{t('progress.bestOne')}</span>
        </div>
        <div className="stat">
          <strong>
            {change > 0 ? '+' : ''}
            {fmt(change)}
          </strong>
          <span>{t('progress.sinceFirst')}</span>
        </div>
        <div className="stat">
          <strong>{data.length}</strong>
          <span>{t('stats.workouts')}</span>
        </div>
      </div>

      <div className="card">
        <LineChart
          title={t('progress.topCount')}
          latest={t('progress.latest')}
          format={fmt}
          dateLabel={shortDate}
          points={data.map((p) => ({
            date: p.date,
            value: p.topReps,
            detail: `${t('common.sets', p.sets.length)} · ${p.dayName}`,
          }))}
        />
      </div>

      <h2 className="section-title">{t('progress.all')}</h2>
      <table className="table">
        <thead>
          <tr>
            <th>{t('progress.colDate')}</th>
            <th>{t('stats.sets')}</th>
          </tr>
        </thead>
        <tbody>
          {[...data].reverse().map((p) => (
            <tr key={p.sessionId} onClick={() => onOpen(p.sessionId)} className="clickable">
              <td style={{ whiteSpace: 'nowrap' }}>{shortDate(p.date)}</td>
              <td className="small">{p.sets.map((s) => fmtSet(s.reps, s.weight, unit)).join(', ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
