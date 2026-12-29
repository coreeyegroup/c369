'use client';
/**
 * Share a journey and keep a shortlist (0.17.0, DEC-27): WhatsApp, the phone's own share sheet where it has one,
 * copy link, and a heart that saves the tour to a shortlist kept in this browser only (no account needed).
 * 0.21.0 (DEC-31): a signed-in Member's buttons share their own link (/s/<code>?to=/tours/<code>), so a booking made
 * from it records that they shared it; everyone else shares the plain tour address. The price is the same either way.
 * 0.27.0 (DEC-38): `shareOnly` leaves out the shortlist parts, for the Member's Share page.
 * Must never: send the shortlist anywhere (it stays in localStorage), or share anything but the public tour address
 * (or the Member's own link to it).
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';

const KEY = 'c369.shortlist';
export function readShortlist(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 50) : [];
  } catch {
    return [];
  }
}
export function writeShortlist(codes: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(codes.slice(0, 50)));
    window.dispatchEvent(new Event('c369-shortlist'));
  } catch {
    /* private mode: the shortlist simply does not persist */
  }
}

export function ShortlistButton({ code, title }: { code: string; title: string }) {
  const [saved, setSaved] = useState(false);
  useEffect(() => setSaved(readShortlist().includes(code)), [code]);
  function toggle() {
    const list = readShortlist();
    const next = list.includes(code) ? list.filter((c) => c !== code) : [code, ...list];
    writeShortlist(next);
    setSaved(next.includes(code));
  }
  return (
    <button type="button" className={`icon-btn heart${saved ? ' on' : ''}`} aria-pressed={saved} onClick={toggle} aria-label={saved ? `Remove ${title} from your shortlist` : `Save ${title} to your shortlist`}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8">
        <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" strokeLinejoin="round" />
      </svg>
      <span>{saved ? 'Saved' : 'Save'}</span>
    </button>
  );
}

export function ShareTools({ code, title, price, by, shareOnly = false }: { code: string; title: string; price: string; by?: string; shareOnly?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [native, setNative] = useState(false);
  const [origin, setOrigin] = useState('');
  useEffect(() => {
    setNative(typeof navigator !== 'undefined' && 'share' in navigator);
    setOrigin(window.location.origin);
  }, []);
  const path = by ? `/s/${by}?to=${encodeURIComponent(`/tours/${code}`)}` : `/tours/${code}`;
  const url = () => `${origin || window.location.origin}${path}`;
  const text = `${title}, from ${price} per person`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="share-tools" role="group" aria-label={shareOnly ? `Share ${title}` : 'Share and save'}>
      {!shareOnly && <ShortlistButton code={code} title={title} />}
      <a className="icon-btn" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${origin}${path}`)}`} rel="noopener noreferrer" target="_blank">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8z" />
        </svg>
        <span>WhatsApp</span>
      </a>
      {native ? (
        <button type="button" className="icon-btn" onClick={() => navigator.share({ title, text, url: url() }).catch(() => undefined)}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M12 3v12M7 8l5-5 5 5M5 13v6h14v-6" />
          </svg>
          <span>Share</span>
        </button>
      ) : (
        <button type="button" className="icon-btn" onClick={copy}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
          </svg>
          <span>{copied ? 'Link copied' : 'Copy link'}</span>
        </button>
      )}
      <span className="sr-only" role="status">
        {copied ? 'Link copied' : ''}
      </span>
      {!shareOnly && (
        <Link className="icon-btn quiet" href="/shortlist">
          <span>Your shortlist</span>
        </Link>
      )}
    </div>
  );
}
