'use client';
/**
 * The plan editor and its preview (0.28.0, DEC-39, build plan Phase 5 "depth editor"): every setting of a plan version in
 * one form, the same plan read back in sentences with warnings, and a preview on a described sale or a real booking.
 * A preview saves nothing but itself; the exact settings must be previewed once before they can be submitted.
 * Must never: show an example figure as an approved rate, or pay or promise anything.
 * Consumers: PlansPanel.
 */
import { useState, type FormEvent } from 'react';
import { AWARD_BASE_WORDS, DEPTH_METHOD_WORDS, MAX_DEPTH, depthWords, describePlan, planWarnings, rupees, type PlanConfig, type PlanResult, type Simulation } from '@c369/contracts';
import { api, message } from '../api';
import { hundredths, toConfig, toDraft, type DraftRow, type PlanDraft } from '../../lib/plan-draft';

export function PlanWords({ config }: { config: PlanConfig }) {
  const warn = planWarnings(config);
  return (
    <>
      <ul className="plain-words">
        {describePlan(config).map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {warn.length > 0 && (
        <ul className="cc-warn" aria-label="Points to check">
          {warn.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </>
  );
}

export function PlanEditor({ start, button, busy, onSave }: { start: PlanConfig; button: string; busy: boolean; onSave: (config: PlanConfig, note: string) => void }) {
  const [d, setD] = useState<PlanDraft>(() => toDraft(start));
  const [note, setNote] = useState('');
  const set = (p: Partial<PlanDraft>) => setD((x) => ({ ...x, ...p }));
  const row = (depth: number, p: Partial<DraftRow>) => setD((x) => ({ ...x, rows: x.rows.map((r) => (r.depth === depth ? { ...r, ...p } : r)) }));
  const { config, errors } = toConfig(d);
  const sunflower = d.family === 'sunflower';
  const next = d.rows.length ? Math.max(...d.rows.map((r) => r.depth)) + 1 : 0;
  return (
    <form
      className="cc-editor"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        if (config) onSave(config, note);
      }}
    >
      <p className="hint">Depth 0 is the Member who made the sale. Depth 1 introduced them, and so on. “Contribution” is what the company keeps from a sale after its recorded costs.</p>
      <div className="table-scroll">
        <table className="accounts cc-depths" aria-label="Depths">
          <thead>
            <tr>
              <th scope="col">Depth</th>
              <th scope="col">Paid</th>
              <th scope="col">How</th>
              <th scope="col">Rate or amount</th>
              <th scope="col">Most per booking (₹)</th>
              <th scope="col">Own sales needed</th>
              <th scope="col">Order</th>
            </tr>
          </thead>
          <tbody>
            {d.rows.map((r) => (
              <tr key={r.depth} className={r.enabled ? undefined : 'off'}>
                <th scope="row">
                  {r.depth}
                  <small>{depthWords(r.depth)}</small>
                </th>
                <td>
                  <input type="checkbox" checked={r.enabled} onChange={(e) => row(r.depth, { enabled: e.target.checked })} aria-label={`Pay depth ${r.depth}`} />
                </td>
                <td>
                  <select value={r.method} onChange={(e) => row(r.depth, { method: e.target.value as DraftRow['method'] })} aria-label={`How depth ${r.depth} is paid`}>
                    {Object.entries(DEPTH_METHOD_WORDS).map(([k, w]) => (k === 'tier' && r.depth !== 0 ? null : <option key={k} value={k}>{w}</option>))}
                  </select>
                </td>
                <td className="cc-rate">
                  {r.method === 'tier' ? (
                    <small>See the tiers below</small>
                  ) : (
                    <>
                      <input className="tiny" inputMode="decimal" value={r.value} onChange={(e) => row(r.depth, { value: e.target.value })} aria-label={`Depth ${r.depth} ${r.method === 'percent' ? 'rate in %' : 'amount in ₹'}`} /> {r.method === 'percent' ? '% of ' : '₹'}
                    </>
                  )}
                  {r.method === 'percent' && (
                    <select value={r.base} onChange={(e) => row(r.depth, { base: e.target.value as DraftRow['base'] })} aria-label={`Depth ${r.depth} worked out on`}>
                      {Object.entries(AWARD_BASE_WORDS).map(([k, w]) => (
                        <option key={k} value={k}>{w}</option>
                      ))}
                    </select>
                  )}
                </td>
                <td>
                  <input className="tiny" inputMode="decimal" placeholder="No limit" value={r.limit} onChange={(e) => row(r.depth, { limit: e.target.value })} aria-label={`Depth ${r.depth} most per booking`} />
                </td>
                <td>
                  <input className="tiny" inputMode="numeric" value={r.minOwnSales} onChange={(e) => row(r.depth, { minOwnSales: e.target.value })} aria-label={`Depth ${r.depth} own sales needed`} />
                </td>
                <td>
                  <input className="tiny" inputMode="numeric" value={r.priority} onChange={(e) => row(r.depth, { priority: e.target.value })} aria-label={`Depth ${r.depth} order`} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sunflower && (
        <p className="row-actions">
          {next <= MAX_DEPTH && (
            <button type="button" className="small secondary" onClick={() => set({ rows: [...d.rows, { depth: next, enabled: false, method: 'percent', value: '', base: 'contribution', limit: '', minOwnSales: '0', priority: String(next + 1) }] })}>
              Add depth {next}
            </button>
          )}
          {d.rows.length > 1 && (
            <button type="button" className="small secondary" onClick={() => set({ rows: d.rows.slice(0, -1) })}>
              Remove depth {next - 1}
            </button>
          )}
        </p>
      )}
      {d.rows.some((r) => r.method === 'tier') && (
        <fieldset>
          <legend>Monthly tiers: the rate grows with the contribution from the Member&apos;s own eligible sales in the month</legend>
          <label>
            How the rate applies
            <select value={d.tierMode} onChange={(e) => set({ tierMode: e.target.value as PlanDraft['tierMode'] })}>
              <option value="marginal">Each rate to its own part</option>
              <option value="whole">The rate reached to the whole sale</option>
            </select>
          </label>
          {d.bands.map((b, i) => (
            <div key={i} className="row-actions">
              <label>
                From (₹)
                <input className="tiny" inputMode="decimal" value={b.from} onChange={(e) => set({ bands: d.bands.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)) })} />
              </label>
              <label>
                Rate (%)
                <input className="tiny" inputMode="decimal" value={b.rate} onChange={(e) => set({ bands: d.bands.map((x, j) => (j === i ? { ...x, rate: e.target.value } : x)) })} />
              </label>
              {i > 0 && (
                <button type="button" className="link-button" onClick={() => set({ bands: d.bands.filter((_, j) => j !== i) })}>
                  Remove
                </button>
              )}
            </div>
          ))}
          {d.bands.length < 10 && (
            <button type="button" className="small secondary" onClick={() => set({ bands: [...d.bands, { from: '', rate: '' }] })}>
              Add a tier
            </button>
          )}
        </fieldset>
      )}
      <fieldset>
        <legend>Limits on every booking</legend>
        <label>
          All awards together, at most (% of contribution)
          <input inputMode="decimal" value={d.cap} onChange={(e) => set({ cap: e.target.value })} />
        </label>
        <label>
          Company keeps at least (₹)
          <input inputMode="decimal" value={d.floor} onChange={(e) => set({ floor: e.target.value })} />
        </label>
        <label>
          When that is not enough for everyone
          <select value={d.allocation} onChange={(e) => set({ allocation: e.target.value as PlanDraft['allocation'] })}>
            <option value="priority">Pay in order</option>
            <option value="proportional">Reduce all by the same share</option>
          </select>
        </label>
      </fieldset>
      {sunflower && (
        <fieldset>
          <legend>The sponsor line</legend>
          <label>
            Deepest paid step
            <input inputMode="numeric" value={d.maxPaidDepth} onChange={(e) => set({ maxPaidDepth: e.target.value })} />
          </label>
          <label>
            When someone does not qualify
            <select value={d.payoutMode} onChange={(e) => set({ payoutMode: e.target.value as PlanDraft['payoutMode'] })}>
              <option value="strict">Their step pays nobody</option>
              <option value="compressed">The next Member who qualifies takes the step</option>
            </select>
          </label>
          <label>
            Search at most this many steps up
            <input inputMode="numeric" value={d.traversalLimit} onChange={(e) => set({ traversalLimit: e.target.value })} />
          </label>
          <label>
            Sponsor line used
            <select value={d.snapshot} onChange={(e) => set({ snapshot: e.target.value as PlanDraft['snapshot'] })}>
              <option value="booking">As it was at booking</option>
              <option value="eligibility">As it is when the sale becomes eligible</option>
            </select>
          </label>
        </fieldset>
      )}
      <details>
        <summary>More options: monthly limits, own sales and repeat bookings</summary>
        <fieldset>
          <legend>Monthly limits and own sales</legend>
          <label>
            One Member, at most in a month (₹)
            <input inputMode="decimal" placeholder="No limit" value={d.memberMonthCap} onChange={(e) => set({ memberMonthCap: e.target.value })} />
          </label>
          <label>
            The whole plan, at most in a month (₹)
            <input inputMode="decimal" placeholder="No limit" value={d.planMonthCap} onChange={(e) => set({ planMonthCap: e.target.value })} />
          </label>
          <label>
            Own sales are counted over (days)
            <input inputMode="numeric" value={d.ownSalesDays} onChange={(e) => set({ ownSalesDays: e.target.value })} />
          </label>
        </fieldset>
        <fieldset>
          <legend>Repeat booking by a customer the same Member brought before</legend>
          <label className="check">
            <input type="checkbox" checked={d.repeatOn} onChange={(e) => set({ repeatOn: e.target.checked })} /> Pay an extra award
          </label>
          {d.repeatOn && (
            <>
              <label>
                How
                <select value={d.repeat.method} onChange={(e) => set({ repeat: { ...d.repeat, method: e.target.value as 'percent' | 'fixed' } })}>
                  <option value="percent">Percentage</option>
                  <option value="fixed">Fixed amount per booking</option>
                </select>
              </label>
              <label>
                {d.repeat.method === 'percent' ? 'Rate (%)' : 'Amount (₹)'}
                <input inputMode="decimal" value={d.repeat.value} onChange={(e) => set({ repeat: { ...d.repeat, value: e.target.value } })} />
              </label>
              {d.repeat.method === 'percent' && (
                <label>
                  Worked out on
                  <select value={d.repeat.base} onChange={(e) => set({ repeat: { ...d.repeat, base: e.target.value as DraftRow['base'] } })}>
                    {Object.entries(AWARD_BASE_WORDS).map(([k, w]) => (
                      <option key={k} value={k}>{w}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Most per booking (₹)
                <input inputMode="decimal" placeholder="No limit" value={d.repeat.limit} onChange={(e) => set({ repeat: { ...d.repeat, limit: e.target.value } })} />
              </label>
              <label>
                Within (days)
                <input inputMode="numeric" value={d.repeat.withinDays} onChange={(e) => set({ repeat: { ...d.repeat, withinDays: e.target.value } })} />
              </label>
              <label>
                Order
                <input inputMode="numeric" value={d.repeat.priority} onChange={(e) => set({ repeat: { ...d.repeat, priority: e.target.value } })} />
              </label>
            </>
          )}
        </fieldset>
      </details>
      <div aria-live="polite">
        {config ? (
          <section aria-label="This plan in words">
            <h4>This plan in words</h4>
            <PlanWords config={config} />
          </section>
        ) : (
          <ul className="error" role="alert">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
      </div>
      {config && <Preview config={config} />}
      <p className="row-actions">
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="What this version is for" aria-label="Note for this version" />
        <button type="submit" className="small" disabled={busy || !config}>
          {button}
        </button>
      </p>
    </form>
  );
}

function ResultTable({ r, title }: { r: PlanResult; title: string }) {
  return (
    <div className="table-scroll">
      <table className="accounts" aria-label={title}>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Award</th>
            <th scope="col">Member</th>
            <th scope="col" className="num">Worked out</th>
            <th scope="col" className="num">Awarded</th>
            <th scope="col">Why</th>
          </tr>
        </thead>
        <tbody>
          {r.lines.map((l, i) => (
            <tr key={i}>
              <td>{l.component === 'repeat' ? 'Repeat booking' : `Depth ${l.slot}`}</td>
              <td>{l.memberName ?? 'Nobody'}</td>
              <td className="num">{rupees(l.raw)}</td>
              <td className="num">{rupees(l.paid)}</td>
              <td>
                <small>{[l.rule, l.reason].filter(Boolean).join(' · ')}</small>
              </td>
            </tr>
          ))}
          <tr className="total">
            <th scope="row" colSpan={3}>
              All awards (budget {rupees(r.budget)} of {rupees(r.contribution)} contribution)
            </th>
            <td className="num">{rupees(r.total)}</td>
            <td>
              <small>The company keeps {rupees(r.companyKeeps)}.{r.note ? ` ${r.note}` : ''}</small>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
export { ResultTable };

/** Runs the plan on one sale. Uses buttons, not a form, because it also sits inside the editor's form. */
export function Preview({ config, versionId, onDone }: { config: PlanConfig; versionId?: string; onDone?: () => void }) {
  const [by, setBy] = useState<'case' | 'booking'>('case');
  const [v, setV] = useState({ sale: '30000', contribution: '5000', travellers: '2', before: '0', reference: '', refund: false, sale2: '24000', contribution2: '4000', travellers2: '2', repeat: false });
  const people = Math.min(Math.max(config.maxPaidDepth, config.payoutMode === 'compressed' ? config.maxPaidDepth + 2 : config.maxPaidDepth), 12) + 1;
  const [out, setOut] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [res, setRes] = useState<{ sim: Simulation; of: string } | null>(null);
  const key = JSON.stringify(config);
  const field = (k: 'sale' | 'contribution' | 'travellers' | 'before' | 'sale2' | 'contribution2' | 'travellers2', label: string) => (
    <label>
      {label}
      <input className="tiny" inputMode="decimal" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
    </label>
  );
  async function go() {
    const n = { sale: hundredths(v.sale), contribution: hundredths(v.contribution, true), before: hundredths(v.before), sale2: hundredths(v.sale2), contribution2: hundredths(v.contribution2, true) };
    const t = [Number(v.travellers), Number(v.travellers2)];
    if ((by === 'case' && (n.sale === null || n.contribution === null || n.before === null)) || (v.refund && (n.sale2 === null || n.contribution2 === null)) || !t.every(Number.isInteger)) return setError('Enter the sale in numbers.');
    setBusy(true);
    setError('');
    const r = await api('POST', '/api/admin/commission/simulate', {
      ...(versionId ? { versionId } : { config }),
      ...(by === 'booking'
        ? { bookingReference: v.reference }
        : { case: { saleValue: n.sale, contribution: n.contribution, travellers: t[0], volumeBefore: n.before, repeat: v.repeat, members: Array.from({ length: people }, (_, i) => ({ name: i === 0 ? 'Seller' : `Sponsor ${i}`, eligible: !out[i], ownSales: 1000 })) } }),
      ...(v.refund ? { afterRefund: { saleValue: n.sale2, contribution: n.contribution2, travellers: t[1] } } : {}),
    });
    setBusy(false);
    if (!r.ok) return setError(message(r));
    setRes({ sim: r.data, of: key });
    onDone?.();
  }
  return (
    <section className="cc-preview" aria-label="Preview">
      <h4>Preview</h4>
      <p className="hint">See what this plan would award on one sale. Nothing is awarded or owed by a preview.</p>
      <div className="row-actions">
        <label className="check">
          <input type="radio" checked={by === 'case'} onChange={() => setBy('case')} /> Describe a sale
        </label>
        <label className="check">
          <input type="radio" checked={by === 'booking'} onChange={() => setBy('booking')} /> Use a real booking
        </label>
      </div>
      {by === 'case' ? (
        <>
          <div className="row-actions">
            {field('sale', 'Sale value (₹)')}
            {field('contribution', 'Contribution (₹)')}
            {field('travellers', 'Travellers')}
            {config.tier && field('before', 'Contribution from own sales earlier this month (₹)')}
            {config.repeat && (
              <label className="check">
                <input type="checkbox" checked={v.repeat} onChange={(e) => setV({ ...v, repeat: e.target.checked })} /> Repeat booking
              </label>
            )}
          </div>
          <div className="row-actions" role="group" aria-label="Who qualifies">
            <small>Qualifies:</small>
            {Array.from({ length: people }, (_, i) => (
              <label key={i} className="check">
                <input type="checkbox" checked={!out[i]} onChange={(e) => setOut({ ...out, [i]: !e.target.checked })} /> {i === 0 ? 'Seller' : `Sponsor ${i}`}
              </label>
            ))}
          </div>
        </>
      ) : (
        <label>
          Booking reference
          <input value={v.reference} onChange={(e) => setV({ ...v, reference: e.target.value })} placeholder="C369-100001" maxLength={20} />
        </label>
      )}
      <div className="row-actions">
        <label className="check">
          <input type="checkbox" checked={v.refund} onChange={(e) => setV({ ...v, refund: e.target.checked })} /> Also show a partial refund
        </label>
        {v.refund && (
          <>
            {field('sale2', 'Sale value left (₹)')}
            {field('contribution2', 'Contribution left (₹)')}
            {field('travellers2', 'Travellers left')}
          </>
        )}
      </div>
      <p className="row-actions">
        <button type="button" className="small secondary" disabled={busy} onClick={() => void go()}>
          Run the preview
        </button>
      </p>
      <div aria-live="polite">
        {error && <p className="error">{error}</p>}
        {res && res.of !== key && <p className="hint">The settings changed since this preview. Run it again.</p>}
        {res && (
          <>
            <ResultTable r={res.sim.result} title="This sale" />
            {res.sim.after && (
              <>
                <ResultTable r={res.sim.after} title="After the refund" />
                <p>
                  Change after the refund: <strong>{rupees(res.sim.change ?? 0)}</strong>
                </p>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
