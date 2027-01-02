'use client';
/**
 * Finance settings (0.29.0, DEC-40): each with its reason, changed by the Owner or a Developer and kept in the audit log.
 * Must never: suggest a tax rate (the CA decides), or save without a reason.
 * Consumers: FinanceDesk.
 */
import { useState } from 'react';
import { FINANCE_SETTING_KEYS, FINANCE_SETTING_LABELS, rupees, type FinanceSettingKey, type FinanceSettings } from '@c369/contracts';
import { hundredths, plain } from '../../lib/plan-draft';
import { NoteAction } from '../DeskTools';
import { API, type FinanceProps } from './props';

const MONEY: FinanceSettingKey[] = ['payout_min_paise', 'withholding_member_bps', 'withholding_freelancer_bps'];
const words = (key: FinanceSettingKey, v: FinanceSettings[FinanceSettingKey]) =>
  v === null ? 'not decided' : v === '' ? 'none' : typeof v === 'boolean' ? (v ? 'on' : 'off') : key === 'payout_min_paise' ? rupees(Number(v)) : key.startsWith('withholding') ? `${plain(Number(v))}%` : String(v);

export function SettingsPanel({ settings, can, run, busy }: FinanceProps & { settings: FinanceSettings }) {
  const [error, setError] = useState('');
  const edit = can.includes('system.settings.configure');
  function save(key: FinanceSettingKey, f: FormData) {
    const text = String(f.get('value') ?? '').trim();
    const was = settings[key];
    const value = typeof was === 'boolean' ? !was : key === 'alert_email' ? text : MONEY.includes(key) ? (text === '' && key !== 'payout_min_paise' ? null : hundredths(text)) : /^\d+$/.test(text) ? Number(text) : undefined;
    if (value === undefined || (value === null && text !== '')) return setError(`${FINANCE_SETTING_LABELS[key]}: enter a number.`);
    setError('');
    void run('PUT', `${API}/settings`, { key, value, reason: f.get('note') }, 'Saved.');
  }
  return (
    <section aria-label="Finance settings">
      <h2>Settings</h2>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <ul className="plain fin-settings">
        {FINANCE_SETTING_KEYS.map((key) => {
          const v = settings[key];
          return (
            <li key={key} data-testid={`setting-${key}`}>
              <p>
                {FINANCE_SETTING_LABELS[key]}: <strong>{words(key, v)}</strong>
              </p>
              {edit && (
                <NoteAction
                  label={typeof v === 'boolean' ? (v ? 'Turn off' : 'Turn on') : 'Save'}
                  busy={busy}
                  onSend={(_note, f) => save(key, f)}
                  extra={typeof v === 'boolean' ? undefined : <input name="value" key={String(v)} defaultValue={v === null ? '' : MONEY.includes(key) ? plain(Number(v)) : String(v)} aria-label={FINANCE_SETTING_LABELS[key]} className={key === 'alert_email' ? undefined : 'tiny'} />}
                />
              )}
            </li>
          );
        })}
      </ul>
      {!edit && <p className="hint">The Owner changes these.</p>}
    </section>
  );
}
