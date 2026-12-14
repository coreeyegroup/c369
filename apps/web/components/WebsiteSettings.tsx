'use client';
/**
 * Website settings form (0.9.0, DEC-19): one row per setting with its current value, an input and a reason.
 * Featured tours are typed as web addresses, one per line, in order; the tours on sale are listed to copy from.
 * Must never: save without a reason, or send a value of the wrong kind (the API checks again).
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { SITE_SETTING_KEYS, SITE_SETTING_LABELS, type SiteSettingKey, type SiteSettings } from '@c369/contracts';
import { api, message } from './api';

const LONG: SiteSettingKey[] = ['intro', 'address', 'featured_tours'];

export function WebsiteSettings({ site, onSale }: { site: SiteSettings; onSale: { code: string; title: string }[] }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  const shown = (k: SiteSettingKey) => {
    const v = site[k];
    if (Array.isArray(v)) return v.length ? v.join(', ') : 'Automatic: the tours departing soonest';
    return v === '' ? 'Not shown' : String(v);
  };

  function save(k: SiteSettingKey) {
    return async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const raw = String(f.get('value') ?? '');
      const value = k === 'featured_count' ? Number(raw) : k === 'featured_tours' ? raw.split(/[\n,]/).map((x) => x.trim().toLowerCase()).filter(Boolean) : raw;
      setBusy(true);
      setError('');
      setDone('');
      const r = await api('PUT', '/api/admin/site-settings', { key: k, value, reason: f.get('reason') });
      setBusy(false);
      if (!r.ok) return setError(`${SITE_SETTING_LABELS[k]}: ${message(r)}`);
      setDone(`${SITE_SETTING_LABELS[k]} saved.`);
      router.refresh();
    };
  }

  return (
    <div className="manager">
      <div aria-live="polite">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {done && (
          <p role="status" className="banner success">
            {done}
          </p>
        )}
      </div>
      <ul className="settings-list">
        {SITE_SETTING_KEYS.map((k) => (
          <li key={k} className="panel">
            <form className="form" onSubmit={save(k)} aria-label={SITE_SETTING_LABELS[k]}>
              <label>
                {SITE_SETTING_LABELS[k]}
                {k === 'featured_count' ? (
                  <input name="value" type="number" min={0} max={24} defaultValue={site[k]} className="tiny" />
                ) : LONG.includes(k) ? (
                  <textarea name="value" rows={3} defaultValue={Array.isArray(site[k]) ? (site[k] as string[]).join('\n') : String(site[k])} />
                ) : (
                  <input name="value" type={k === 'contact_email' ? 'email' : 'text'} defaultValue={String(site[k])} />
                )}
              </label>
              <p className="note">Now: {shown(k)}</p>
              {k === 'featured_tours' && onSale.length > 0 && <p className="note">On sale: {onSale.map((t) => `${t.code} (${t.title})`).join(' · ')}</p>}
              <div className="row-actions">
                <input name="reason" required minLength={3} placeholder="Reason for the change" aria-label={`Reason for ${SITE_SETTING_LABELS[k]}`} />
                <button type="submit" className="small" disabled={busy}>
                  Save
                </button>
              </div>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
