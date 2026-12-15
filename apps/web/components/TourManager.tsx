'use client';
/**
 * Staff tour catalogue (Phase 2, DEC-17): create a tour, edit its draft, submit it for review, publish or reject
 * (a different person with catalog.publish), and manage departures with their seats, rooms and status.
 * Prices are typed in rupees and sent in paise. Lists use one line per item so the editor works on any screen.
 * Each control follows its own permission; the API checks the same permissions.
 * 0.17.0 (DEC-27): trip facts (start and end, group size, guide, meals, fitness, best season), where travellers
 * stay ("nights | place | hotel" per line), travel documents and questions ("question | answer" per line).
 * Must never: publish a version its submitter is reviewing (the API refuses), or send a floating-point amount.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { FITNESS_LEVELS, FITNESS_WORDS, mediaUrl, SELLING_MODEL_LABELS, SELLING_MODELS, WRITABLE_SELLING_MODELS, type SellingModel, type TourAdmin, type TourVersion } from '@c369/contracts';
import { api, message } from './api';
import { PhotoPicker } from './PhotoPicker';
import { day, nightsText, rupees } from '../lib/format';

/** "12,500.50" → 1250050 paise; '' → null. Throws on anything else. */
function paise(s: FormDataEntryValue | null): number | null {
  const t = String(s ?? '').replace(/[₹,\s]/g, '');
  if (t === '') return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) throw new Error(`"${s}" is not an amount in rupees.`);
  const [r, p = ''] = t.split('.');
  return Number(r) * 100 + Number(p.padEnd(2, '0'));
}
/** Like paise, but a leading minus is allowed (a per-departure discount). */
function signedPaise(s: FormDataEntryValue | null): number | null {
  const t = String(s ?? '').replace(/[₹,\s]/g, '');
  const neg = t.startsWith('-');
  const v = paise(neg ? t.slice(1) : t);
  return v === null ? null : neg ? -v : v;
}
const toRupees = (p: number | null) => (p === null ? '' : String(p / 100));
const lines = (s: FormDataEntryValue | null) =>
  String(s ?? '')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
const parts = (l: string) => l.split('|').map((x) => x.trim());

function readDraft(f: FormData) {
  return {
    title: String(f.get('title') ?? ''),
    summary: String(f.get('summary') ?? ''),
    category: String(f.get('category') ?? 'domestic'),
    destination: String(f.get('destination') ?? ''),
    nights: Number(f.get('nights') ?? 0),
    itinerary: lines(f.get('itinerary')).map((l, i) => {
      const [title, details = ''] = parts(l);
      return { day: i + 1, title, details };
    }),
    inclusions: lines(f.get('inclusions')),
    exclusions: lines(f.get('exclusions')),
    supplierName: String(f.get('supplierName') ?? ''),
    contractingModel: String(f.get('contractingModel') ?? 'principal'),
    priceSingle: paise(f.get('priceSingle')),
    priceDouble: paise(f.get('priceDouble')),
    priceTriple: paise(f.get('priceTriple')),
    priceChildBed: paise(f.get('priceChildBed')),
    priceChildNoBed: paise(f.get('priceChildNoBed')),
    priceInfant: paise(f.get('priceInfant')),
    childMaxAge: Number(f.get('childMaxAge') ?? 11),
    infantMaxAge: Number(f.get('infantMaxAge') ?? 1),
    addons: lines(f.get('addons')).map((l) => {
      const [code, name, price, per] = parts(l);
      return { code: (code ?? '').toLowerCase(), name: name ?? '', price: paise(price ?? '') ?? 0, per: per === 'booking' ? 'booking' : 'person' };
    }),
    cancellation: lines(f.get('cancellation')).map((l) => {
      const [days, pct] = parts(l);
      return { daysBefore: Number(days), refundPercent: Number(String(pct ?? '').replace('%', '')) };
    }),
    policyText: String(f.get('policyText') ?? ''),
    images: JSON.parse(String(f.get('images') ?? '[]')) as { id: string; alt: string }[],
    styles: f.getAll('styles').map(String),
    details: {
      startPoint: String(f.get('startPoint') ?? ''),
      endPoint: String(f.get('endPoint') ?? ''),
      groupSize: String(f.get('groupSize') ?? ''),
      guide: String(f.get('guide') ?? ''),
      meals: String(f.get('meals') ?? ''),
      fitness: String(f.get('fitness') ?? ''),
      bestSeason: String(f.get('bestSeason') ?? ''),
      stays: lines(f.get('stays')).map((l) => {
        const [nights, place, hotel = ''] = parts(l);
        return { nights: Number(nights), place: place ?? '', hotel };
      }),
      documents: String(f.get('documents') ?? ''),
      faqs: lines(f.get('faqs')).map((l) => {
        const [q, ...a] = parts(l);
        return { q, a: a.join(' | ') };
      }),
    },
  };
}

