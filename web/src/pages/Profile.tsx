import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../state';
import { useT, type Lang } from '../i18n';
import { disablePush, enablePush, pushState, type PushState } from '../push';
import Icon from '../components/Icon';
import { Avatar, BackButton, ErrorNote } from '../components/ui';

export default function ProfilePage() {
  const { t, lang, setChoice } = useT();
  const { user, updateUser, signOut } = useAuth();
  const [workouts, setWorkouts] = useState<number | null>(null);
  const [name, setName] = useState(user?.displayName ?? '');
  const [error, setError] = useState('');

  useEffect(() => {
    api.history().then(
      (h) => setWorkouts(h.length),
      () => {},
    );
  }, []);

  if (!user) return null;

  async function save(patch: { language?: Lang; displayName?: string }) {
    setError('');
    try {
      const r = await api.updateMe(patch);
      updateUser(r.user, r.token);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function pickLanguage(l: Lang) {
    setChoice(l); // instant, then saved on the account so every device follows
    void save({ language: l });
  }

  async function logOut() {
    // Stop rest alerts to this device once nobody is signed in on it.
    await pushState()
      .then((s) => (s === 'on' ? disablePush() : null))
      .catch(() => {});
    signOut();
  }

  return (
    <div className="page no-tabbar">
      <div className="top-bar">
        <BackButton to="/" label={t('nav.home')} />
      </div>
      <div className="row" style={{ gap: 16 }}>
        <Avatar name={user.displayName} size="lg" />
        <div className="grow">
          <div className="slab" style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.15 }}>
            {user.displayName}
          </div>
          <div className="small muted">
            @{user.username}
            {workouts !== null && ` · ${t('common.workouts', workouts)}`}
          </div>
        </div>
      </div>
      <ErrorNote>{error}</ErrorNote>

      <div className="settings">
        <label className="r">
          <span className="strong">{t('profile.name')}</span>
          <input
            className="input soft"
            style={{ maxWidth: 200, minHeight: 44 }}
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name.trim() && name.trim() !== user.displayName && save({ displayName: name.trim() })}
          />
        </label>
        <div className="r">
          <span className="strong">{t('profile.language')}</span>
          <div className="segmented" role="radiogroup" aria-label={t('profile.language')}>
            {(['en', 'es'] as const).map((l) => (
              <button key={l} role="radio" aria-checked={lang === l} lang={l} onClick={() => pickLanguage(l)}>
                {l === 'en' ? 'English' : 'Español'}
              </button>
            ))}
          </div>
        </div>
        <RestAlerts />
      </div>

      <button className="btn block" onClick={logOut} style={{ marginTop: 12 }}>
        <Icon name="logout" size={20} />
        {t('profile.logout')}
      </button>
    </div>
  );
}

/** Switch for "rest is over" notifications that work with the phone locked. */
function RestAlerts() {
  const { t } = useT();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    pushState()
      .then(setState)
      .catch(() => setState('unsupported'));
  }, []);

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      setState(state === 'on' ? await disablePush() : await enablePush());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const hint: Record<PushState, string> = {
    on: t('alerts.on'),
    off: t('alerts.off'),
    denied: t('alerts.denied'),
    'needs-install': t('alerts.needsInstall'),
    unsupported: t('alerts.unsupported'),
  };
  const canToggle = state === 'on' || state === 'off';

  return (
    <div className="r">
      <div className="grow">
        <div className="strong">{t('alerts.title')}</div>
        {state && <div className="small muted">{hint[state]}</div>}
        {error && <div className="small">{error}</div>}
      </div>
      {canToggle && (
        <button
          className="switch"
          role="switch"
          aria-checked={state === 'on'}
          aria-label={t('alerts.title')}
          disabled={busy}
          onClick={toggle}
        />
      )}
    </div>
  );
}
