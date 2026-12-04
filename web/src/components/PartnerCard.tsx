import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  api,
  fmtClock,
  serverNow,
  type Presence,
  type Routine,
  type RoutineSummary,
  type SessionSummary,
} from '../api';

import { LAST_ROUTINE_KEY, nextDayIndex } from '../nextDay';
import { useAuth, useLive, useTick } from '../state';
import { useT } from '../i18n';
import Icon from './Icon';
import { Avatar, ErrorNote, Sheet } from './ui';

/** "Leg press · Machine 1 · set 2 of 3" style status for a crew-mate who is training. */
function usePartnerStatus(p: Presence) {
  const { t } = useT();
  const resting = p.restEndsAt ? (Date.parse(p.restEndsAt) - serverNow()) / 1000 : null;
  const ex = p.exercise;
  const setLabel = ex ? t('workout.setOf', Math.min(ex.setsDone + 1, ex.setsTotal), ex.setsTotal) : '';
  const restLabel =
    resting === null ? null : resting > 0 ? t('partner.resting', fmtClock(resting)) : t('partner.ready');
  return { resting, setLabel, restLabel };
}

/**
 * "Train together": joining asks what I'll train. Either the same day as my partner (a copy, with
 * my weights) or a day of my own routine. Both link the two workouts.
 */
function useJoin(p: Presence) {
  const [open, setOpen] = useState(false);
  const sheet = open ? <JoinSheet p={p} onClose={() => setOpen(false)} /> : null;
  return { join: () => setOpen(true), joining: open, sheet };
}

