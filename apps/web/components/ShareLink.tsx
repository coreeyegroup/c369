'use client';
/**
 * A Member's own link with a copy button (0.21.0, DEC-31). Shows the full address on this site.
 * Must never: add anything to the link but the Member's code, or promise any earning.
 * Consumers: the Member dashboard.
 */
import { useEffect, useState } from 'react';

export function ShareLink({ path }: { path: string }) {
  const [origin, setOrigin] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => setOrigin(window.location.origin), []);
  const url = `${origin}${path}`;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="share-link">
      <label>
        <span>Your link</span>
        <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} data-testid="share-link" />
      </label>
      <button type="button" onClick={copy}>
        {copied ? 'Copied' : 'Copy link'}
      </button>
      <span className="sr-only" role="status">
        {copied ? 'Link copied' : ''}
      </span>
    </div>
  );
}
