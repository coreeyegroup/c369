'use client';
/**
 * Website settings form (0.9.0, DEC-19): one row per setting with its current value, an input and a reason.
 * Featured tours are typed as web addresses, one per line, in order; the tours on sale are listed to copy from.
 * 0.10.0: legal identity (company, offices, Grievance and Nodal Officers), complaint timers and hidden tours.
 * 0.11.0: home page headline, banner photo, reasons to book, holiday styles, operator credit, who does what, custom trip.
 * 0.14.0: signature effects (globe, constellation, reveal, 3-6-9 emblem, speed) and the meaning of 369.
 * 0.15.0: colour theme, gold arcs, and every text of the Private Travel & Experiences page (icons named per line).
 * 0.16.0: colour mode (light, dark or device), the header mode switch, browse by region and the older home sections.
 * 0.13.0: tour list order, budget choices (typed in rupees, saved in paise), low-seat alert, steps after a request.
 * 0.17.0: reply time, memberships, team, region photos and introductions, travel-style introductions, reviews,
 * search engines, the TCS note, international traveller details and the share tools.
 * 0.18.0: the photo library (its own editor), home page order, banner rotation and film, featured story, globe line,
 * seasonal collections, the shared-by line and the Partner with us page.
 * Must never: save without a reason, or send a value of the wrong kind (the API checks again).
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { HOME_SECTIONS, HOME_SECTION_LABELS, type SitePhoto, COLOR_MODES, COLOR_MODE_LABELS, FX_SPEEDS, FX_SPEED_LABELS, HERO_STYLES, HERO_STYLE_LABELS, HOME_LAYOUTS, HOME_LAYOUT_LABELS, LINE_ICONS, SITE_THEMES, SITE_THEME_LABELS, SELLING_MODEL_LABELS, SITE_SETTING_KEYS, TOUR_SORTS, TOUR_SORT_LABELS, WRITABLE_SELLING_MODELS, SITE_SETTING_LABELS, type SiteSettingKey, type SiteSettings } from '@c369/contracts';
import { api, message } from './api';
import { PhotoLibrary } from './PhotoLibrary';

const LONG: SiteSettingKey[] = ['story_text', 'collections', 'home_order', 'intro', 'address', 'featured_tours', 'hidden_tours', 'registered_office', 'branch_offices', 'registration_numbers', 'trust_points', 'holiday_styles', 'role_company', 'role_operator', 'custom_trip_text', 'budget_steps', 'next_steps', 'brand_meaning', 'private_overview', 'private_philosophy', 'private_values', 'private_capabilities', 'private_privacy', 'private_engagement', 'private_form_intro', 'private_disclaimer', 'memberships', 'team', 'region_photos', 'region_intros', 'style_intros', 'tcs_note', 'reply_promise'];
const NUMBERS: Partial<Record<SiteSettingKey, [number, number]>> = { featured_count: [0, 24], grievance_ack_hours: [1, 168], grievance_resolve_days: [1, 31], low_seats_alert: [0, 50], share_window_days: [1, 90] };
/** Money lists typed in whole rupees, one per line, and saved in paise. */
const RUPEE_LISTS: SiteSettingKey[] = ['budget_steps'];
/** Lists of tour web addresses (lower case, one per line or comma) and lists of texts (one per line, case kept). */
const LISTS: SiteSettingKey[] = ['featured_tours', 'hidden_tours'];
const TEXT_LISTS: SiteSettingKey[] = ['collections', 'home_order', 'trust_points', 'holiday_styles', 'role_company', 'role_operator', 'next_steps', 'brand_meaning', 'private_overview', 'private_values', 'private_capabilities', 'private_privacy', 'private_engagement', 'memberships', 'team', 'region_photos', 'region_intros', 'style_intros'];
/** Lists whose lines may start with an icon name ("lock | Discretion"). */
const ICON_LISTS: SiteSettingKey[] = ['trust_points', 'private_values', 'private_capabilities'];
const BOOLEANS: SiteSettingKey[] = ['member_program_page', 'travel_partners_page', 'home_wide_open', 'hero_rotate', 'shared_by_line', 'partner_page', 'show_operator', 'fx_globe', 'fx_field', 'fx_reveal', 'fx_motif', 'fx_arcs', 'private_enabled', 'private_home', 'mode_toggle', 'home_regions', 'home_meaning', 'home_passed', 'home_roles', 'home_how', 'reviews_enabled', 'search_indexing', 'international_details', 'share_tools'];
const EMAILS: SiteSettingKey[] = ['contact_email', 'grievance_officer_email', 'nodal_officer_email'];