/** Read-only view of a version, so a reviewer sees exactly what will go on sale. */
function VersionSummary({ v }: { v: TourVersion }) {
  const price = (label: string, p: number | null) => (p === null ? null : `${label} ${p === 0 ? 'free' : rupees(p)}`);
  return (
    <dl className="summary" aria-label={`Version ${v.versionNo} content`}>
      <dt>Title</dt>
      <dd>
        {v.title} · {v.category === 'domestic' ? 'Domestic' : 'International'} · {v.destination} · {nightsText(v.nights)}
      </dd>
      {v.summary && (
        <>
          <dt>Summary</dt>
          <dd>{v.summary}</dd>
        </>
      )}
      <dt>Itinerary</dt>
      <dd>{v.itinerary.length ? v.itinerary.map((d) => `Day ${d.day}: ${d.title}${d.details ? ` (${d.details})` : ''}`).join('; ') : 'None given'}</dd>
      <dt>Prices per person</dt>
      <dd>
        {[
          price('Single', v.priceSingle),
          price('Double', v.priceDouble),
          price('Triple', v.priceTriple),
          price(`Child with bed (${v.infantMaxAge + 1}–${v.childMaxAge})`, v.priceChildBed),
          price('Child without bed', v.priceChildNoBed),
          price(`Infant (under ${v.infantMaxAge + 1})`, v.priceInfant),
        ]
          .filter(Boolean)
          .join(' · ')}
      </dd>
      <dt>Extras</dt>
      <dd>{v.addons.length ? v.addons.map((a) => `${a.name} ${rupees(a.price)} per ${a.per}`).join(' · ') : 'None'}</dd>
      <dt>Included / not included</dt>
      <dd>
        {v.inclusions.join(', ') || 'None listed'} / {v.exclusions.join(', ') || 'None listed'}
      </dd>
      <dt>Cancellation</dt>
      <dd>
        {v.cancellation.length ? v.cancellation.map((c) => `${c.daysBefore}+ days: ${c.refundPercent}%`).join(' · ') : 'No tiers'}
        {v.policyText ? `. ${v.policyText}` : ''}
      </dd>
      <dt>Photos</dt>
      <dd>
        {v.images.length ? (
          <span className="thumbs">
            {v.images.map((im, i) => (
              <figure key={im.id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- staff preview of the stored file */}
                <img src={mediaUrl(im.id)} alt={im.alt} />
                <figcaption>
                  {i === 0 ? 'Cover: ' : ''}
                  {im.alt}
                </figcaption>
              </figure>
            ))}
          </span>
        ) : (
          'None'
        )}
      </dd>
      <dt>Holiday styles</dt>
      <dd>{v.styles.length ? v.styles.join(', ') : 'None'}</dd>
      <dt>At a glance</dt>
      <dd>
        {[
          v.details.startPoint && `Starts: ${v.details.startPoint}`,
          v.details.endPoint && `Ends: ${v.details.endPoint}`,
          v.details.groupSize && `Group: ${v.details.groupSize}`,
          v.details.guide && `Guide: ${v.details.guide}`,
          v.details.meals && `Meals: ${v.details.meals}`,
          v.details.fitness && `Fitness: ${v.details.fitness}`,
          v.details.bestSeason && `Season: ${v.details.bestSeason}`,
        ]
          .filter(Boolean)
          .join(' · ') || 'None given'}
      </dd>
      <dt>Stays</dt>
      <dd>{v.details.stays.length ? v.details.stays.map((x) => `${x.nights} night${x.nights === 1 ? '' : 's'} ${x.place}${x.hotel ? ` (${x.hotel})` : ''}`).join(' · ') : 'None given'}</dd>
      <dt>Travel documents</dt>
      <dd>{v.details.documents || (v.category === 'international' ? 'Standard passport and visa note' : 'None')}</dd>
      <dt>Questions</dt>
      <dd>{v.details.faqs.length ? v.details.faqs.map((x) => x.q).join(' · ') : 'None'}</dd>
      <dt>Operator (supplier)</dt>
      <dd>
        {v.supplierName || 'Not given'} · {SELLING_MODEL_LABELS[v.contractingModel].split(':')[0]}
      </dd>
    </dl>
  );
}

