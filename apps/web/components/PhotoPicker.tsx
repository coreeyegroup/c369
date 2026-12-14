'use client';
/**
 * Photos of a tour draft (0.9.0, DEC-19): upload JPEG, PNG or WebP files into the tour's photo library, choose which
 * photos the draft shows and in what order (the first is the cover), and describe each one (alt text, read aloud by
 * screen readers and shown when a photo cannot load). The choice is sent with the draft and reviewed with it.
 * Must never: publish anything by itself (photos go public only when a second person publishes the version), or
 * resize or change a file (the server stores exactly what was uploaded).
 */
import { useEffect, useState } from 'react';
import { MEDIA_TYPES, mediaUrl, type MediaAsset, type TourImage } from '@c369/contracts';

export function PhotoPicker({ tourId, initial }: { tourId: string; initial: TourImage[] }) {
  const [chosen, setChosen] = useState<TourImage[]>(initial);
  const [library, setLibrary] = useState<MediaAsset[] | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    fetch(`/api/admin/tours/${tourId}/media`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : []))
      .then((x: MediaAsset[]) => live && setLibrary(x))
      .catch(() => live && setLibrary([]));
    return () => {
      live = false;
    };
  }, [tourId]);

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setError('');
    const added: MediaAsset[] = [];
    for (const [i, file] of [...files].entries()) {
      setStatus(`Uploading ${i + 1} of ${files.length}: ${file.name}…`);
      if (!(MEDIA_TYPES as readonly string[]).includes(file.type)) {
        setError(`${file.name}: only JPEG, PNG or WebP photos can be uploaded.`);
        continue;
      }
      const res = await fetch(`/api/admin/tours/${tourId}/media`, { method: 'POST', headers: { 'content-type': file.type, 'x-file-name': encodeURIComponent(file.name) }, body: file }).catch(() => null);
      const body = res ? await res.json().catch(() => null) : null;
      if (!res?.ok) {
        setError(`${file.name}: ${body?.message ?? 'the upload failed. Check your connection and try again.'}`);
        continue;
      }
      added.push(body as MediaAsset);
    }
    setStatus(added.length ? `${added.length} photo${added.length === 1 ? '' : 's'} uploaded and added below. Describe each one, then save the draft.` : '');
    setLibrary((l) => [...added, ...(l ?? []).filter((x) => !added.some((a) => a.id === x.id))]);
    setChosen((c) => [...c, ...added.filter((a) => !c.some((x) => x.id === a.id)).map((a) => ({ id: a.id, alt: '' }))]);
  }

  const move = (i: number, by: number) =>
    setChosen((c) => {
      const n = [...c];
      const j = i + by;
      if (j < 0 || j >= n.length) return c;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  const unused = (library ?? []).filter((m) => !chosen.some((c) => c.id === m.id));

  return (
    <fieldset className="photos">
      <legend>Photos (the first one is the cover)</legend>
      <input type="hidden" name="images" value={JSON.stringify(chosen)} />
      <label>
        Upload photos <small>JPEG, PNG or WebP; landscape photos look best</small>
        <input type="file" accept={MEDIA_TYPES.join(',')} multiple onChange={(e) => void upload(e.currentTarget.files).then(() => (e.target.value = ''))} />
      </label>
      <p aria-live="polite" className="note">
        {status}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {chosen.length === 0 ? (
        <p className="empty">No photos shown yet. Without photos the tour card shows its destination on a coloured band.</p>
      ) : (
        <ol className="photo-list">
          {chosen.map((c, i) => (
            <li key={c.id}>
              {/* eslint-disable-next-line @next/next/no-img-element -- staff preview of the stored file */}
              <img src={mediaUrl(c.id)} alt="" />
              <label>
                Describe photo {i + 1}
                <input
                  value={c.alt}
                  required
                  minLength={3}
                  maxLength={200}
                  placeholder="e.g. Coffee estate at sunrise"
                  onChange={(e) => {
                    const alt = e.currentTarget.value;
                    setChosen((x) => x.map((y) => (y.id === c.id ? { ...y, alt } : y)));
                  }}
                />
              </label>
              <span className="row-actions">
                <button type="button" className="small secondary" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move photo ${i + 1} earlier`}>
                  ↑
                </button>
                <button type="button" className="small secondary" onClick={() => move(i, 1)} disabled={i === chosen.length - 1} aria-label={`Move photo ${i + 1} later`}>
                  ↓
                </button>
                <button type="button" className="small secondary" onClick={() => setChosen((x) => x.filter((y) => y.id !== c.id))}>
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}
      {unused.length > 0 && (
        <>
          <p className="note">In this tour’s library but not shown:</p>
          <ul className="photo-library">
            {unused.map((m) => (
              <li key={m.id}>
                {/* eslint-disable-next-line @next/next/no-img-element -- staff preview of the stored file */}
                <img src={m.url} alt="" />
                <button type="button" className="small secondary" onClick={() => setChosen((x) => [...x, { id: m.id, alt: '' }])} aria-label={`Show ${m.originalName || 'this photo'}`}>
                  Show
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </fieldset>
  );
}