function JoinSheet({ p, onClose }: { p: Presence; onClose: () => void }) {
  const { t } = useT();
  const nav = useNavigate();
  const [routines, setRoutines] = useState<RoutineSummary[] | null>(null);
  const [routine, setRoutine] = useState<Routine | null>(null);
  const [history, setHistory] = useState<SessionSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const close = useCallback(onClose, [onClose]);

  useEffect(() => {
    api.history().then(setHistory, () => {});
    api.routines().then(
      (list) => {
        setRoutines(list);
        const last = Number(localStorage.getItem(LAST_ROUTINE_KEY));
        const pick = list.find((r) => r.id === last) ?? list.find((r) => r.isOwner) ?? list[0];
        if (pick) api.routine(pick.id).then(setRoutine, () => {});
      },
      (e) => setError(e.message),
    );
  }, []);

  async function go(fn: () => Promise<unknown>) {
    setError('');
    setBusy(true);
    try {
      await fn();
      nav('/workout');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const next = routine ? nextDayIndex(routine, history) : 0;
  return (
    <Sheet title={t('join.title', p.displayName)} onClose={close}>
      <button className="join-option" disabled={busy} onClick={() => go(() => api.joinSession(p.sessionId))}>
        <span className="grow">
          <span className="strong" style={{ display: 'block' }}>
            {t('join.same')}
          </span>
          <span className="small muted ellipsis" style={{ display: 'block' }}>
            {p.dayName}
          </span>
        </span>
        <Icon name="chevron-right" size={18} />
      </button>

      {routines && routines.length > 0 && (
        <>
          <div className="row between" style={{ marginTop: 8 }}>
            <span className="label-caps muted">{t('join.mine')}</span>
            {routines.length > 1 && (
              <select
                className="join-select"
                aria-label={t('nav.routines')}
                value={routine?.id ?? ''}
                onChange={(e) => api.routine(Number(e.target.value)).then(setRoutine, () => {})}
              >
                {routines.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          {routine?.days
            .filter((d) => d.exercises.length > 0)
            .map((d) => (
              <button
                key={d.id}
                className="join-option"
                disabled={busy}
                onClick={() => {
                  localStorage.setItem(LAST_ROUTINE_KEY, String(routine.id));
                  go(() => api.startSession(routine.id, d.id!, p.sessionId));
                }}
              >
                <span className="grow">
                  {routine.days.indexOf(d) === next && (
                    <span className="label-caps muted" style={{ display: 'block' }}>
                      {t('home.upNext')}
                    </span>
                  )}
                  <span className="strong ellipsis" style={{ display: 'block' }}>
                    {d.name}
                  </span>
                </span>
                <Icon name="chevron-right" size={18} />
              </button>
            ))}
        </>
      )}
      <p className="small muted" style={{ margin: 0 }}>
        {t('join.hint')}
      </p>
      <ErrorNote>{error}</ErrorNote>
    </Sheet>
  );
}

function useCanJoin(p: Presence) {
  const { user } = useAuth();
  const { presence } = useLive();
  const iAmTraining = !!(user && presence[user.id]);
  const withMe = p.with.some((b) => b.userId === user?.id);
  return { canJoin: !iAmTraining, withMe, others: p.with.filter((b) => b.userId !== user?.id) };
}

/** Big card on the Crew screen. The first one is dark, the rest grey. */
export default function PartnerCard({ p, tone = 'dark' }: { p: Presence; tone?: 'dark' | 'soft' }) {
  useTick(1000);
  const { t } = useT();
  const { resting, setLabel, restLabel } = usePartnerStatus(p);
  const { canJoin, withMe, others } = useCanJoin(p);
  const { join, joining, sheet } = useJoin(p);
  const elapsed = (serverNow() - Date.parse(p.startedAt)) / 1000;
  const pct = (p.totalSetsDone / Math.max(1, p.totalSetsPlanned)) * 100;

  return (
    <section className={`card stack ${tone === 'dark' ? 'dark' : ''}`}>
      <div className="row">
        <Avatar name={p.displayName} />
        <div className="grow">
          <div className="strong">{p.displayName}</div>
          <div className="small muted">
            {p.routineName} · {p.dayName} · {t('partner.minutes', Math.max(1, Math.round(elapsed / 60)))}
          </div>
        </div>
      </div>
      {withMe ? (
        <div className="small muted">{t('partner.withYou')}</div>
      ) : (
        others.length > 0 && (
          <div className="small muted">{t('partner.with', others.map((b) => b.displayName).join(', '))}</div>
        )
      )}
      {p.exercise ? (
        <div className="row between" style={{ alignItems: 'flex-end' }}>
          <div className="grow">
            <div className="slab" style={{ fontSize: 24, fontWeight: 500, lineHeight: 1.15 }}>
              {p.exercise.name}
            </div>
            {p.exercise.machine && (
              <div className="meta" style={{ marginTop: 4 }}>
                <Icon name="pin" size={15} />
                {p.exercise.machine}
              </div>
            )}
          </div>
          <div style={{ textAlign: 'right' }}>
            {resting !== null && resting > 0 && (
              <div className="slab num" style={{ fontSize: 24, fontWeight: 500 }}>
                {fmtClock(resting)}
              </div>
            )}
            <div className="tiny muted">
              {resting !== null && resting > 0 ? `${t('partner.restingShort')} · ${setLabel}` : setLabel}
            </div>
          </div>
        </div>
      ) : (
        <div className="small">{t('partner.warmingUp')}</div>
      )}
      <div
        className="bar"
        role="progressbar"
        aria-label={t('partner.progress')}
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div style={{ width: `${pct}%` }} />
      </div>
      {restLabel && !(resting !== null && resting > 0) && <div className="small muted">{restLabel}</div>}
      {canJoin && (
        <button className={`btn block ${tone === 'dark' ? 'light' : 'primary'}`} disabled={joining} onClick={join}>
          {t('partner.trainTogether')}
        </button>
      )}
      {sheet}
    </section>
  );
}

/** One-line partner row (Home). */
export function PartnerRow({ p }: { p: Presence }) {
  useTick(1000);
  const { t } = useT();
  const { setLabel, restLabel } = usePartnerStatus(p);
  const { canJoin } = useCanJoin(p);
  const { join, joining, sheet } = useJoin(p);
  return (
    <div className="card outline row">
      <Link to="/crew" className="row grow" style={{ textDecoration: 'none', minWidth: 0 }}>
        <Avatar name={p.displayName} variant="soft" live />
        <div className="grow">
          <div className="strong ellipsis">
            {p.displayName}
            {p.exercise ? ` · ${p.exercise.name}` : ''}
          </div>
          <div className="small muted meta">
            {p.exercise?.machine && <Icon name="pin" size={14} />}
            <span className="ellipsis">
              {p.exercise
                ? [p.exercise.machine, setLabel, restLabel].filter(Boolean).join(' · ')
                : t('partner.warmingUp')}
            </span>
          </div>
        </div>
      </Link>
      {canJoin && (
        <button className="btn small pill primary-sm" disabled={joining} onClick={join}>
          {t('partner.join')}
        </button>
      )}
      {sheet}
    </div>
  );
}