function DraftFields({ v, tourId, styles, defaultModel }: { v: TourVersion | null; tourId?: string; styles: string[]; defaultModel: SellingModel }) {
  // Styles on the version that are no longer in the Website list stay ticked, so saving never drops them silently.
  const choices = [...styles, ...(v?.styles ?? []).filter((x) => !styles.includes(x))];
  return (
    <>
      <label>
        Title
        <input name="title" required minLength={3} defaultValue={v?.title} />
      </label>
      <div className="row3">
        <label>
          Type
          <select name="category" defaultValue={v?.category ?? 'domestic'}>
            <option value="domestic">Domestic</option>
            <option value="international">International</option>
          </select>
        </label>
        <label>
          Destination
          <input name="destination" required defaultValue={v?.destination} />
        </label>
        <label>
          Nights (0 = day tour)
          <input name="nights" type="number" min={0} max={60} required defaultValue={v?.nights ?? 3} />
        </label>
      </div>
      <label>
        Summary
        <textarea name="summary" rows={2} defaultValue={v?.summary} />
      </label>
      <label>
        Itinerary <small>One day per line: title | details</small>
        <textarea name="itinerary" rows={4} defaultValue={v?.itinerary.map((d) => `${d.title}${d.details ? ` | ${d.details}` : ''}`).join('\n')} />
      </label>
      <div className="row2">
        <label>
          Included <small>one per line</small>
          <textarea name="inclusions" rows={3} defaultValue={v?.inclusions.join('\n')} />
        </label>
        <label>
          Not included <small>one per line</small>
          <textarea name="exclusions" rows={3} defaultValue={v?.exclusions.join('\n')} />
        </label>
      </div>
      {tourId ? <PhotoPicker key={v?.id ?? 'new'} tourId={tourId} initial={v?.images ?? []} /> : <p className="note">Photos: add them after creating the tour (open it and edit the draft).</p>}
      <fieldset className="prices">
        <legend>Prices per person in ₹ (leave empty if not offered)</legend>
        {(
          [
            ['priceSingle', 'Adult, single room'],
            ['priceDouble', 'Adult, double room'],
            ['priceTriple', 'Adult, triple room'],
            ['priceChildBed', 'Child with bed'],
            ['priceChildNoBed', 'Child without bed'],
            ['priceInfant', 'Infant (0 = free)'],
          ] as const
        ).map(([k, label]) => (
          <label key={k}>
            {label}
            <input name={k} inputMode="decimal" defaultValue={toRupees(v ? v[k] : null)} />
          </label>
        ))}
        <label>
          Children up to age
          <input name="childMaxAge" type="number" min={2} max={17} defaultValue={v?.childMaxAge ?? 11} />
        </label>
        <label>
          Infants up to age
          <input name="infantMaxAge" type="number" min={0} max={4} defaultValue={v?.infantMaxAge ?? 1} />
        </label>
      </fieldset>
      <label>
        Optional extras <small>One per line: code | name | price ₹ | person or booking</small>
        <textarea name="addons" rows={2} defaultValue={v?.addons.map((a) => `${a.code} | ${a.name} | ${a.price / 100} | ${a.per}`).join('\n')} />
      </label>
      <label>
        Cancellation refunds <small>One tier per line: days before departure | refund %</small>
        <textarea name="cancellation" rows={2} defaultValue={v?.cancellation.map((c) => `${c.daysBefore} | ${c.refundPercent}`).join('\n')} />
      </label>
      <label>
        Policy text shown to customers
        <textarea name="policyText" rows={2} defaultValue={v?.policyText} />
      </label>
      <fieldset className="details">
        <legend>At a glance (shown on the tour page when filled in)</legend>
        <div className="row2">
          <label>
            Starts (place and time)
            <input name="startPoint" maxLength={160} defaultValue={v?.details.startPoint} placeholder="Kochi airport, 12 noon" />
          </label>
          <label>
            Ends
            <input name="endPoint" maxLength={160} defaultValue={v?.details.endPoint} placeholder="Kochi airport, 10 AM" />
          </label>
          <label>
            Group size
            <input name="groupSize" maxLength={80} defaultValue={v?.details.groupSize} placeholder="Up to 16 travellers" />
          </label>
          <label>
            Guide
            <input name="guide" maxLength={160} defaultValue={v?.details.guide} placeholder="English and Hindi-speaking tour manager" />
          </label>
          <label>
            Meals
            <input name="meals" maxLength={300} defaultValue={v?.details.meals} placeholder="Breakfast daily, 3 dinners" />
          </label>
          <label>
            Best time to go
            <input name="bestSeason" maxLength={160} defaultValue={v?.details.bestSeason} placeholder="October to March" />
          </label>
          <label>
            Fitness
            <select name="fitness" defaultValue={v?.details.fitness ?? ''}>
              {FITNESS_LEVELS.map((x) => (
                <option key={x} value={x}>
                  {x ? FITNESS_WORDS[x] : 'Not shown'}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Where travellers stay, one line each: nights | place | hotel (hotel optional)
          <textarea name="stays" rows={3} defaultValue={v?.details.stays.map((x) => `${x.nights} | ${x.place}${x.hotel ? ` | ${x.hotel}` : ''}`).join('\n')} />
        </label>
        <label>
          Passports, visas and insurance (international) or what to know before travelling; empty = the standard note for international tours
          <textarea name="documents" rows={3} defaultValue={v?.details.documents} />
        </label>
        <label>
          Questions about this tour, one line each: question | answer
          <textarea name="faqs" rows={3} defaultValue={v?.details.faqs.map((x) => `${x.q} | ${x.a}`).join('\n')} />
        </label>
      </fieldset>
      {choices.length > 0 && (
        <fieldset className="styles">
          <legend>Holiday styles</legend>
          {choices.map((x) => (
            <label key={x} className="check">
              <input type="checkbox" name="styles" value={x} defaultChecked={v?.styles.includes(x)} /> {x}
            </label>
          ))}
        </fieldset>
      )}
      <div className="row2">
        <label>
          Tour operator (shown to customers as &quot;Operated by&quot; while the Website setting is on)
          <input name="supplierName" defaultValue={v?.supplierName} />
        </label>
        <label>
          How this tour is sold
          <select name="contractingModel" defaultValue={v?.contractingModel ?? defaultModel}>
            {SELLING_MODELS.map((m) => (
              <option key={m} value={m} disabled={!(WRITABLE_SELLING_MODELS as readonly string[]).includes(m)}>
                {SELLING_MODEL_LABELS[m]}
                {(WRITABLE_SELLING_MODELS as readonly string[]).includes(m) ? '' : ' (from the next release)'}
              </option>
            ))}
          </select>
        </label>
      </div>
    </>
  );
}

export function TourManager({ tours, can, me, styles = [], defaultModel = 'principal' }: { tours: TourAdmin[]; can: string[]; me: string; styles?: string[]; defaultModel?: SellingModel }) {
  const router = useRouter();
  const canEdit = can.includes('catalog.tours.update');
  const canPublish = can.includes('catalog.publish');
  const canDepart = can.includes('catalog.departures.update');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(method: string, url: string, body: unknown, ok: string) {
    setBusy(true);
    setError('');
    setDone('');
    const r = await api(method, url, body);
    setBusy(false);
    if (!r.ok) return (setError(message(r)), false);
    setDone(ok);
    router.refresh();
    return true;
  }
  const guard = (fn: (f: FormData, form: HTMLFormElement, action: string) => Promise<unknown>) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const action = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? '';
    try {
      await fn(new FormData(e.currentTarget), e.currentTarget, action);
    } catch (err) {
      setError((err as Error).message);
    }
  };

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
      {tours.length === 0 && <p className="empty">No tours yet.{canEdit ? ' Create the first one below.' : ''}</p>}
      {tours.map((t) => {
        const pub = t.published;
        const open = t.open;
        const returned = open ? null : t.returned;
        const name = (open ?? pub ?? returned)?.title ?? t.code;
        const nextNo = Math.max(pub?.versionNo ?? 0, returned?.versionNo ?? 0, open?.versionNo ?? 0) + 1;
        return (
          <details key={t.id} className="tour">
            <summary>
              <strong>{name}</strong> <span className="muted">/tours/{t.code}</span> <span className={`tag${pub ? ' live' : ''}`}>{pub ? `On sale · v${pub.versionNo}` : 'Not on sale'}</span>{' '}
              {open && <span className="tag">{open.status === 'submitted' ? `v${open.versionNo} waiting for review` : `v${open.versionNo} draft`}</span>}
              {returned && <span className="tag">v{returned.versionNo} sent back</span>}
            </summary>
            {pub && (
              <p className="note">
                On sale: {pub.title} · {nightsText(pub.nights)} · from {rupees(Math.min(...[pub.priceTriple, pub.priceDouble, pub.priceSingle].filter((x): x is number => x !== null)))}
              </p>
            )}
            {open?.status === 'submitted' && (
              <form
                className="form review"
                onSubmit={guard(async (f, _form, action) => {
                  const approve = action !== 'reject';
                  await run(
                    'POST',
                    `/api/admin/tours/${t.id}/versions/${open.id}/decision`,
                    { approve, note: f.get('note') },
                    approve ? `Published v${open.versionNo}.` : `Sent v${open.versionNo} back.`,
                  );
                })}
              >
                <VersionSummary v={open} />
                <p>
                  Version {open.versionNo} is waiting for review{open.note ? `: “${open.note}”` : ''}.{open.submittedBy === me ? ' You submitted it, so someone else must publish it.' : ''}
                </p>
                {canPublish && open.submittedBy !== me && (
                  <>
                    <label>
                      Review note
                      <input name="note" required minLength={3} placeholder="Checked prices and itinerary" />
                    </label>
                    <div className="row-actions">
                      <button type="submit" value="publish" disabled={busy}>
                        Publish v{open.versionNo}
                      </button>
                      <button type="submit" value="reject" className="secondary" disabled={busy}>
                        Send back
                      </button>
                    </div>
                  </>
                )}
              </form>
            )}
            {returned && (
              <p className="banner" data-testid="sent-back">
                Version {returned.versionNo} was sent back{returned.decisionNote ? `: “${returned.decisionNote}”` : '.'} The form below starts from it; save to make v{nextNo}, then submit again.
              </p>
            )}
            {canEdit && open?.status !== 'submitted' && (
              <form className="form" onSubmit={guard(async (f) => void (await run('PUT', `/api/admin/tours/${t.id}/draft`, readDraft(f), 'Draft saved.')))}>
                <h3>{open ? `Edit draft v${open.versionNo}` : returned ? `Start v${nextNo} (copy of the version sent back)` : `Start v${nextNo} (copy of what is on sale)`}</h3>
                <DraftFields v={open ?? returned ?? pub} tourId={t.id} styles={styles} defaultModel={defaultModel} />
                <button type="submit" disabled={busy}>
                  Save draft
                </button>
              </form>
            )}
            {canEdit && open?.status === 'draft' && (
              <form className="form inline" onSubmit={guard(async (f) => void (await run('POST', `/api/admin/tours/${t.id}/submit`, { note: f.get('note') }, 'Sent for review.')))}>
                <label>
                  Note for the reviewer
                  <input name="note" placeholder="What changed" />
                </label>
                <button type="submit" disabled={busy}>
                  Submit v{open.versionNo} for review
                </button>
              </form>
            )}
            <h3>Departures</h3>
            {t.departures.length === 0 ? (
              <p className="empty">No departures yet.</p>
            ) : (
              <div className="table-scroll">
                <table className="accounts departures">
                  <thead>
                    <tr>
                      <th scope="col">Dates</th>
                      <th scope="col">Seats left / total</th>
                      <th scope="col">Held · booked</th>
                      <th scope="col">Rooms left / total</th>
                      <th scope="col">Supplement</th>
                      <th scope="col">Status</th>
                      {canDepart && <th scope="col">Change</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {t.departures.map((d) => (
                      <tr key={d.id}>
                        <td>
                          {day(d.startDate)} – {day(d.endDate)}
                        </td>
                        <td>
                          {d.seatsLeft} / {d.seatsTotal}
                        </td>
                        <td>
                          {d.seatsHeld} · {d.seatsBooked}
                        </td>
                        <td>
                          {d.roomsLeft} / {d.roomsTotal}
                        </td>
                        <td>{d.supplement ? rupees(d.supplement) : '–'}</td>
                        <td>
                          {d.status}
                          {d.status === 'open' && d.availability !== 'available' ? ` (${d.availability.replace('_', ' ')})` : ''}
                          {d.allotment === 'on_request' ? ' · on request' : ''}
                        </td>
                        {canDepart && (
                          <td>
                            <form
                              className="row-actions"
                              onSubmit={guard(async (f, _form, action) => {
                                const body: Record<string, unknown> = { reason: f.get('reason') };
                                if (action === 'seats') ((body.seatsTotal = Number(f.get('seats'))), (body.roomsTotal = Number(f.get('rooms'))));
                                else body.status = action;
                                await run('PATCH', `/api/admin/departures/${d.id}`, body, 'Departure updated.');
                              })}
                            >
                              <input name="seats" type="number" min={0} aria-label="Seats total" defaultValue={d.seatsTotal} className="tiny" />
                              <input name="rooms" type="number" min={0} aria-label="Rooms total" defaultValue={d.roomsTotal} className="tiny" />
                              <input name="reason" required minLength={3} placeholder="Reason" aria-label="Reason" />
                              <button type="submit" value="seats" className="small" disabled={busy}>
                                Save
                              </button>
                              {d.status === 'open' ? (
                                <button type="submit" value="closed" className="small secondary" disabled={busy}>
                                  Close
                                </button>
                              ) : (
                                <button type="submit" value="open" className="small secondary" disabled={busy}>
                                  Reopen
                                </button>
                              )}
                            </form>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {canDepart && (
              <form
                className="form inline"
                onSubmit={guard(async (f, form) => {
                  const ok = await run(
                    'POST',
                    `/api/admin/tours/${t.id}/departures`,
                    {
                      startDate: f.get('startDate'),
                      endDate: f.get('endDate'),
                      seatsTotal: Number(f.get('seatsTotal')),
                      roomsTotal: Number(f.get('roomsTotal')),
                      supplement: signedPaise(f.get('supplement')) ?? 0,
                      allotment: f.get('allotment'),
                      allowDuplicate: f.get('allowDuplicate') === 'on',
                    },
                    'Departure added.',
                  );
                  if (ok) form.reset();
                })}
              >
                <label>
                  Start
                  <input name="startDate" type="date" required />
                </label>
                <label>
                  End
                  <input name="endDate" type="date" required />
                </label>
                <label>
                  Seats
                  <input name="seatsTotal" type="number" min={1} required defaultValue={20} className="tiny" />
                </label>
                <label>
                  Rooms
                  <input name="roomsTotal" type="number" min={0} required defaultValue={10} className="tiny" />
                </label>
                <label>
                  Supplement ₹ per person <small>minus for a discount</small>
                  <input name="supplement" inputMode="decimal" placeholder="0" className="tiny" />
                </label>
                <label>
                  Allotment
                  <select name="allotment" defaultValue="confirmed">
                    <option value="confirmed">Confirmed</option>
                    <option value="on_request">On request</option>
                  </select>
                </label>
                <label className="check">
                  <input type="checkbox" name="allowDuplicate" /> Add even if these dates exist
                </label>
                <button type="submit" disabled={busy}>
                  Add departure
                </button>
              </form>
            )}
          </details>
        );
      })}
      {canEdit && (
        <details className="tour new">
          <summary>
            <strong>New tour</strong>
          </summary>
          <form
            className="form"
            onSubmit={guard(async (f, form) => {
              const ok = await run('POST', '/api/admin/tours', { code: f.get('code'), draft: readDraft(f) }, `Tour created as a draft. Open “${f.get('title')}” above to add departures and submit it.`);
              if (ok) {
                form.reset();
                const box = form.closest('details');
                if (box) box.open = false;
              }
            })}
          >
            <label>
              Web address <small>/tours/… lower-case letters, digits and dashes, e.g. coorg-coffee-trails</small>
              <input name="code" required pattern="[a-z0-9][a-z0-9-]{1,58}[a-z0-9]" />
            </label>
            <DraftFields v={null} styles={styles} defaultModel={defaultModel} />
            <button type="submit" disabled={busy}>
              Create draft
            </button>
          </form>
        </details>
      )}
    </div>
  );
}
