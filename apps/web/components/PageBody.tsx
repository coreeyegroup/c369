/**
 * Shows the text of a website page (0.10.0, DEC-20): a blank line separates blocks; "## " starts a heading; a block
 * whose lines all start with "- " is a list; anything else is a paragraph (line breaks kept). 0.17.0: "### " starts a
 * smaller heading (a question on Help), and each heading gets an id from its words so a link can point at it.
 * Must never: render HTML from the text (React escapes every string; there is no dangerouslySetInnerHTML).
 */
import { Fragment } from 'react';

const anchor = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

export function PageBody({ body }: { body: string }) {
  const blocks = body.replace(/\r\n/g, '\n').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="page-body">
      {blocks.map((b, i) => {
        if (b.startsWith('### ')) return <h3 key={i} id={anchor(b.slice(4))}>{b.slice(4)}</h3>;
        if (b.startsWith('## ')) return <h2 key={i} id={anchor(b.slice(3))}>{b.slice(3)}</h2>;
        const lines = b.split('\n');
        if (lines.every((l) => l.startsWith('- '))) {
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{l.slice(2)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={i}>
            {lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {l}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
