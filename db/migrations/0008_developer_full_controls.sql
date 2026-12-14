-- 0008_developer_full_controls: the owner's decision of 14 Dec 2026 (DEC-18): "keep every control with developer along
-- with admin and staff". The Developer built-in set gains every permission in the catalogue, so a Developer can work
-- every screen (tours, booking desk, booking options, later modules) next to Admin and staff, except the approving or
-- releasing side of each separation-of-duties pair (AGENTS.md §4 rule 6: one person never prepares and approves money,
-- KYC or journals). Those stay with the Owner and Independent approver. Approve, release and reveal permissions still
-- need two-step sign-in (DEC-16 setting). Additive only: grants are added, nothing is removed.
INSERT INTO permission_set_grant (version_id, permission_code)
SELECT v.id, p.code
  FROM permission_set s
  JOIN permission_set_version v ON v.set_id = s.id AND v.status = 'published'
  CROSS JOIN permission p
 WHERE s.code = 'developer'
   AND p.code NOT IN ('payouts.batch.approve', 'payouts.batch.release', 'plans.approve', 'refunds.approve',
                      'members.kyc.approve', 'adjustments.approve', 'ledger.journal.post')
ON CONFLICT DO NOTHING;

UPDATE permission_set
   SET description = 'Software team super administrator: every control on every screen, except approving or releasing what the same person could prepare (separation of duties).'
 WHERE code = 'developer' AND built_in;

UPDATE role
   SET description = 'Super administrator for the software team: every account, role, dashboard and control; cannot grant roles to self or approve money it could prepare.'
 WHERE code = 'developer';

-- The 0002 text said Booking operators publish departures; publishing needs a second person (DEC-17).
UPDATE role
   SET description = 'Drafts tours and departures, submits them for review and works the booking desk; a second person publishes.'
 WHERE code = 'booking_operator';
