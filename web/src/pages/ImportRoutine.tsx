import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useT } from '../i18n';
import Icon from '../components/Icon';
import { BackButton, ErrorNote, Title } from '../components/ui';

/** Paste a routine written as text; it opens in the editor, unsaved, to check and save. */
export default function ImportRoutine() {
  const { t } = useT();
  const nav = useNavigate();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const draft = await api.importRoutine(text);
      nav('/routines/new', { state: { draft } });
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form className="page" onSubmit={submit}>
      <div className="top-bar">
        <BackButton to="/routines" />
      </div>
      <Title light={t('import.title1')} bold={t('import.title2')} />
      <p className="small muted" style={{ margin: 0 }}>
        {t('import.hint')}
      </p>
      <label className="field">
        <span className="sr-only">{t('import.label')}</span>
        <textarea
          className="soft"
          rows={12}
          maxLength={8000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('import.placeholder')}
          required
        />
      </label>
      <ErrorNote>{error}</ErrorNote>
      <button className="btn primary block" disabled={busy || !text.trim()}>
        {busy ? t('import.reading') : t('import.read')}
        {!busy && <Icon name="arrow-right" size={20} />}
      </button>
      <p className="tiny muted" style={{ margin: 0, textAlign: 'center' }}>
        {t('import.privacy')}
      </p>
    </form>
  );
}
