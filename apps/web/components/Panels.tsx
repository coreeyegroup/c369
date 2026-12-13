/**
 * Dashboard building blocks. PlannedPanel shows what a panel will contain and which build-plan phase brings it,
 * with an empty state instead of invented numbers.
 */
import type { Panel, Workspace } from '../lib/workspaces';

export function DashboardHeader({ ws, preview, children }: { ws: Workspace; preview: boolean; children?: React.ReactNode }) {
  return (
    <header className="dash-head">
      <h1>{ws.title} dashboard</h1>
      <p>{ws.summary}</p>
      {preview && (
        <p className="banner" role="status">
          Preview: you don&apos;t hold the {ws.title} role. Panels show their layout only.
        </p>
      )}
      {ws.note && <p className="note">{ws.note}</p>}
      {children}
    </header>
  );
}

export function PlannedPanel({ panel }: { panel: Panel }) {
  return (
    <section className="panel planned" aria-label={panel.title}>
      <div className="panel-head">
        <h2>{panel.title}</h2>
        <span className="tag">Phase {panel.phase}</span>
      </div>
      <p>{panel.contents}</p>
      <p className="empty">Nothing here yet. This arrives with Phase {panel.phase} of the build plan.</p>
    </section>
  );
}

export function PlannedPanels({ panels }: { panels: Panel[] }) {
  return (
    <>
      {panels.map((p) => (
        <PlannedPanel key={p.title} panel={p} />
      ))}
    </>
  );
}

export function LivePanel({ title, children, wide }: { title: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={`panel live${wide ? ' wide' : ''}`} aria-label={title}>
      <div className="panel-head">
        <h2>{title}</h2>
        <span className="tag live">Live</span>
      </div>
      {children}
    </section>
  );
}