export function WebsiteSettings({ site, onSale }: { site: SiteSettings; onSale: { code: string; title: string }[] }) {
  const router = useRouter();
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  const shown = (k: SiteSettingKey) => {
    const v = site[k];
    if (typeof v === 'boolean') return v ? 'Yes' : 'No';
    if (RUPEE_LISTS.includes(k)) return (v as number[]).length ? (v as number[]).map((p) => `₹${(p / 100).toLocaleString('en-IN')}`).join(', ') : 'None (hidden)';
    if (k === 'site_theme') return SITE_THEME_LABELS[v as keyof typeof SITE_THEME_LABELS] ?? String(v);
    if (k === 'color_mode') return COLOR_MODE_LABELS[v as keyof typeof COLOR_MODE_LABELS] ?? String(v);
    if (k === 'private_photo' && v === '') return 'None: a drawn backdrop';
    if (k === 'hero_style') return HERO_STYLE_LABELS[v as keyof typeof HERO_STYLE_LABELS] ?? String(v);
    if (k === 'home_layout') return HOME_LAYOUT_LABELS[v as keyof typeof HOME_LAYOUT_LABELS] ?? String(v);
    if (k === 'fx_speed') return FX_SPEED_LABELS[v as keyof typeof FX_SPEED_LABELS] ?? String(v);
    if (k === 'tour_sort_default') return TOUR_SORT_LABELS[v as keyof typeof TOUR_SORT_LABELS] ?? String(v);
    if (k === 'low_seats_alert' && v === 0) return 'Never shown';
    if (k === 'site_photos') return `${(v as SitePhoto[]).length} photos`;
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
          : RUPEE_LISTS.includes(k)
            ? raw.split(/[\n,]/).map((x) => x.replace(/[^\d]/g, '')).filter(Boolean).map((x) => Number(x) * 100)
          : LISTS.includes(k)
            ? raw.split(/[\n,]/).map((x) => x.trim().toLowerCase()).filter(Boolean)
            : TEXT_LISTS.includes(k)
              ? raw.split('\n').map((x) => x.trim()).filter(Boolean)
              : k === 'private_photo'
                ? (raw.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0].toLowerCase() ?? raw.trim())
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
        {SITE_SETTING_KEYS.map((k) => k === 'site_photos' ? (
          <li key={k} className="panel">
            <PhotoLibrary initial={site.site_photos} />
          </li>
        ) : (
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
                ) : k === 'site_theme' ? (
                  <select name="value" defaultValue={String(site[k])}>
                    {SITE_THEMES.map((m) => (
                      <option key={m} value={m}>
                        {SITE_THEME_LABELS[m]}
                      </option>
                    ))}
                  </select>
                ) : k === 'color_mode' ? (
                  <select name="value" defaultValue={String(site[k])}>
                    {COLOR_MODES.map((m) => (
                      <option key={m} value={m}>
                        {COLOR_MODE_LABELS[m]}
                      </option>
                    ))}
                  </select>
                ) : k === 'home_layout' ? (
                  <select name="value" defaultValue={String(site[k])}>
                    {HOME_LAYOUTS.map((m) => (
                      <option key={m} value={m}>
                        {HOME_LAYOUT_LABELS[m]}
                      </option>
                    ))}
                  </select>
                ) : k === 'hero_style' ? (
                  <select name="value" defaultValue={String(site[k])}>
                    {HERO_STYLES.map((m) => (
                      <option key={m} value={m}>
                        {HERO_STYLE_LABELS[m]}
                      </option>
                    ))}
                  </select>
                ) : k === 'fx_speed' ? (
                  <select name="value" defaultValue={String(site[k])}>
                    {FX_SPEEDS.map((m) => (
                      <option key={m} value={m}>
                        {FX_SPEED_LABELS[m]}
                      </option>
                    ))}
                  </select>
                ) : k === 'tour_sort_default' ? (
                  <select name="value" defaultValue={String(site[k])}>
                    {TOUR_SORTS.map((m) => (
                      <option key={m} value={m}>
                        {TOUR_SORT_LABELS[m]}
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
                  <textarea name="value" rows={3} defaultValue={RUPEE_LISTS.includes(k) ? (site[k] as number[]).map((p) => String(p / 100)).join('\n') : Array.isArray(site[k]) ? (site[k] as string[]).join('\n') : String(site[k])} />
                ) : (
                  <input name="value" type={EMAILS.includes(k) ? 'email' : 'text'} defaultValue={String(site[k])} />
                )}
              </label>
              <p className="note">Now: {shown(k)}</p>
              {ICON_LISTS.includes(k) && <p className="note">Icons you can name at the start of a line: {LINE_ICONS.join(', ')}. Lines without one get an icon by position.</p>}
              {k === 'private_photo' && <p className="note">Upload the photo on any tour (Tours, Photos), then paste its image address here (right-click the photo, Copy image address) or its id. Leave empty for the drawn backdrop.</p>}
              {k === 'home_order' && <p className="note">One per line, in order: {HOME_SECTIONS.map((x) => `${x} (${HOME_SECTION_LABELS[x]})`).join(' · ')}. Leave a section out to hide it.</p>}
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
