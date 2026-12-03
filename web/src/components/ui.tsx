import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Icon from './Icon';
import { useT } from '../i18n';
import { useOnline } from '../state';

/** Two-line slab heading: light first line, bold second line. */
export function Title({ light, bold, xl }: { light: ReactNode; bold: ReactNode; xl?: boolean }) {
  return (
    <h1 className={`title${xl ? ' xl' : ''}`}>
      <span className="light">{light}</span>
      <span className="bold">{bold}</span>
    </h1>
  );
}

export const initial = (name: string) => (name.trim()[0] ?? '?').toUpperCase();

export function Avatar({
  name,
  size,
  variant,
  live,
}: {
  name: string;
  size?: 'sm' | 'xs' | 'lg';
  variant?: 'soft' | 'outline';
  live?: boolean;
}) {
  return (
    <span className={['avatar', size, variant].filter(Boolean).join(' ')} aria-hidden="true">
      {initial(name)}
      {live && <span className="live-dot" />}
    </span>
  );
}

export function Chev({ light }: { light?: boolean }) {
  return (
    <span className={`chev${light ? ' light' : ''}`} aria-hidden="true">
      <Icon name="chevron-right" size={18} stroke={2.2} />
    </span>
  );
}

/** Back arrow at the top left; goes to `to`, or back in history. */
export function BackButton({ to, label }: { to?: string; label?: string }) {
  const nav = useNavigate();
  const { t } = useT();
  const text = label ?? t('common.back');
  return to ? (
    <Link to={to} className="icon-btn edge" aria-label={text}>
      <Icon name="chevron-left" size={24} />
    </Link>
  ) : (
    <button className="icon-btn edge" aria-label={text} onClick={() => nav(-1)}>
      <Icon name="chevron-left" size={24} />
    </button>
  );
}

/** Grey placeholder blocks while a screen loads. */
export function Loading({ rows = 2 }: { rows?: number }) {
  const { t } = useT();
  return (
    <div className="stack" aria-busy="true">
      <span className="sr-only" role="status">
        {t('common.loading')}
      </span>
      <div className="skeleton" style={{ width: '55%', height: 22 }} />
      <div className="skeleton" style={{ width: '80%', height: 30 }} />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton" style={{ height: 120, borderRadius: 22 }} />
      ))}
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <div className="alert" role="alert">
      <Icon name="alert-circle" size={18} />
      <span>{children}</span>
    </div>
  );
}

export function OfflineBar() {
  const online = useOnline();
  const { t } = useT();
  if (online) return null;
  return (
    <div className="offline-bar" role="status">
      <Icon name="wifi-off" size={18} />
      <span>{t('common.offline')}</span>
    </div>
  );
}

// ---------- Toasts ----------
interface ToastMsg {
  text: string;
  action?: { label: string; to: string };
}
const ToastContext = createContext<(msg: ToastMsg) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((m: ToastMsg) => {
    clearTimeout(timer.current);
    setMsg(m);
    timer.current = setTimeout(() => setMsg(null), 4000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {msg && (
        <div className="toast" role="status">
          <Icon name="circle-check" size={20} stroke={2.2} />
          <span className="grow">{msg.text}</span>
          {msg.action && (
            <Link to={msg.action.to} onClick={() => setMsg(null)}>
              {msg.action.label}
            </Link>
          )}
        </div>
      )}
    </ToastContext.Provider>
  );
}
