'use client';
/**
 * Forms of the Member and Freelancer areas (0.24.0, DEC-34): join as a Member, apply as a Freelancer, accept a new
 * agreement version, PAN for KYC, questions and disputes, leaving the programme, and a Freelancer's answers and
 * submissions on assignments. The API checks every rule; these forms only collect and send.
 * Must never: promise or estimate income, ask for a fee, Aadhaar or bank numbers, or show another person's data.
 * Consumers: /member, /member/join, /freelancer, /freelancer/apply.
 */
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { DISPUTE_SUBJECT_WORDS, type Programme, type WorkAssignment } from '@c369/contracts';
import { api, message } from './api';

function useSend() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  async function send(method: string, url: string, body: unknown, ok: string, after?: () => void) {
    setBusy(true);
    setError('');
    setDone('');
    const r = await api(method, url, body);
    setBusy(false);
    if (!r.ok) return setError(message(r));
    setDone(ok);
    after?.();
    router.refresh();
  }
  const status = (
    <div aria-live="polite">
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {done && (
        <p className="banner success" role="status">
          {done}
        </p>
      )}
    </div>
  );
  return { busy, send, status };
}

/** Member enrolment: the agreement text is shown by the page; this form records acceptance and the declarations. */
export function JoinForm({ versionNo, sponsorAllowed, invite }: { versionNo: number; sponsorAllowed: boolean; invite: string }) {
  const { busy, send, status } = useSend();
  const [sponsor, setSponsor] = useState('');
  async function check(code: string) {
    if (!code.trim()) return setSponsor('');
    const r = await api('GET', `/api/programme/sponsor?code=${encodeURIComponent(code.trim())}`);
    setSponsor(r.ok && r.data?.name ? `${r.data.name} (${r.data.memberId ?? 'Member'})` : 'No active Member has that ID or code.');
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void send(
      'POST',
      '/api/me/programme/member',
      {
        agreementVersion: versionNo, sponsorCode: String(f.get('sponsorCode') ?? ''), inviteCode: invite, city: String(f.get('city') ?? ''),
        declarations: { noFeePaid: f.get('noFeePaid') === 'on', noPurchaseRequired: f.get('noPurchaseRequired') === 'on', rulesRead: f.get('rulesRead') === 'on' },
      },
      'Thank you. Your enrolment is recorded; we tell you as soon as it is reviewed.',
    );
  }
  return (
    <form className="stack" onSubmit={submit} aria-label="Join the Member Program">
      <label>
        Your city (optional) <input name="city" maxLength={80} autoComplete="address-level2" />
      </label>
      {sponsorAllowed && (
        <label>
          Who introduced you? Their Member ID (optional)
          <input name="sponsorCode" maxLength={20} placeholder="M000123" onBlur={(e) => void check(e.currentTarget.value)} />
          {sponsor && <small role="status">{sponsor}</small>}
        </label>
      )}
      <fieldset>
        <legend>Please confirm</legend>
        <label className="check">
          <input type="checkbox" name="noFeePaid" required /> I have paid nobody any fee to join, and I know joining is free.
        </label>
        <label className="check">
          <input type="checkbox" name="noPurchaseRequired" required /> I know I never have to buy anything to be a Member.
        </label>
        <label className="check">
          <input type="checkbox" name="rulesRead" required /> I have read the Member agreement above (version {versionNo}) and accept it. I understand that only verified retail sales can earn, and that introducing other Members earns nothing.
        </label>
      </fieldset>
      {status}
      <button type="submit" disabled={busy}>
        Join the Member Program
      </button>
    </form>
  );
}

export function FreelancerApplyForm({ versionNo, profile, edit }: { versionNo: number; profile?: Record<string, unknown>; edit?: boolean }) {
  const { busy, send, status } = useSend();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = {
      city: String(f.get('city') ?? ''), languages: String(f.get('languages') ?? ''), about: String(f.get('about') ?? ''),
      skills: String(f.get('skills') ?? '').split(',').map((s) => s.trim()).filter((s) => s.length >= 2).slice(0, 12),
    };
    if (edit) void send('PUT', '/api/me/programme/freelancer/profile', body, 'Profile saved.');
    else void send('POST', '/api/me/programme/freelancer', { ...body, agreementVersion: versionNo }, 'Thank you. Your application is recorded; we tell you as soon as it is reviewed.');
  }
  const p = profile ?? {};
  return (
    <form className="stack" onSubmit={submit} aria-label={edit ? 'Your Freelancer profile' : 'Apply as a Freelancer'}>
      <label>
        City <input name="city" maxLength={80} defaultValue={String(p.city ?? '')} />
      </label>
      <label>
        Skills, separated by commas <input name="skills" maxLength={500} placeholder="Itineraries, supplier follow-up, visas" defaultValue={Array.isArray(p.skills) ? p.skills.join(', ') : ''} />
      </label>
      <label>
        Languages <input name="languages" maxLength={200} defaultValue={String(p.languages ?? '')} />
      </label>
      <label>
        About your work (optional) <textarea name="about" maxLength={1000} rows={3} defaultValue={String(p.about ?? '')} />
      </label>
      {!edit && (
        <label className="check">
          <input type="checkbox" required /> I have read the Freelancer agreement above (version {versionNo}) and accept it.
        </label>
      )}
      {status}
      <button type="submit" disabled={busy}>
        {edit ? 'Save profile' : 'Apply as a Freelancer'}
      </button>
    </form>
  );
}

