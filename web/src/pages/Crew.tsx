import { useEffect, useState, type FormEvent } from 'react';
import { api, type Crew } from '../api';
import { useAuth, useLive } from '../state';
import { useT } from '../i18n';
import Icon from '../components/Icon';
import { Partners } from '../components/Art';
import PartnerCard from '../components/PartnerCard';
import { Avatar, ErrorNote, Loading, Title, useConfirm, useToast } from '../components/ui';

export default function CrewPage() {
  const { t } = useT();
  const { crewVersion } = useLive();
  const [crews, setCrews] = useState<Crew[] | null>(null);
  const [error, setError] = useState('');
  const [showJoin, setShowJoin] = useState(false);

  const load = () => api.crews().then(setCrews, (e) => setError(e.message));
  useEffect(() => {
    load();
  }, [crewVersion]);

  if (!crews)
    return (
      <div className="page">
        <ErrorNote>{error}</ErrorNote>
        <Loading />
      </div>
    );

  if (crews.length === 0)
    return (
      <div className="page">
        <Title light={t('crew.emptyTitle1')} bold={t('crew.emptyTitle2')} />
        <div className="row" style={{ justifyContent: 'center' }}>
          <Partners />
        </div>
        <p className="muted">{t('crew.emptyText')}</p>
        <JoinOrCreate onDone={load} />
      </div>
    );

  return (
    <div className="page">
      {crews.map((c) => (
        <CrewSection key={c.id} crew={c} onLeft={load} />
      ))}
      <ErrorNote>{error}</ErrorNote>
      {showJoin ? (
        <JoinOrCreate
          onDone={() => {
            setShowJoin(false);
            load();
          }}
        />
      ) : (
        <button className="btn text" style={{ alignSelf: 'flex-start' }} onClick={() => setShowJoin(true)}>
          <Icon name="plus" size={18} />
          {t('crew.another')}
        </button>
      )}
    </div>
  );
}

function CrewSection({ crew: c, onLeft }: { crew: Crew; onLeft: () => void }) {
  const { t } = useT();
  const { user } = useAuth();
  const { presence, connected } = useLive();
  const toast = useToast();
  const ask = useConfirm();

  const live = c.members.filter((m) => presence[m.id] && m.id !== user?.id);
  const idle = c.members.filter((m) => !presence[m.id] && m.id !== user?.id);

  async function share() {
    const text = t('crew.shareText', c.name, c.inviteCode);
    if (navigator.share) {
      await navigator.share({ text, url: `${location.origin}/signup?code=${c.inviteCode}` }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(c.inviteCode).catch(() => {});
      toast({ text: t('crew.codeCopied') });
    }
  }

  async function leave() {
    if (!(await ask({ message: t('crew.confirmLeave', c.name), action: t('dialog.leave') }))) return;
    await api.leaveCrew(c.id);
    onLeft();
  }

  return (
    <section className="stack" style={{ gap: 14 }}>
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <Title light={t('crew.yourCrew')} bold={c.name} />
        <button className="btn small" onClick={share} aria-label={t('crew.shareCode', c.inviteCode)}>
          <span style={{ letterSpacing: 1.5 }}>{c.inviteCode}</span>
          <Icon name="share" size={16} />
        </button>
      </div>
      <div className="small muted meta" role="status">
        <span className={`dot ${connected ? '' : 'hollow'}`} />
        {connected ? t('crew.liveCount', live.length) : t('crew.connecting')}
      </div>

      {live.map((m, i) => (
        <PartnerCard key={m.id} p={presence[m.id]} tone={i === 0 ? 'dark' : 'soft'} />
      ))}

      <h2 className="section-title">{t('crew.notTraining')}</h2>
      <div className="list">
        {idle.map((m) => (
          <div key={m.id} className="list-row">
            <Avatar name={m.displayName} size="sm" variant="outline" />
            <span className="grow">{m.displayName}</span>
            <span className="small faint">@{m.username}</span>
          </div>
        ))}
        <button className="list-row" onClick={share}>
          <span className="avatar sm dashed">
            <Icon name="plus" size={18} />
          </span>
          <span className="grow muted">{t('crew.invite')}</span>
        </button>
      </div>
      <button className="btn danger" style={{ alignSelf: 'flex-start', padding: 0 }} onClick={leave}>
        {t('crew.leave')}
      </button>
    </section>
  );
}

function JoinOrCreate({ onDone }: { onDone: () => void }) {
  const { t } = useT();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function wrap(e: FormEvent, fn: () => Promise<unknown>) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await fn();
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form className="stack" onSubmit={(e) => wrap(e, () => api.joinCrew(code))}>
        <label className="field">
          {t('crew.haveCode')}
          <input
            className="code-input"
            value={code}
            maxLength={6}
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          />
        </label>
        <button className="btn primary block" disabled={busy || code.length !== 6}>
          {t('crew.join')}
        </button>
      </form>
      <ErrorNote>{error}</ErrorNote>
      <div className="or">{t('crew.or')}</div>
      <form className="stack" onSubmit={(e) => wrap(e, () => api.createCrew(name))}>
        <label className="field">
          {t('crew.newName')}
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('crew.newNamePlaceholder')} />
        </label>
        <button className="btn block" disabled={busy || !name.trim()}>
          <Icon name="users-plus" size={20} />
          {t('crew.create')}
        </button>
      </form>
    </>
  );
}
