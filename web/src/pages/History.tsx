import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, fmtDate, fmtNum, type SessionSummary } from '../api';
import { useT } from '../i18n';
import { ErrorNote, Loading, Title } from '../components/ui';
import { ExerciseList } from './Progress';

export default function HistoryPage() {
  const { t } = useT();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'progress' ? 'progress' : 'workouts';

  return (
    <div className="page">
      <Title light={t('history.title1')} bold={t('history.title2')} />
      <div className="segmented full" role="tablist">
        <button role="tab" aria-selected={tab === 'workouts'} onClick={() => setParams({}, { replace: true })}>
          {t('history.workouts')}
        </button>
        <button
          role="tab"
          aria-selected={tab === 'progress'}
          onClick={() => setParams({ tab: 'progress' }, { replace: true })}
        >
          {t('history.progress')}
        </button>
      </div>
      {tab === 'workouts' ? <WorkoutList /> : <ExerciseList />}
    </div>
  );
}

const DAY = 86_400_000;
/** Local midnight of a date, as a number (for day comparisons). */
const dayKey = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
/** Monday of the week a date is in. */
const mondayOf = (d: Date) => dayKey(d) - ((d.getDay() + 6) % 7) * DAY;

/** Last 4 weeks (Monday first) with training days, plus the streak of weeks with at least one workout. */
function TrainingCalendar({ list }: { list: SessionSummary[] }) {
  const { t } = useT();
  const today = new Date();
  const trained = new Set(list.map((s) => dayKey(new Date(s.startedAt))));
  const start = mondayOf(today) - 3 * 7 * DAY;
  const days = Array.from({ length: 28 }, (_, i) => start + i * DAY);

  const weeks = new Set(list.map((s) => mondayOf(new Date(s.startedAt))));
  let streak = 0;
  // A week still in progress does not break the streak.
  let w = weeks.has(mondayOf(today)) ? mondayOf(today) : mondayOf(today) - 7 * DAY;
  while (weeks.has(w)) {
    streak++;
    w -= 7 * DAY;
  }
  const thisMonth = list.filter((s) => {
    const d = new Date(s.startedAt);
    return d.getMonth() === today.getMonth() && d.getFullYear() === today.getFullYear();
  }).length;
  const inGrid = days.filter((d) => trained.has(d)).length;
  // Weekday initials in the user's language, Monday first (2024-01-01 was a Monday).
  const dow = Array.from({ length: 7 }, (_, i) =>
    fmtDate(new Date(2024, 0, 1 + i).toISOString(), { weekday: 'narrow' }),
  );

  return (
    <div className="card">
      <div className="row between">
        <span className="slab" style={{ fontSize: 17, fontWeight: 500, textTransform: 'capitalize' }}>
          {fmtDate(today.toISOString(), { month: 'long' })}
        </span>
        <span className="small muted">
          {t('history.monthCount', thisMonth)}
          {streak > 1 && ` · ${t('history.streak', streak)}`}
        </span>
      </div>
      <div className="cal" role="img" aria-label={t('history.calendarLabel', inGrid)}>
        {dow.map((d, i) => (
          <span key={i} className="dow" aria-hidden="true">
            {d}
          </span>
        ))}
        {days.map((d) => (
          <span
            key={d}
            className={`d ${trained.has(d) ? 'on' : ''} ${d === dayKey(today) ? 'today' : ''} ${d > dayKey(today) ? 'future' : ''}`}
          />
        ))}
      </div>
    </div>
  );
}

function WorkoutList() {
  const { t } = useT();
  const [list, setList] = useState<SessionSummary[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.history().then(setList, (e) => setError(e.message));
  }, []);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!list) return <Loading rows={1} />;
  return (
    <>
      <TrainingCalendar list={list} />
      {list.length === 0 ? (
        <div className="empty">{t('history.empty')}</div>
      ) : (
        <div className="list">
          {list.map((s) => (
            <Link key={s.id} to={`/history/${s.id}`} className="list-row">
              <span className="date-badge">
                <strong>{new Date(s.startedAt).getDate()}</strong>
                <span>{fmtDate(s.startedAt, { month: 'short' }).replace('.', '')}</span>
              </span>
              <div className="grow">
                <div className="strong ellipsis">{s.dayName}</div>
                <div className="small muted">
                  {t(
                    'history.line',
                    Math.max(1, Math.round(s.durationSeconds / 60)),
                    s.setCount,
                    fmtNum(Math.round(s.volume)),
                  )}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
