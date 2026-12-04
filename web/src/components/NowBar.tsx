import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { fmtClock, serverNow } from '../api';
import { useAuth, useLive, useTick } from '../state';
import { useT } from '../i18n';
import Icon from './Icon';

/**
 * Workout in progress, on every screen with tabs except Inicio (which has its own big card):
 * day, sets done and time, or the rest countdown. Tap to go back to the workout.
 */
export default function NowBar() {
  useTick(1000);
  const { t } = useT();
  const { user } = useAuth();
  const { presence } = useLive();
  const { pathname } = useLocation();
  const me = user ? presence[user.id] : undefined;
  const show = !!me && pathname !== '/';

  // Pages leave room for the bar at the bottom while it is shown.
  useEffect(() => {
    document.documentElement.classList.toggle('has-now', show);
    return () => document.documentElement.classList.remove('has-now');
  }, [show]);
  if (!me || !show) return null;

  const rest = me.restEndsAt ? (Date.parse(me.restEndsAt) - serverNow()) / 1000 : null;
  const elapsed = (serverNow() - Date.parse(me.startedAt)) / 1000;
  return (
    <Link to="/workout" className="now-bar" aria-label={t('now.back', me.dayName)}>
      <span className={`now-dot${rest !== null && rest <= 0 ? ' ready' : ''}`} aria-hidden="true" />
      <span className="grow ellipsis">{me.dayName}</span>
      <span className="num now-status">
        {rest === null
          ? `${me.totalSetsDone}/${me.totalSetsPlanned} · ${fmtClock(elapsed)}`
          : rest > 0
            ? t('now.rest', fmtClock(rest))
            : t('now.restDone')}
      </span>
      <Icon name="chevron-right" size={18} />
    </Link>
  );
}
