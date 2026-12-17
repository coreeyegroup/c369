/**
 * Member and Freelancer enrolment, agreements, sponsor, KYC, programme settings and disputes (0.24.0, DEC-34, build
 * plan Phase 4).
 * - A signed-in person enrols online (while the switch is on) by accepting the published agreement version (its text
 *   is hashed into agreement_acceptance) and confirming that no fee was paid and no purchase is needed. A second
 *   person approves (setting enrolment_approval); approval gives the role and, for Members, a Member ID. Staff can
 *   enter an enrolment for an existing account; another person approves it.
 * - The sponsor (who introduced a Member) is effective-dated and append-only, checked for cycles, and changed only by
 *   staff with a reason. It never creates money or points: Phase 5 Mentor Commission rules may read it later.
 * - KYC is PAN only, sealed with DATA_KEY; a different person verifies; revealing it is audited.
 * - Disputes from Members and Freelancers are answered by a different person.
 * Must never: take a fee or a purchase for enrolment, let anyone approve their own enrolment or KYC, store Aadhaar
 *   or bank numbers, or tell a Member anything about another Member beyond their sponsor's name and Member ID.
 * Consumers: ProgrammeController.
 */
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  AGREEMENT_SLUG, PROGRAMME_SETTING_SCHEMAS, type AgreementState, type Dispute, type Enrolment, type Programme, type ProgrammeMe, type ProgrammeSettingKey,
  type ProgrammeSettings, type StaffMember,
} from '@c369/contracts';
import { audit } from '../common/audit';
import { CONFIG, type Config } from '../config';
import { DatabaseService } from '../db/database.service';
import { IdentityService, loginWhere, type Principal, type RequestMeta } from '../identity/identity.service';
import { open, seal } from '../identity/mfa';
import { PagesService } from '../site/pages.service';
import { AttributionService } from './attribution.service';
import { findMember, loadProgrammeSettings } from './programme.common';

type Q = Pool | PoolClient;
const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

const toEnrolment = (r: Record<string, any>): Enrolment => ({
  id: r.id, programme: r.programme, status: r.status, via: r.via, profile: r.profile ?? {}, createdAt: r.created_at.toISOString(),
  decidedAt: r.decided_at ? r.decided_at.toISOString() : null, decisionNote: r.decision_note ?? null,
});

