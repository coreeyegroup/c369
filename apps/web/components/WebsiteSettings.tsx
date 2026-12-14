'use client';
/**
 * Website settings form (0.9.0, DEC-19): one row per setting with its current value, an input and a reason.
 * Featured tours are typed as web addresses, one per line, in order; the tours on sale are listed to copy from.
 * 0.10.0: legal identity (company, offices, Grievance and Nodal Officers), complaint timers and hidden tours.
 * 0.11.0: home page headline, banner photo, reasons to book, holiday styles, operator credit, who does what, custom trip.
 * Must never: save without a reason, or send a value of the wrong kind (the API checks again).
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { SELLING_MODEL_LABELS, SITE_SETTING_KEYS, WRITABLE_SELLING_MODELS, SITE_SETTING_LABELS, type SiteSettingKey, type SiteSettings } from '@c369/contracts';
import { api, message } from './api';

const LONG: SiteSettingKey[] = ['intro', 'address', 'featured_tours', 'hidden_tours', 'registered_office', 'branch_offices', 'registration_numbers', 'trust_points', 'holiday_styles', 'role_company', 'role_operator', 'custom_trip_text'];
const NUMBERS: Partial<Record<SiteSettingKey, [number, number]>> = { featured_count: [0, 24], grievance_ack_hours: [1, 168], grievance_resolve_days: [1, 31] };
/** Lists of tour web addresses (lower case, one per line or comma) and lists of texts (one per line, case kept). */
const LISTS: SiteSettingKey[] = ['featured_tours', 'hidden_tours'];
const TEXT_LISTS: SiteSettingKey[] = ['trust_points', 'holiday_styles', 'role_company', 'role_operator'];
const BOOLEANS: SiteSettingKey[] = ['show_operator'];
const EMAILS: SiteSettingKey[] = ['contact_email', 'grievance_officer_email', 'nodal_officer_email'];

export function WebsiteSettings({ site, onSale }: { site: SiteSettings; onSale: { code: string; title: string }[] }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  const shown = (k: SiteSettingKey) => {
    const v = site[k];
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    if (Array.isArray(v)) return v.length ? v.join(TEXT_LISTS.includes(k) ? ' · ' : ', ') : k === 'featured_tours' ? 'Automatic: the tours departing soonest' : 'None (hidden)';
    if (k === 'hero_tour' && v === '') return 'Automatic: the first featured tour with a photo';
    if (k === 'default_selling_model') return SELLING_MODEL_LABELS[v as keyof typeof SELLING_MODEL_LABELS] ?? String(v);
    return v === '' ? 'Not shown' : String(v);
  };

  function save(k: SiteSettingKey) {
    return async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const raw = String(f.get('value') ?? '');
      const value = NUMBERS[k]
        ? Number(raw)
        : BOOLEANS.includes(k)
          ? raw === 'yes'
          : LISTS.includes(k)
            ? raw.split(/[\n,]/).map((x) => x.trim().toLowerCase()).filter(Boolean)
            : TEXT_LISTS.includes(k)
              ? raw.split('\n').map((x) => x.trim()).filter(Boolean)
              : raw;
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
                {k === 'default_selling_model' ? (
                  <select name="value" defaultValue={String(site[k])}>
                    {WRITABLE_SELLING_MODELS.map((m) => (
                      <option key={m} value={m}>
                        {SELLING_MODEL_LABELS[m]}
                      </option>
                    ))}
                  </select>
                ) : BOOLEANS.includes(k) ? (
                  <select name="value" defaultValue={site[k] ? 'yes' : 'no'}>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                ) : NUMBERS[k] ? (
                  <input name="value" type="number" min={NUMBERS[k]![0]} max={NUMBERS[k]![1]} defaultValue={String(site[k])} className="tiny" />
                ) : LONG.includes(k) ? (
                  <textarea name="value" rows={3} defaultValue={Array.isArray(site[k]) ? (site[k] as string[]).join('\n') : String(site[k])} />
                ) : (
                  <input name="value" type={EMAILS.includes(k) ? 'email' : 'text'} defaultValue={String(site[k])} />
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
