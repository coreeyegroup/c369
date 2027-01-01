'use client';
/**
 * Two small tools every staff desk uses (split out of ProgrammeDesk in 0.28.0): run a call with its busy, error and done
 * messages, and a one-line form with a reason or note.
 * Must never: hide an error, or send a note shorter than the API accepts.
 * Consumers: ProgrammeDesk, components/commission/*.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { api, message } from './api';

export function useRun() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  async function run(method: string, url: string, body: unknown, ok: string): Promise<any> {
    setBusy(true);
    setError('');
    setDone('');
    const r = await api(method, url, body);
    setBusy(false);
    if (!r.ok) {
      setError(message(r));
      return null;
    }
    setDone(ok);
    router.refresh();
    return r.data ?? {};
  }
  const status = (
    <div aria-live="polite" className="desk-status">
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
  );
  return { busy, run, status };
}

/** One small form: a text box (reason or note) and a button. */
export function NoteAction({ label, placeholder = 'Reason', onSend, busy, extra, danger }: { label: string; placeholder?: string; onSend: (note: string, f: FormData) => void; busy: boolean; extra?: ReactNode; danger?: boolean }) {
  return (
    <form
      className="row-actions"
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        onSend(String(f.get('note') ?? ''), f);
      }}
    >
      {extra}
      <input name="note" required minLength={3} maxLength={500} placeholder={placeholder} aria-label={`${label}: ${placeholder}`} />
      <button type="submit" className={`small${danger ? ' danger' : ''}`} disabled={busy}>
        {label}
      </button>
    </form>
  );
}

export type Run = ReturnType<typeof useRun>['run'];
