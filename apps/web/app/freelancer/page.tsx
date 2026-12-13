import { DashboardHeader, LivePanel, PlannedPanels } from '../../components/Panels';
import { openWorkspace } from '../../lib/guard';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Freelancer dashboard · Connect369' };

export default async function FreelancerDashboard() {
  const { account, ws, preview } = await openWorkspace('freelancer');
  return (
    <main className="dash">
      <DashboardHeader ws={ws} preview={preview} />
      <div className="grid">
        <LivePanel title="Your status">
          <p>{account.roles.includes('freelancer') ? 'Freelancer role active. Onboarding and assignments open in Phase 4.' : 'Not a Freelancer.'}</p>
        </LivePanel>
        <PlannedPanels panels={ws.planned} />
      </div>
    </main>
  );
}
