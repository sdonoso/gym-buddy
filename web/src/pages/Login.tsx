import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../state';
import { useT, type Lang } from '../i18n';
import Icon from '../components/Icon';
import { Lifter } from '../components/Art';
import { BackButton, ErrorNote, Title } from '../components/ui';

/** EN / ES switch shown before signing in. */
export function LangSwitch() {
  const { lang, setChoice, t } = useT();
  const opts: { value: Lang; label: string }[] = [
    { value: 'en', label: 'EN' },
    { value: 'es', label: 'ES' },
  ];
  return (
    <div className="segmented compact" role="radiogroup" aria-label={t('profile.language')}>
      {opts.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={lang === o.value}
          lang={o.value}
          aria-label={o.value === 'en' ? 'English' : 'Español'}
          onClick={() => setChoice(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Welcome() {
  const { t } = useT();
  return (
    <div className="page no-tabbar fill">
      <div className="top-bar" style={{ justifyContent: 'flex-end' }}>
        <LangSwitch />
      </div>
      <h1 className="title xl" style={{ fontSize: 44 }}>
        <span className="light" style={{ fontSize: 44 }}>
          {t('welcome.line1')}
        </span>
        <span className="bold" style={{ fontSize: 44 }}>
          {t('welcome.line2')}
        </span>
      </h1>
      <p className="muted" style={{ maxWidth: 300 }}>
        {t('welcome.tagline')}
      </p>
      <div className="grow row" style={{ justifyContent: 'center' }}>
        <Lifter size={260} />
      </div>
      <div className="stack">
        <Link to="/signup" className="btn primary block">
          {t('welcome.start')}
          <Icon name="arrow-right" size={20} />
        </Link>
        <Link to="/login" className="btn text block">
          {t('welcome.haveAccount')}&nbsp;<strong style={{ color: 'var(--ink)' }}>{t('auth.login')}</strong>
        </Link>
      </div>
    </div>
  );
}

function AuthLayout({ title, children, footer }: { title: ReactNode; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="page no-tabbar fill">
      <div className="top-bar">
        <BackButton to="/" />
        <LangSwitch />
      </div>
      {title}
      {children}
      <div className="push-down">{footer}</div>
    </div>
  );
}

function PasswordField({ value, onChange, isNew }: { value: string; onChange: (v: string) => void; isNew?: boolean }) {
  const { t } = useT();
  const [show, setShow] = useState(false);
  return (
    <label className="field">
      {t('auth.password')}
      <span className="input-wrap">
        <input
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={isNew ? 'new-password' : 'current-password'}
          minLength={6}
          required
        />
        <button
          type="button"
          className="icon-btn"
          aria-label={show ? t('auth.hidePassword') : t('auth.showPassword')}
          aria-pressed={show}
          onClick={() => setShow(!show)}
        >
          <Icon name={show ? 'eye-off' : 'eye'} size={20} />
        </button>
      </span>
      {isNew && <span className="hint">{t('auth.passwordHint')}</span>}
    </label>
  );
}

function useSubmit(fn: () => Promise<{ token: string; user: import('../api').User }>) {
  const { signIn } = useAuth();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const r = await fn();
      signIn(r.token, r.user);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return { submit, error, busy };
}

export function LoginPage() {
  const { t } = useT();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const { submit, error, busy } = useSubmit(() => api.login(username, password));
  return (
    <form onSubmit={submit}>
      <AuthLayout
        title={<Title xl light={t('login.title1')} bold={t('login.title2')} />}
        footer={
          <div className="stack">
            <button className="btn primary block" disabled={busy}>
              {busy ? t('common.wait') : t('auth.login')}
              {!busy && <Icon name="arrow-right" size={20} />}
            </button>
            <Link to="/signup" className="btn text block">
              {t('login.newHere')}&nbsp;<strong style={{ color: 'var(--ink)' }}>{t('auth.createAccount')}</strong>
            </Link>
          </div>
        }
      >
        <div className="stack" style={{ gap: 16, marginTop: 8 }}>
          <label className="field">
            {t('auth.username')}
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="username"
              required
            />
          </label>
          <PasswordField value={password} onChange={setPassword} />
          <ErrorNote>{error}</ErrorNote>
        </div>
      </AuthLayout>
    </form>
  );
}

export function SignupPage() {
  const { t } = useT();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  // Invite links look like /signup?code=AB12CD.
  const [inviteCode, setInviteCode] = useState(useSearchParams()[0].get('code') ?? '');
  const { submit, error, busy } = useSubmit(() => api.register(username, password, displayName, inviteCode));
  return (
    <form onSubmit={submit}>
      <AuthLayout
        title={<Title xl light={t('signup.title1')} bold={t('signup.title2')} />}
        footer={
          <div className="stack">
            <button className="btn primary block" disabled={busy}>
              {busy ? t('common.wait') : t('auth.createAccount')}
              {!busy && <Icon name="arrow-right" size={20} />}
            </button>
            <Link to="/login" className="btn text block">
              {t('welcome.haveAccount')}&nbsp;<strong style={{ color: 'var(--ink)' }}>{t('auth.login')}</strong>
            </Link>
          </div>
        }
      >
        <div className="stack" style={{ gap: 16, marginTop: 8 }}>
          <label className="field">
            {t('signup.invite')}
            <input
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              autoCapitalize="characters"
              autoCorrect="off"
              autoComplete="off"
              maxLength={20}
              style={{ letterSpacing: 2 }}
            />
            <span className="hint">{t('signup.inviteHint')}</span>
          </label>
          <label className="field">
            {t('signup.name')}
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              autoComplete="nickname"
              maxLength={40}
            />
            <span className="hint">{t('signup.nameHint')}</span>
          </label>
          <label className="field">
            {t('auth.username')}
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="username"
              pattern="[a-zA-Z0-9_.\-]{3,30}"
              title={t('signup.usernameHint')}
              required
            />
            <span className="hint">{t('signup.usernameHint')}</span>
          </label>
          <PasswordField value={password} onChange={setPassword} isNew />
          <ErrorNote>{error}</ErrorNote>
        </div>
      </AuthLayout>
    </form>
  );
}
