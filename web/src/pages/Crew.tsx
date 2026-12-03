import { useEffect, useState, type FormEvent } from 'react';
import { api, type Crew } from '../api';
import { useAuth, useLive } from '../state';
import PartnerCard from '../components/PartnerCard';
import { disablePush, enablePush, pushState, type PushState } from '../push';

export default function CrewPage() {
  const { user, signOut } = useAuth();
  const { presence, connected, crewVersion } = useLive();
  const [crews, setCrews] = useState<Crew[] | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState<number | null>(null);

  const load = () => api.crews().then(setCrews);
  useEffect(() => {
    load();
  }, [crewVersion]);

  async function wrap(e: FormEvent, fn: () => Promise<unknown>) {
    e.preventDefault();
    setError('');
    try {
      await fn();
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function share(c: Crew) {
    const text = `Join my crew “${c.name}” on Gym Buddy with code ${c.inviteCode}`;
    if (navigator.share) {
      await navigator.share({ text, url: location.origin }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(c.inviteCode);
      setCopied(c.id);
      setTimeout(() => setCopied(null), 1500);
    }
  }

  async function leave(c: Crew) {
    if (!confirm(`Leave “${c.name}”? Routines you shared with it become private.`)) return;
    await api.leaveCrew(c.id);
    load();
  }

  return (
    <>
      <header className="row between">
        <h1>Crew</h1>
        <span className={`small ${connected ? 'accent' : 'muted'}`}>{connected ? '● live' : '○ offline'}</span>
      </header>

      {crews?.length === 0 && (
        <div className="card muted">
          A crew is your group of training partners. Create one and share the code, or join with a partner’s code.
          Everyone in the crew sees which exercise and machine you’re on while you train.
        </div>
      )}

      {crews?.map((c) => {
        const live = c.members.filter((m) => presence[m.id] && m.id !== user?.id);
        return (
          <section key={c.id} className="card stack">
            <div className="row between">
              <h3>{c.name}</h3>
              <button className="btn" onClick={() => share(c)}>
                {copied === c.id ? (
                  'Copied!'
                ) : (
                  <>
                    Code <strong className="mono">{c.inviteCode}</strong> ⤴
                  </>
                )}
              </button>
            </div>
            <div className="members">
              {c.members.map((m) => (
                <span key={m.id} className={`chip ${presence[m.id] ? 'live' : ''}`}>
                  {presence[m.id] && <span className="dot" />} {m.displayName}
                  {m.id === user?.id ? ' (you)' : ''}
                </span>
              ))}
            </div>
            {live.map((m) => (
              <PartnerCard key={m.id} p={presence[m.id]} />
            ))}
            {live.length === 0 && <p className="muted small">Nobody else is training right now.</p>}
            <button className="btn ghost danger small" onClick={() => leave(c)}>
              Leave crew
            </button>
          </section>
        );
      })}

      {error && <p className="error">{error}</p>}
      <form className="card row gap" onSubmit={(e) => wrap(e, () => api.joinCrew(code).then(() => setCode('')))}>
        <input
          className="grow mono"
          placeholder="Invite code"
          value={code}
          maxLength={6}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
        <button className="btn primary" disabled={code.length !== 6}>
          Join
        </button>
      </form>
      <form className="card row gap" onSubmit={(e) => wrap(e, () => api.createCrew(name).then(() => setName('')))}>
        <input className="grow" placeholder="New crew name" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn" disabled={!name.trim()}>
          Create
        </button>
      </form>

      <h2>Settings</h2>
      <RestAlerts />
      <div className="card row between">
        <span className="muted small">
          Signed in as <strong>{user?.displayName}</strong> (@{user?.username})
        </span>
        <button
          className="btn ghost small"
          onClick={async () => {
            // Stop rest alerts to this device once nobody is signed in on it.
            await pushState()
              .then((s) => (s === 'on' ? disablePush() : null))
              .catch(() => {});
            signOut();
          }}
        >
          Log out
        </button>
      </div>
    </>
  );
}

/** Toggle for "rest is over" notifications that work with the phone locked. */
function RestAlerts() {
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
    on: "You'll get a notification when your rest is over, even with the screen locked.",
    off: 'Get a notification when your rest is over, even with the screen locked.',
    denied: 'Notifications are blocked for this site. Allow them in your browser settings.',
    'needs-install': 'On iPhone: tap Share → “Add to Home Screen”, open Gym Buddy from there, then turn this on.',
    unsupported:
      "This browser doesn't support notifications. The timer still beeps and vibrates while the app is open.",
  };

  return (
    <div className="card stack">
      <div className="row between">
        <strong>🔔 Rest alerts</strong>
        {(state === 'on' || state === 'off') && (
          <button className={`btn small ${state === 'on' ? '' : 'primary'}`} disabled={busy} onClick={toggle}>
            {state === 'on' ? 'Turn off' : 'Turn on'}
          </button>
        )}
      </div>
      {state && <span className="muted small">{hint[state]}</span>}
      {error && <p className="error small">{error}</p>}
    </div>
  );
}