@Injectable()
export class ProgrammeService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CONFIG) private readonly cfg: Config,
    @Inject(PagesService) private readonly pages: PagesService,
  ) {}

  settings(): Promise<ProgrammeSettings> {
    return loadProgrammeSettings(this.db.pool);
  }

  async updateSetting(by: Principal, key: ProgrammeSettingKey, value: unknown, reason: string, meta: RequestMeta): Promise<ProgrammeSettings> {
    const parsed = PROGRAMME_SETTING_SCHEMAS[key].safeParse(value);
    if (!parsed.success) throw new BadRequestException(`Not a valid value for ${key}.`);
    await this.db.tx(async (c) => {
      const before = await c.query('SELECT value FROM programme_setting WHERE key = $1 FOR UPDATE', [key]);
      await c.query(
        `INSERT INTO programme_setting (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [key, JSON.stringify(parsed.data), by.id],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: 'programme.setting_changed', entityType: 'programme_setting', requestId: meta.requestId, reason, details: { key, before: before.rows[0]?.value ?? null, after: parsed.data } });
    });
    return this.settings();
  }

  /* ---------- The person's own view ---------- */

  private async agreement(q: Q, userId: string, programme: Programme): Promise<AgreementState & { body: string }> {
    const live = await this.pages.live(AGREEMENT_SLUG[programme]);
    const acc = await q.query('SELECT version_no, accepted_at FROM agreement_acceptance WHERE user_id = $1 AND slug = $2 ORDER BY accepted_at DESC, id DESC LIMIT 1', [userId, live.slug]);
    const a = acc.rows[0];
    return {
      slug: live.slug, title: live.title, versionNo: live.versionNo, effectiveDate: live.effectiveDate, body: live.body,
      acceptedVersionNo: a ? a.version_no : null, acceptedAt: a ? a.accepted_at.toISOString() : null, current: !!a && a.version_no === live.versionNo,
    };
  }

  private static async enrolmentOf(q: Q, userId: string, programme: Programme): Promise<Record<string, any> | null> {
    const { rows } = await q.query(`SELECT * FROM programme_enrolment WHERE user_id = $1 AND programme = $2 ORDER BY (status IN ('applied', 'active', 'suspended')) DESC, created_at DESC LIMIT 1`, [userId, programme]);
    return rows[0] ?? null;
  }

  static async sponsorOf(q: Q, memberId: string): Promise<{ id: string; name: string; memberId: string | null; since: string } | null> {
    const { rows } = await q.query(
      `SELECT s.sponsor_id, s.valid_from, u.display_name, u.member_code FROM member_sponsor s LEFT JOIN app_user u ON u.id = s.sponsor_id
        WHERE s.member_id = $1 AND s.valid_from <= now() ORDER BY s.valid_from DESC, s.id DESC LIMIT 1`,
      [memberId],
    );
    const r = rows[0];
    return r?.sponsor_id ? { id: r.sponsor_id, name: r.display_name, memberId: r.member_code, since: r.valid_from.toISOString() } : null;
  }

  async me(user: Principal): Promise<ProgrammeMe> {
    const s = await this.settings();
    const q = this.db.pool;
    const [me, fe, ma, fa, sp, kyc, code] = await Promise.all([
      ProgrammeService.enrolmentOf(q, user.id, 'member'), ProgrammeService.enrolmentOf(q, user.id, 'freelancer'),
      this.agreement(q, user.id, 'member'), this.agreement(q, user.id, 'freelancer'), ProgrammeService.sponsorOf(q, user.id),
      q.query('SELECT status, pan_last4, name_on_pan, submitted_at, note FROM programme_kyc WHERE user_id = $1', [user.id]),
      q.query('SELECT code FROM share_code WHERE user_id = $1', [user.id]),
    ]);
    const { body: _mb, ...memberAgreement } = ma;
    const { body: _fb, ...freelancerAgreement } = fa;
    const k = kyc.rows[0];
    return {
      settings: { memberEnrolment: s.member_enrolment, freelancerApplications: s.freelancer_applications, kycCollection: s.kyc_collection, sponsorAtEnrolment: s.sponsor_at_enrolment, inviteLinks: s.invite_links },
      member: {
        enrolment: me ? toEnrolment(me) : null, agreement: memberAgreement,
        sponsor: sp ? { name: sp.name.split(/\s+/)[0] ?? sp.name, memberId: sp.memberId, since: sp.since } : null,
        inviteCode: s.invite_links && me?.status === 'active' && user.roles.includes('member') ? (code.rows[0]?.code ?? null) : null,
      },
      freelancer: { enrolment: fe ? toEnrolment(fe) : null, agreement: freelancerAgreement },
      kyc: k ? { status: k.status, panLast4: k.pan_last4, nameOnPan: k.name_on_pan, submittedAt: k.submitted_at.toISOString(), note: k.note ?? null } : null,
    };
  }

  /** The first name behind a sponsor or invite code, so the applicant can check it before sending. */
  async sponsorName(code: string): Promise<{ name: string; memberId: string | null } | null> {
    const m = await findMember(this.db.pool, code);
    return m ? { name: m.name.split(/\s+/)[0] ?? m.name, memberId: m.memberId } : null;
  }

  private async accept(c: PoolClient, userId: string, programme: Programme, versionNo: number): Promise<void> {
    const a = await this.agreement(c, userId, programme);
    if (a.versionNo !== versionNo) throw new ConflictException('The agreement has changed since you opened it. Please read the current version.');
    await c.query('INSERT INTO agreement_acceptance (user_id, programme, slug, version_no, body_sha256) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING', [userId, programme, a.slug, a.versionNo, sha256(a.body)]);
  }

  async applyMember(user: Principal, input: { agreementVersion: number; sponsorCode: string; inviteCode: string; city: string; declarations: Record<string, boolean> }, meta: RequestMeta): Promise<Enrolment> {
    const s = await this.settings();
    if (!s.member_enrolment) throw new ForbiddenException('Online enrolment is not open yet. Please contact us.');
    return this.db.tx(async (c) => {
      await c.query(`SELECT pg_advisory_xact_lock(hashtextextended('c369.enrol.' || $1::text, 0))`, [user.id]);
      const open = await ProgrammeService.enrolmentOf(c, user.id, 'member');
      if (open && ['applied', 'active', 'suspended'].includes(open.status)) throw new ConflictException('You already have a Member enrolment.');
      let sponsor: string | null = null;
      let source: 'enrolment' | 'invitation' = 'enrolment';
      let invitedBy: string | null = null;
      if (input.inviteCode && s.invite_links) {
        const m = await findMember(c, input.inviteCode);
        if (m && m.id !== user.id) {
          invitedBy = m.id;
          sponsor = m.id;
          source = 'invitation';
        }
      }
      if (input.sponsorCode && s.sponsor_at_enrolment) {
        const m = await findMember(c, input.sponsorCode);
        if (!m) throw new BadRequestException('We could not find an active Member with that Member ID or code. Check it, or leave it empty.');
        if (m.id === user.id) throw new BadRequestException('You cannot name yourself as the person who introduced you.');
        sponsor = m.id;
        source = 'enrolment';
      }
      await this.accept(c, user.id, 'member', input.agreementVersion);
      const status = s.enrolment_approval ? 'applied' : 'active';
      const { rows } = await c.query(
        `INSERT INTO programme_enrolment (user_id, programme, status, via, declarations, profile, invited_by) VALUES ($1, 'member', $2, 'online', $3, $4, $5) RETURNING *`,
        [user.id, status, JSON.stringify({ ...input.declarations, at: new Date().toISOString() }), JSON.stringify({ city: input.city, sponsorId: sponsor, sponsorSource: source }), invitedBy],
      );
      await c.query(`INSERT INTO enrolment_event (enrolment_id, from_status, to_status, actor_id, reason) VALUES ($1, NULL, $2, $3, 'Applied online')`, [rows[0].id, status, user.id]);
      if (status === 'active') await ProgrammeService.activate(c, rows[0], null);
      await audit(c, { actorType: 'user', actorId: user.id, action: 'programme.applied', entityType: 'programme_enrolment', entityId: rows[0].id, requestId: meta.requestId, details: { programme: 'member', status, sponsor: !!sponsor, invited: !!invitedBy } });
      return toEnrolment(rows[0]);
    });
  }

  async applyFreelancer(user: Principal, input: { agreementVersion: number; city: string; skills: string[]; languages: string; about: string }, meta: RequestMeta): Promise<Enrolment> {
    const s = await this.settings();
    if (!s.freelancer_applications) throw new ForbiddenException('Freelancer applications are not open yet. Please contact us.');
    return this.db.tx(async (c) => {
      await c.query(`SELECT pg_advisory_xact_lock(hashtextextended('c369.enrol.' || $1::text, 0))`, [user.id]);
      const open = await ProgrammeService.enrolmentOf(c, user.id, 'freelancer');
      if (open && ['applied', 'active', 'suspended'].includes(open.status)) throw new ConflictException('You already have a Freelancer enrolment.');
      await this.accept(c, user.id, 'freelancer', input.agreementVersion);
      const status = s.enrolment_approval ? 'applied' : 'active';
      const { agreementVersion: _v, ...profile } = input;
      const { rows } = await c.query(
        `INSERT INTO programme_enrolment (user_id, programme, status, via, declarations, profile) VALUES ($1, 'freelancer', $2, 'online', $3, $4) RETURNING *`,
        [user.id, status, JSON.stringify({ at: new Date().toISOString() }), JSON.stringify(profile)],
      );
      await c.query(`INSERT INTO enrolment_event (enrolment_id, from_status, to_status, actor_id, reason) VALUES ($1, NULL, $2, $3, 'Applied online')`, [rows[0].id, status, user.id]);
      if (status === 'active') await ProgrammeService.activate(c, rows[0], null);
      await audit(c, { actorType: 'user', actorId: user.id, action: 'programme.applied', entityType: 'programme_enrolment', entityId: rows[0].id, requestId: meta.requestId, details: { programme: 'freelancer', status } });
      return toEnrolment(rows[0]);
    });
  }

  async acceptAgreement(user: Principal, programme: Programme, versionNo: number, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const e = await ProgrammeService.enrolmentOf(c, user.id, programme);
      if (!e || !['applied', 'active', 'suspended'].includes(e.status)) throw new NotFoundException('You are not enrolled in this programme.');
      await this.accept(c, user.id, programme, versionNo);
      await audit(c, { actorType: 'user', actorId: user.id, action: 'programme.agreement_accepted', entityType: 'programme_enrolment', entityId: e.id, requestId: meta.requestId, details: { programme, versionNo } });
    });
  }

  async updateProfile(user: Principal, profile: Record<string, unknown>, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const e = await ProgrammeService.enrolmentOf(c, user.id, 'freelancer');
      if (!e || !['applied', 'active', 'suspended'].includes(e.status)) throw new NotFoundException('You are not a Freelancer.');
      await c.query('UPDATE programme_enrolment SET profile = $2, updated_at = now() WHERE id = $1', [e.id, JSON.stringify(profile)]);
      await audit(c, { actorType: 'user', actorId: user.id, action: 'programme.profile_updated', entityType: 'programme_enrolment', entityId: e.id, requestId: meta.requestId });
    });
  }

  /** Leaving: the enrolment ends and the role is removed; the Member ID is kept and never reused. Nothing is owed. */
  async resign(user: Principal, programme: Programme, reason: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const e = await ProgrammeService.enrolmentOf(c, user.id, programme);
      if (!e || !['applied', 'active', 'suspended'].includes(e.status)) throw new NotFoundException('You are not enrolled in this programme.');
      await ProgrammeService.move(c, e, 'resigned', user.id, reason);
      await c.query('DELETE FROM user_role WHERE user_id = $1 AND role_code = $2', [user.id, programme]);
      await audit(c, { actorType: 'user', actorId: user.id, action: 'programme.resigned', entityType: 'programme_enrolment', entityId: e.id, requestId: meta.requestId, reason, details: { programme } });
    });
  }

  private static async move(c: PoolClient, e: Record<string, any>, to: string, by: string | null, reason: string): Promise<void> {
    await c.query('UPDATE programme_enrolment SET status = $2, updated_at = now() WHERE id = $1', [e.id, to]);
    await c.query('INSERT INTO enrolment_event (enrolment_id, from_status, to_status, actor_id, reason) VALUES ($1, $2, $3, $4, $5)', [e.id, e.status, to, by, reason]);
  }

  /** Gives the role (and a Member ID), and records the sponsor named at enrolment if it is still valid. */
  private static async activate(c: PoolClient, e: Record<string, any>, by: string | null): Promise<void> {
    await c.query('INSERT INTO user_role (user_id, role_code, granted_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [e.user_id, e.programme, by]);
    if (e.programme !== 'member') return;
    await IdentityService.giveMemberId(c, e.user_id);
    const sponsorId = e.profile?.sponsorId as string | null | undefined;
    if (!sponsorId) return;
    const has = await c.query('SELECT 1 FROM member_sponsor WHERE member_id = $1', [e.user_id]);
    if (has.rowCount) return; // a returning Member keeps their recorded sponsor history
    if (await ProgrammeService.wouldCycle(c, e.user_id, sponsorId)) return;
    await c.query('INSERT INTO member_sponsor (member_id, sponsor_id, source, reason, set_by) VALUES ($1, $2, $3, $4, $5)', [e.user_id, sponsorId, e.profile?.sponsorSource ?? 'enrolment', 'Named at enrolment', by]);
  }

  /** True when making `sponsorId` the sponsor of `memberId` would close a loop. */
  private static async wouldCycle(c: PoolClient, memberId: string, sponsorId: string): Promise<boolean> {
    let at: string | null = sponsorId;
    for (let i = 0; at && i < 10_000; i++) {
      if (at === memberId) return true;
      const up = await ProgrammeService.sponsorOf(c, at);
      at = up?.id ?? null;
    }
    return false;
  }

  /* ---------- Staff ---------- */

  private static needs(by: Principal, programme: Programme, member: string, freelancer: string): void {
    const perm = programme === 'member' ? member : freelancer;
    if (!by.permissions.includes(perm)) throw new ForbiddenException('You do not have the permission for this.');
  }

  async staffList(programme: Programme, status: string, q: string): Promise<StaffMember[]> {
    const { rows } = await this.db.pool.query(
      `SELECT DISTINCT ON (e.user_id) e.*, u.display_name, u.member_code, coalesce(u.email, u.username, u.mobile, '') AS login, ap.display_name AS applied_by_name,
              (SELECT a.version_no FROM agreement_acceptance a WHERE a.user_id = e.user_id AND a.programme = e.programme ORDER BY a.accepted_at DESC LIMIT 1) AS agreement_version,
              k.status AS kyc_status, k.pan_last4,
              (SELECT count(*)::int FROM member_sponsor s WHERE s.sponsor_id = e.user_id AND s.id = (SELECT s2.id FROM member_sponsor s2 WHERE s2.member_id = s.member_id ORDER BY s2.valid_from DESC, s2.id DESC LIMIT 1)) AS introduced,
              (SELECT count(*)::int FROM (SELECT DISTINCT ON (booking_id) member_id FROM sale_attribution ORDER BY booking_id, version_no DESC) x WHERE x.member_id = e.user_id) AS credited
         FROM programme_enrolment e JOIN app_user u ON u.id = e.user_id LEFT JOIN app_user ap ON ap.id = e.applied_by LEFT JOIN programme_kyc k ON k.user_id = e.user_id
        WHERE e.programme = $1 AND ($2 = '' OR e.status = $2)
          AND ($3 = '' OR u.display_name ILIKE $3 OR u.member_code ILIKE $3 OR u.email ILIKE $3 OR u.mobile ILIKE $3 OR u.username ILIKE $3)
        ORDER BY e.user_id, (e.status IN ('applied', 'active', 'suspended')) DESC, e.created_at DESC`,
      [programme, status, q ? `%${q}%` : ''],
    );
    const out: StaffMember[] = [];
    for (const r of rows) {
      const sp = programme === 'member' ? await ProgrammeService.sponsorOf(this.db.pool, r.user_id) : null;
      out.push({
        userId: r.user_id, enrolmentId: r.id, programme: r.programme, displayName: r.display_name, memberId: r.member_code, login: r.login, status: r.status, via: r.via,
        createdAt: r.created_at.toISOString(), appliedBy: r.applied_by_name ?? null, appliedById: r.applied_by ?? null,
        sponsor: sp ? { name: sp.name, memberId: sp.memberId, since: sp.since } : null, agreementVersion: r.agreement_version ?? null,
        kyc: r.kyc_status ?? null, kycLast4: r.pan_last4 ?? null, introduced: r.introduced, credited: r.credited, profile: r.profile ?? {}, declarations: r.declarations ?? {},
        decisionNote: r.decision_note ?? null,
      });
    }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async decide(by: Principal, enrolmentId: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT * FROM programme_enrolment WHERE id = $1 FOR UPDATE', [enrolmentId]);
      const e = rows[0];
      if (!e) throw new NotFoundException('Enrolment not found.');
      ProgrammeService.needs(by, e.programme, 'members.agreement.approve', 'freelancers.manage');
      if (e.status !== 'applied') throw new ConflictException('This enrolment is already decided.');
      if (e.user_id === by.id) throw new ForbiddenException('Nobody can approve their own enrolment.');
      if (e.applied_by === by.id) throw new ForbiddenException('Someone other than the person who entered this enrolment must decide it.');
      await c.query('UPDATE programme_enrolment SET decided_by = $2, decided_at = now(), decision_note = $3 WHERE id = $1', [e.id, by.id, note]);
      await ProgrammeService.move(c, e, approve ? 'active' : 'rejected', by.id, note);
      if (approve) await ProgrammeService.activate(c, e, by.id);
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'programme.approved' : 'programme.rejected', entityType: 'programme_enrolment', entityId: e.id, requestId: meta.requestId, reason: note, details: { programme: e.programme, userId: e.user_id } });
    });
  }

  async staffEnrol(by: Principal, input: { login: string; programme: Programme; note: string }, meta: RequestMeta): Promise<string> {
    ProgrammeService.needs(by, input.programme, 'members.enrolment.create', 'freelancers.manage');
    const s = await this.settings();
    return this.db.tx(async (c) => {
      const w = loginWhere(input.login);
      const u = w ? await c.query(`SELECT u.id FROM app_user u WHERE ${w.sql} AND u.status = 'active'`, [w.value]) : { rows: [] as any[] };
      if (!u.rows[0]) throw new NotFoundException('No active account has that email, mobile number, Member ID or user ID. The person creates an account first.');
      const userId: string = u.rows[0].id;
      if (userId === by.id) throw new ForbiddenException('Nobody can enrol themselves from the staff desk.');
      const open = await ProgrammeService.enrolmentOf(c, userId, input.programme);
      if (open && ['applied', 'active', 'suspended'].includes(open.status)) throw new ConflictException('This person already has an enrolment in this programme.');
      const status = s.enrolment_approval ? 'applied' : 'active';
      const { rows } = await c.query(
        `INSERT INTO programme_enrolment (user_id, programme, status, via, applied_by, declarations) VALUES ($1, $2, $3, 'staff', $4, $5) RETURNING *`,
        [userId, input.programme, status, by.id, JSON.stringify({ enteredBy: by.id, note: input.note })],
      );
      await c.query('INSERT INTO enrolment_event (enrolment_id, from_status, to_status, actor_id, reason) VALUES ($1, NULL, $2, $3, $4)', [rows[0].id, status, by.id, input.note]);
      if (status === 'active') await ProgrammeService.activate(c, rows[0], by.id);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'programme.entered_by_staff', entityType: 'programme_enrolment', entityId: rows[0].id, requestId: meta.requestId, reason: input.note, details: { programme: input.programme, userId } });
      return rows[0].id as string;
    });
  }

  async setStatus(by: Principal, userId: string, programme: Programme, action: 'suspend' | 'reinstate', reason: string, meta: RequestMeta): Promise<void> {
    ProgrammeService.needs(by, programme, 'members.status.suspend', 'freelancers.manage');
    if (userId === by.id) throw new ForbiddenException('Nobody can change their own programme status.');
    const s = await loadProgrammeSettings(this.db.pool);
    await this.db.tx(async (c) => {
      const e = await ProgrammeService.enrolmentOf(c, userId, programme);
      const from = action === 'suspend' ? 'active' : 'suspended';
      if (!e || e.status !== from) throw new ConflictException(action === 'suspend' ? 'Only an active enrolment can be suspended.' : 'Only a suspended enrolment can be reinstated.');
      await ProgrammeService.move(c, e, action === 'suspend' ? 'suspended' : 'active', by.id, reason);
      await audit(c, { actorType: 'user', actorId: by.id, action: `programme.${action === 'suspend' ? 'suspended' : 'reinstated'}`, entityType: 'programme_enrolment', entityId: e.id, requestId: meta.requestId, reason, details: { programme, userId } });
      if (programme === 'member') {
        const affected = await c.query(`SELECT DISTINCT booking_id FROM sale_attribution WHERE member_id = $1`, [userId]);
        for (const r of affected.rows) await AttributionService.refreshOne(c, r.booking_id, s);
      }
    });
  }

  async changeSponsor(by: Principal, memberUserId: string, sponsorCode: string, reason: string, meta: RequestMeta): Promise<void> {
    if (memberUserId === by.id) throw new ForbiddenException('Nobody can change their own sponsor.');
    await this.db.tx(async (c) => {
      await c.query(`SELECT pg_advisory_xact_lock(hashtextextended('c369.sponsor-tree', 0))`);
      const e = await ProgrammeService.enrolmentOf(c, memberUserId, 'member');
      if (!e) throw new NotFoundException('This person has no Member enrolment.');
      let sponsorId: string | null = null;
      if (sponsorCode) {
        const m = await findMember(c, sponsorCode, true);
        if (!m) throw new BadRequestException('No Member has that Member ID or code.');
        if (m.id === memberUserId) throw new BadRequestException('A Member cannot sponsor themselves.');
        if (await ProgrammeService.wouldCycle(c, memberUserId, m.id)) throw new BadRequestException('That would make a loop: the new sponsor was introduced, directly or further down, by this Member.');
        sponsorId = m.id;
      }
      const cur = await ProgrammeService.sponsorOf(c, memberUserId);
      if ((cur?.id ?? null) === sponsorId) throw new BadRequestException('That is already the sponsor.');
      await c.query(`INSERT INTO member_sponsor (member_id, sponsor_id, source, reason, set_by) VALUES ($1, $2, 'staff', $3, $4)`, [memberUserId, sponsorId, reason, by.id]);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'programme.sponsor_changed', entityType: 'app_user', entityId: memberUserId, requestId: meta.requestId, reason, details: { from: cur?.id ?? null, to: sponsorId } });
    });
  }

  async sponsorHistory(memberUserId: string) {
    const { rows } = await this.db.pool.query(
      `SELECT s.valid_from, s.source, s.reason, u.display_name AS sponsor, u.member_code, b.display_name AS set_by FROM member_sponsor s
         LEFT JOIN app_user u ON u.id = s.sponsor_id LEFT JOIN app_user b ON b.id = s.set_by WHERE s.member_id = $1 ORDER BY s.valid_from DESC, s.id DESC`,
      [memberUserId],
    );
    return rows.map((r) => ({ validFrom: r.valid_from.toISOString(), source: r.source, reason: r.reason, sponsor: r.sponsor ?? null, sponsorMemberId: r.member_code ?? null, setBy: r.set_by ?? null }));
  }

  /* ---------- KYC ---------- */

  private key(): Buffer {
    if (!this.cfg.dataKey) throw new ServiceUnavailableException('KYC is not set up on this server yet (DATA_KEY missing).');
    return this.cfg.dataKey;
  }

  async submitKyc(user: Principal, input: { pan: string; nameOnPan: string }, meta: RequestMeta): Promise<void> {
    const s = await this.settings();
    if (!s.kyc_collection) throw new ForbiddenException('KYC collection is not open yet.');
    const key = this.key();
    await this.db.tx(async (c) => {
      const enrolled = await c.query(`SELECT 1 FROM programme_enrolment WHERE user_id = $1 AND status IN ('applied', 'active', 'suspended')`, [user.id]);
      if (!enrolled.rowCount) throw new ForbiddenException('KYC is for Members and Freelancers.');
      const cur = await c.query('SELECT status FROM programme_kyc WHERE user_id = $1 FOR UPDATE', [user.id]);
      if (cur.rows[0]?.status === 'verified') throw new ConflictException('Your KYC is already verified. Contact us to change it.');
      await c.query(
        `INSERT INTO programme_kyc (user_id, pan_sealed, pan_last4, name_on_pan, status, submitted_by) VALUES ($1, $2, $3, $4, 'submitted', $1)
         ON CONFLICT (user_id) DO UPDATE SET pan_sealed = EXCLUDED.pan_sealed, pan_last4 = EXCLUDED.pan_last4, name_on_pan = EXCLUDED.name_on_pan,
           status = 'submitted', submitted_by = EXCLUDED.submitted_by, submitted_at = now(), decided_by = NULL, decided_at = NULL, note = NULL`,
        [user.id, seal(key, input.pan), input.pan.slice(-4), input.nameOnPan],
      );
      await audit(c, { actorType: 'user', actorId: user.id, action: 'kyc.submitted', entityType: 'app_user', entityId: user.id, requestId: meta.requestId });
    });
  }

  async kycList() {
    const { rows } = await this.db.pool.query(
      `SELECT k.user_id, k.status, k.pan_last4, k.name_on_pan, k.submitted_at, k.note, u.display_name, u.member_code, k.submitted_by
         FROM programme_kyc k JOIN app_user u ON u.id = k.user_id ORDER BY (k.status = 'submitted') DESC, k.submitted_at DESC LIMIT 300`,
    );
    return rows.map((r) => ({ userId: r.user_id, displayName: r.display_name, memberId: r.member_code, status: r.status, panLast4: r.pan_last4, nameOnPan: r.name_on_pan, submittedAt: r.submitted_at.toISOString(), note: r.note ?? null, submittedById: r.submitted_by ?? null }));
  }

  async kycDecide(by: Principal, userId: string, approve: boolean, note: string, meta: RequestMeta): Promise<void> {
    if (userId === by.id) throw new ForbiddenException('Nobody can verify their own KYC.');
    await this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT status, submitted_by FROM programme_kyc WHERE user_id = $1 FOR UPDATE', [userId]);
      if (!rows[0]) throw new NotFoundException('No KYC details for this person.');
      if (rows[0].status !== 'submitted') throw new ConflictException('These KYC details are already decided.');
      if (rows[0].submitted_by === by.id) throw new ForbiddenException('Someone other than the person who collected the details must verify them.');
      await c.query('UPDATE programme_kyc SET status = $2, decided_by = $3, decided_at = now(), note = $4 WHERE user_id = $1', [userId, approve ? 'verified' : 'rejected', by.id, note]);
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'kyc.verified' : 'kyc.rejected', entityType: 'app_user', entityId: userId, requestId: meta.requestId, reason: note });
    });
  }

  async kycReveal(by: Principal, userId: string, reason: string, meta: RequestMeta): Promise<{ pan: string }> {
    const key = this.key();
    return this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT pan_sealed FROM programme_kyc WHERE user_id = $1', [userId]);
      if (!rows[0]) throw new NotFoundException('No KYC details for this person.');
      await audit(c, { actorType: 'user', actorId: by.id, action: 'kyc.revealed', entityType: 'app_user', entityId: userId, requestId: meta.requestId, reason });
      return { pan: open(key, rows[0].pan_sealed) };
    });
  }

  /* ---------- Disputes ---------- */

  private static toDispute(r: Record<string, any>, staff: boolean): Dispute {
    return {
      id: r.id, number: r.number, programme: r.programme, subject: r.subject, bookingReference: staff ? (r.reference ?? r.booking_reference) : r.booking_reference, assignmentNumber: r.assignment_number ?? null,
      message: r.message, status: r.status, answer: r.answer ?? null, answeredAt: r.answered_at ? r.answered_at.toISOString() : null, createdAt: r.created_at.toISOString(),
      ...(staff ? { raisedBy: r.raised_by_name, raisedById: r.raised_by, bookingId: r.booking_id ?? null } : {}),
    };
  }

  async myDisputes(user: Principal): Promise<Dispute[]> {
    const { rows } = await this.db.pool.query(
      `SELECT d.*, w.number AS assignment_number FROM programme_dispute d LEFT JOIN work_assignment w ON w.id = d.assignment_id WHERE d.raised_by = $1 ORDER BY d.created_at DESC`,
      [user.id],
    );
    return rows.map((r) => ProgrammeService.toDispute(r, false));
  }

  async raiseDispute(user: Principal, input: { programme: Programme; subject: string; saleId?: string; assignmentId?: string; bookingReference: string; message: string }, meta: RequestMeta): Promise<Dispute> {
    if (!user.roles.includes(input.programme)) throw new ForbiddenException(input.programme === 'member' ? 'This is for Members.' : 'This is for Freelancers.');
    return this.db.tx(async (c) => {
      let bookingId: string | null = null;
      if (input.saleId) {
        const a = await c.query(`SELECT booking_id FROM sale_attribution WHERE id = $1 AND member_id = $2`, [input.saleId, user.id]);
        if (!a.rows[0]) throw new NotFoundException('Sale not found.');
        bookingId = a.rows[0].booking_id;
      }
      if (input.assignmentId) {
        const w = await c.query('SELECT 1 FROM work_assignment WHERE id = $1 AND freelancer_id = $2', [input.assignmentId, user.id]);
        if (!w.rowCount) throw new NotFoundException('Assignment not found.');
      }
      const { rows } = await c.query(
        `INSERT INTO programme_dispute (number, programme, raised_by, subject, booking_id, booking_reference, assignment_id, message)
         VALUES ('Q-' || lpad(nextval('programme_dispute_seq')::text, 6, '0'), $1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [input.programme, user.id, input.subject, bookingId, input.bookingReference, input.assignmentId ?? null, input.message],
      );
      await audit(c, { actorType: 'user', actorId: user.id, action: 'programme.dispute_raised', entityType: 'programme_dispute', entityId: rows[0].id, requestId: meta.requestId, details: { subject: input.subject } });
      return ProgrammeService.toDispute(rows[0], false);
    });
  }

  async staffDisputes(by: Principal): Promise<Dispute[]> {
    const progs = [by.permissions.includes('members.profile.read') || by.permissions.includes('attribution.read') ? 'member' : null, by.permissions.includes('freelancers.read') ? 'freelancer' : null].filter(Boolean);
    const { rows } = await this.db.pool.query(
      `SELECT d.*, u.display_name AS raised_by_name, b.reference, w.number AS assignment_number FROM programme_dispute d JOIN app_user u ON u.id = d.raised_by
         LEFT JOIN booking b ON b.id = d.booking_id LEFT JOIN work_assignment w ON w.id = d.assignment_id
        WHERE d.programme = ANY($1) ORDER BY (d.status = 'open') DESC, d.created_at DESC LIMIT 300`,
      [progs],
    );
    return rows.map((r) => ProgrammeService.toDispute(r, true));
  }

  async answerDispute(by: Principal, id: string, answer: string, close: boolean, meta: RequestMeta): Promise<void> {
    await this.db.tx(async (c) => {
      const { rows } = await c.query('SELECT * FROM programme_dispute WHERE id = $1 FOR UPDATE', [id]);
      const d = rows[0];
      if (!d) throw new NotFoundException('Question not found.');
      const may = d.programme === 'member' ? ['members.profile.update', 'attribution.links.manage', 'attribution.override.approve'].some((p) => by.permissions.includes(p)) : by.permissions.includes('freelancers.manage');
      if (!may) throw new ForbiddenException('You do not have the permission for this.');
      if (d.raised_by === by.id) throw new ForbiddenException('Someone else must answer your own question.');
      if (d.status === 'closed') throw new ConflictException('This question is closed.');
      await c.query('UPDATE programme_dispute SET answer = $2, answered_by = $3, answered_at = now(), status = $4 WHERE id = $1', [id, answer, by.id, close ? 'closed' : 'answered']);
      await audit(c, { actorType: 'user', actorId: by.id, action: 'programme.dispute_answered', entityType: 'programme_dispute', entityId: id, requestId: meta.requestId, details: { close } });
    });
  }
}