export function AcceptAgreement({ programme, versionNo, title }: { programme: Programme; versionNo: number; title: string }) {
  const { busy, send, status } = useSend();
  return (
    <form
      className="row-actions"
      onSubmit={(e) => {
        e.preventDefault();
        void send('POST', `/api/me/programme/${programme}/agreement`, { versionNo }, 'Thank you. Your acceptance is recorded.');
      }}
    >
      <label className="check">
        <input type="checkbox" required /> I have read the {title} (version {versionNo}) and accept it.
      </label>
      <button type="submit" className="small" disabled={busy}>
        Accept
      </button>
      {status}
    </form>
  );
}

export function KycForm() {
  const { busy, send, status } = useSend();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    void send('POST', '/api/me/kyc', { pan: f.get('pan'), nameOnPan: f.get('nameOnPan') }, 'Thank you. A member of our team checks it.', () => form.reset());
  }
  return (
    <form className="stack" onSubmit={submit} aria-label="PAN for KYC">
      <label>
        PAN <input name="pan" required maxLength={10} autoCapitalize="characters" placeholder="ABCDE1234F" pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]" />
      </label>
      <label>
        Name as on the PAN card <input name="nameOnPan" required minLength={2} maxLength={120} />
      </label>
      <small>We keep your PAN encrypted and show only its last four characters. We never ask for Aadhaar or bank numbers here.</small>
      {status}
      <button type="submit" className="small" disabled={busy}>
        Send for checking
      </button>
    </form>
  );
}

export function DisputeForm({ programme, sales, assignments }: { programme: Programme; sales?: { id: string; label: string }[]; assignments?: { id: string; label: string }[] }) {
  const { busy, send, status } = useSend();
  const subjects = programme === 'member' ? (['credit', 'missing_sale', 'eligibility', 'other'] as const) : (['work', 'fee', 'other'] as const);
  const [subject, setSubject] = useState<string>(subjects[0]);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const pick = String(f.get('item') ?? '');
    void send(
      'POST',
      '/api/me/disputes',
      {
        programme, subject, message: f.get('message'), bookingReference: String(f.get('bookingReference') ?? ''),
        ...(pick && programme === 'member' ? { saleId: pick } : {}), ...(pick && programme === 'freelancer' ? { assignmentId: pick } : {}),
      },
      'Your question is recorded. Someone from our team answers it here.',
      () => form.reset(),
    );
  }
  const items = programme === 'member' ? sales : assignments;
  return (
    <form className="stack" onSubmit={submit} aria-label="Ask a question">
      <label>
        About
        <select value={subject} onChange={(e) => setSubject(e.currentTarget.value)}>
          {subjects.map((s) => (
            <option key={s} value={s}>
              {DISPUTE_SUBJECT_WORDS[s]}
            </option>
          ))}
        </select>
      </label>
      {subject === 'missing_sale' ? (
        <label>
          Booking reference, if the traveller gave it to you <input name="bookingReference" maxLength={20} placeholder="C369-100123" />
        </label>
      ) : (
        items &&
        items.length > 0 &&
        subject !== 'other' && (
          <label>
            Which one
            <select name="item">
              <option value="">Choose</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.label}
                </option>
              ))}
            </select>
          </label>
        )
      )}
      <label>
        Your question <textarea name="message" required minLength={5} maxLength={2000} rows={3} />
      </label>
      {status}
      <button type="submit" className="small" disabled={busy}>
        Send
      </button>
    </form>
  );
}

export function ResignForm({ programme }: { programme: Programme }) {
  const { busy, send, status } = useSend();
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" className="secondary small" onClick={() => setOpen(true)}>
        Leave the {programme === 'member' ? 'Member Program' : 'Freelancer programme'}
      </button>
    );
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void send('POST', `/api/me/programme/${programme}/resign`, { reason: f.get('reason') }, 'You have left. Thank you for being part of it.', () => (window.location.href = '/customer'));
      }}
    >
      <p>You can leave at any time and nothing is owed. Your past records are kept; your ID is never given to anyone else.</p>
      <label>
        Why are you leaving? <input name="reason" required minLength={3} maxLength={500} />
      </label>
      {status}
      <button type="submit" className="small danger" disabled={busy}>
        Leave now
      </button>
    </form>
  );
}

/** A Freelancer's actions on one assignment: accept or decline an offer, submit or resubmit work. */
export function WorkActions({ w }: { w: WorkAssignment }) {
  const { busy, send, status } = useSend();
  let body: ReactNode = null;
  if (w.status === 'offered')
    body = (
      <div className="row-actions">
        <button type="button" className="small" disabled={busy} onClick={() => void send('POST', `/api/me/work/${w.id}/respond`, { action: 'accept' }, 'Accepted. The work is yours.')}>
          Accept this work
        </button>
        <button type="button" className="small secondary" disabled={busy} onClick={() => void send('POST', `/api/me/work/${w.id}/respond`, { action: 'decline' }, 'Declined.')}>
          Decline
        </button>
      </div>
    );
  else if (w.status === 'in_progress' || w.status === 'revision')
    body = (
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void send('POST', `/api/me/work/${w.id}/submit`, { note: f.get('note'), evidence: f.get('evidence') }, 'Submitted for review.');
        }}
      >
        <label>
          What you did <textarea name="note" required minLength={3} maxLength={2000} rows={2} />
        </label>
        <label>
          Where to find it (link or short description) <input name="evidence" maxLength={500} />
        </label>
        <button type="submit" className="small" disabled={busy}>
          {w.status === 'revision' ? 'Submit again' : 'Submit work'}
        </button>
      </form>
    );
  return (
    <>
      {body}
      {status}
    </>
  );
}
