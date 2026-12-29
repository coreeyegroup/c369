'use client';
/**
 * Opens one booking document (receipt, invoice, voucher, credit note) over the page, to read or print (0.27.0, DEC-38).
 * The API checks that the booking belongs to the signed-in person each time.
 * Must never: keep a document after it is closed. Consumer: /customer/payments.
 */
import { useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BookingDocument } from '@c369/contracts';
import { api, message } from '../api';
import { DocumentView } from '../DocumentView';

export function DocumentButton({ reference, number, label }: { reference: string; number: string; label: string }) {
  const [doc, setDoc] = useState<BookingDocument | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const close = useCallback(() => setDoc(null), []);
  async function open() {
    setBusy(true);
    setError('');
    const r = await api('POST', `/api/bookings/${reference}/documents/${encodeURIComponent(number)}`, {});
    setBusy(false);
    if (r.ok) setDoc(r.data);
    else setError(message(r));
  }
  return (
    <>
      <button type="button" className="secondary small" disabled={busy} onClick={() => void open()} aria-label={`Open ${label}`}>
        Open
      </button>
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
      {/* Outside the list's table, whose phone layout would otherwise take the document's own columns apart. */}
      {doc && createPortal(<DocumentView doc={doc} onClose={close} />, document.body)}
    </>
  );
}
