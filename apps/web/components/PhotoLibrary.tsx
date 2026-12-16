'use client';
/**
 * Website settings: the site photo library (0.18.0, DEC-28). One row per photo: where it shows (banner, story,
 * Private Travel, closing band, a place or a travel style), the photo (a packaged stand-in or an uploaded photo),
 * its description for screen readers, credit, licence, focal point, and for banner photos a caption and link.
 * Upload a JPEG, PNG or WebP here; it becomes public only when the library is saved with it. Saving needs a reason
 * and is audited like every Website setting.
 * Must never: save a photo without its description, or change anything before Save is pressed.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { MEDIA_TYPES, STOCK_PHOTOS, isStandIn, type MediaAsset, type SitePhoto } from '@c369/contracts';
import { Photo } from './Photo';
import { api, message } from './api';

const blank = (): SitePhoto => ({ slot: 'place:', src: '', alt: '', credit: '', licence: '', focal: '50% 50%', caption: '', link: '' });

export function PhotoLibrary({ initial }: { initial: SitePhoto[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<SitePhoto[]>(initial);
  const [uploads, setUploads] = useState<MediaAsset[]>([]);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetch('/api/admin/site-media', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then((x: MediaAsset[]) => setUploads(x))
      .catch(() => setUploads([]));
  }, []);

  const set = (i: number, patch: Partial<SitePhoto>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) => setRows((r) => {
    const j = i + d;
    if (j < 0 || j >= r.length) return r;
    const n = [...r];
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setError('');
    for (const file of [...files]) {
      if (!(MEDIA_TYPES as readonly string[]).includes(file.type)) {
        setError(`${file.name}: only JPEG, PNG or WebP photos can be uploaded.`);
        continue;
      }
      setStatus(`Uploading ${file.name}…`);
      const res = await fetch('/api/admin/site-media', { method: 'POST', headers: { 'content-type': file.type, 'x-file-name': encodeURIComponent(file.name) }, body: file }).catch(() => null);
      const body = res ? await res.json().catch(() => null) : null;
      if (!res?.ok) {
        setError(`${file.name}: ${body?.message ?? 'upload failed'}`);
        continue;
      }
      setUploads((u) => [body as MediaAsset, ...u.filter((x) => x.id !== body.id)]);
      setRows((r) => [...r, { ...blank(), src: body.id, credit: '', licence: 'Owned by the company' }]);
    }
    setStatus('Uploaded. Describe each new photo, choose where it shows, then save the library.');
  }

  async function save() {
    setError('');
    const bad = rows.findIndex((r) => r.alt.trim().length < 3 || !r.src || r.slot.trim().length < 2);
    if (bad >= 0) return setError(`Photo ${bad + 1}: choose where it shows, the photo, and describe it (at least 3 letters).`);
    setBusy(true);
    const r = await api('PUT', '/api/admin/site-settings', { key: 'site_photos', value: rows, reason });
    setBusy(false);
    if (!r.ok) return setError(`Photo library: ${message(r)}`);
    setStatus('Photo library saved.');
    router.refresh();
  }

  const standIns = rows.filter(isStandIn).length;
  return (
    <section className="photo-library" aria-labelledby="pl-title">
      <h2 id="pl-title">Photo library</h2>
      <p className="note">
        {rows.length} photos, {standIns} of them stand-ins. Stand-ins are Creative Commons (CC BY 2.0) photographs credited on the Photo credits page; replace them with photographs the company owns or has licensed. Where it shows: <code>hero</code> (banner, up to five rotate), <code>story</code>, <code>private</code>, <code>closing</code>, <code>place:Kerala / Alleppey</code> (a destination or region, names joined by /) or <code>style:Honeymoon</code>. A place or style with no photo shows its name on a deep colour.
      </p>
      <p className="row-actions">
        <label className="button ghost small">
          Upload photos
          <input type="file" accept={MEDIA_TYPES.join(',')} multiple onChange={(e) => void upload(e.target.files)} hidden />
        </label>
        <button type="button" className="small ghost" onClick={() => setRows((r) => [...r, blank()])}>
          Add a row
        </button>
      </p>
      <div aria-live="polite">
        {status && <p role="status" className="note">{status}</p>}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <ol className="pl-rows">
        {rows.map((p, i) => (
          <li key={i} className="pl-row">
            <span className="pl-thumb">{p.src && <Photo photo={p} sizes="120px" decorative />}</span>
            <div className="pl-fields">
              <label>
                Where it shows
                <input value={p.slot} onChange={(e) => set(i, { slot: e.target.value })} />
              </label>
              <label>
                Photo
                <select value={p.src} onChange={(e) => {
                  const v = e.target.value;
                  const s = v.startsWith('stock:') ? STOCK_PHOTOS.find((x) => `stock:${x.slug}` === v) : undefined;
                  set(i, s ? { src: v, alt: p.alt || s.alt, focal: s.focal, credit: `Stand-in photo: ${s.author} on Flickr`, licence: `CC BY 2.0 · ${s.source}` } : { src: v });
                }}>
                  <option value="">Choose…</option>
                  <optgroup label="Uploaded">
                    {uploads.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.originalName || u.id}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Stand-ins">
                    {STOCK_PHOTOS.map((s) => (
                      <option key={s.slug} value={`stock:${s.slug}`}>
                        {s.slug}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </label>
              <label className="wide">
                Description (read aloud by screen readers)
                <input value={p.alt} onChange={(e) => set(i, { alt: e.target.value })} />
              </label>
              <label>
                Credit
                <input value={p.credit} onChange={(e) => set(i, { credit: e.target.value })} />
              </label>
              <label>
                Licence
                <input value={p.licence} onChange={(e) => set(i, { licence: e.target.value })} />
              </label>
              <label>
                Focal point (x% y%)
                <input value={p.focal} onChange={(e) => set(i, { focal: e.target.value })} className="tiny" />
              </label>
              {p.slot.trim().toLowerCase() === 'hero' && (
                <>
                  <label>
                    Caption (the place)
                    <input value={p.caption} onChange={(e) => set(i, { caption: e.target.value })} />
                  </label>
                  <label>
                    Link (web address on this site)
                    <input value={p.link} onChange={(e) => set(i, { link: e.target.value })} />
                  </label>
                </>
              )}
            </div>
            <span className="pl-actions">
              <button type="button" className="link-button" onClick={() => move(i, -1)} aria-label={`Move photo ${i + 1} up`}>↑</button>
              <button type="button" className="link-button" onClick={() => move(i, 1)} aria-label={`Move photo ${i + 1} down`}>↓</button>
              <button type="button" className="link-button" onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>
                Remove
              </button>
            </span>
          </li>
        ))}
      </ol>
      <div className="row-actions">
        <input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} placeholder="Reason for the change" aria-label="Reason for the photo library change" />
        <button type="button" className="small" disabled={busy || reason.trim().length < 3} onClick={() => void save()}>
          Save the photo library
        </button>
      </div>
    </section>
  );
}
