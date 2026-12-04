import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, type RoutineSummary } from '../api';
import { useLive } from '../state';
import { useT } from '../i18n';
import Icon from '../components/Icon';
import { Avatar, Chev, ErrorNote, Loading, Title } from '../components/ui';

export default function RoutinesPage() {
  const { t } = useT();
  const nav = useNavigate();
  const [list, setList] = useState<RoutineSummary[] | null>(null);
  const [error, setError] = useState('');
  const { crewVersion } = useLive();

  useEffect(() => {
    api.routines().then(setList, (e) => setError(e.message));
  }, [crewVersion]);

  async function copy(r: RoutineSummary) {
    try {
      const c = await api.copyRoutine(r.id);
      nav(`/routines/${c.id}`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const mine = list?.filter((r) => r.isOwner) ?? [];
  const shared = list?.filter((r) => !r.isOwner) ?? [];

  return (
    <div className="page">
      <div className="row between" style={{ alignItems: 'flex-start' }}>
        <Title light={t('routines.title1')} bold={t('routines.title2')} />
        <Link to="/routines/new" className="icon-btn filled" aria-label={t('routines.new')}>
          <Icon name="plus" size={22} />
        </Link>
      </div>
      <Link to="/routines/import" className="link-btn" style={{ alignSelf: 'flex-start' }}>
        {t('routines.import')}
      </Link>
      <ErrorNote>{error}</ErrorNote>

      {!list ? (
        <Loading />
      ) : (
        <>
          {mine.length === 0 && (
            <div className="empty">
              <span>{shared.length > 0 ? t('routines.emptyWithShared') : t('routines.empty')}</span>
              <Link to="/routines/new" className="btn primary">
                <Icon name="plus" size={20} />
                {t('routines.createFirst')}
              </Link>
            </div>
          )}
          {mine.map((r) => (
            <Link key={r.id} to={`/routines/${r.id}`} className="card row" style={{ padding: '16px 18px' }}>
              <div className="grow">
                <div className="slab" style={{ fontSize: 19, fontWeight: 500 }}>
                  {r.name}
                </div>
                <div className="small muted meta">
                  <Icon name={r.crewName ? 'users' : 'lock'} size={14} />
                  {r.crewName ? t('routines.sharedWith', r.crewName) : t('routines.private')} ·{' '}
                  {t('common.days', r.dayCount)}
                </div>
              </div>
              <Chev />
            </Link>
          ))}

          {shared.length > 0 && (
            <>
              <h2 className="section-title">{t('routines.sharedWithMe')}</h2>
              <div className="list">
                {shared.map((r) => (
                  <div key={r.id} className="list-row">
                    <Link to={`/routines/${r.id}`} className="row grow" style={{ textDecoration: 'none' }}>
                      <Avatar name={r.ownerName} size="sm" variant="soft" />
                      <div className="grow">
                        <div className="strong ellipsis">{r.name}</div>
                        <div className="small muted">
                          {t('routines.by', r.ownerName)} · {t('common.days', r.dayCount)}
                        </div>
                      </div>
                    </Link>
                    <button className="btn small" onClick={() => copy(r)}>
                      <Icon name="copy" size={16} />
                      {t('routines.copy')}
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
