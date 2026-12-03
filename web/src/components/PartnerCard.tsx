import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, fmtClock, serverNow, type Presence } from '../api';
import { useAuth, useLive, useTick } from '../state';
import { useT } from '../i18n';
import Icon from './Icon';
import { Avatar } from './ui';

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

/** Joining starts my own copy of their workout, linked to theirs. */
function useJoin(p: Presence) {
  const nav = useNavigate();
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  async function join() {
    setError('');
    setJoining(true);
    try {
      await api.joinSession(p.sessionId);
      nav('/workout');
    } catch (e) {
      setError((e as Error).message);
      setJoining(false);
    }
  }
  return { join, joining, error };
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
  const { join, joining, error } = useJoin(p);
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
      {error && <div className="small">{error}</div>}
    </section>
  );
}

/** One-line partner row (Home). */
export function PartnerRow({ p }: { p: Presence }) {
  useTick(1000);
  const { t } = useT();
  const { setLabel, restLabel } = usePartnerStatus(p);
  const { canJoin } = useCanJoin(p);
  const { join, joining, error } = useJoin(p);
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
          {error && <div className="small">{error}</div>}
        </div>
      </Link>
      {canJoin && (
        <button className="btn small pill primary-sm" disabled={joining} onClick={join}>
          {t('partner.join')}
        </button>
      )}
    </div>
  );
}
