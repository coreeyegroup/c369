import { DashboardHeader, LivePanel, PlannedPanels } from '../../components/Panels';
import { openWorkspace } from '../../lib/guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Member dashboard · Connect369' };

export default async function MemberDashboard() {
  const { account, ws, preview } = await openWorkspace('member');
  return (
    <main className="dash">
      <DashboardHeader ws={ws} preview={preview} />
      <div className="grid">
        <LivePanel title="Your status">
          <p data-testid="member-status">{account.roles.includes('member') ? 'Member role active. Enrolment and agreement open in Phase 4.' : 'Not a Member.'}</p>
        </LivePanel>
        <PlannedPanels panels={ws.planned} />
      </div>
    </main>
  );
}
