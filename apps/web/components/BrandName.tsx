/**
 * The business name as a word mark (0.11.0, DEC-21): trailing digits take the accent colour ("Connect" + "369").
 * The name comes from the Website settings, so a renamed business still renders; a name without digits is plain.
 * Must never: change the name's text (screen readers and search read exactly the setting).
 */
export function BrandName({ name }: { name: string }) {
  const m = /^(.*?)(\d+)$/.exec(name);
  if (!m || !m[1]) return <span className="wordmark">{name}</span>;
  return (
    <span className="wordmark">
      {m[1]}
      <span className="accent">{m[2]}</span>
    </span>
  );
}
