/**
 * Website pages (0.10.0, DEC-20): about, help and legal pages as versioned texts.
 * - A person with site.pages.edit writes one open draft per page and submits it; a different person with
 *   site.pages.publish publishes or returns it (the editor and the submitter can never publish their own version).
 * - The public sees the newest published version whose effective date (India) has come; before any, the standard
 *   text of this release (version 0, DEFAULT_PAGE_BODIES). Published versions are never changed or deleted.
 * Must never: publish without a second person, change a published version, or serve a draft to the public.
 * Consumers: PagesController (public pages, Website pages screen).
 */
import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { SITE_PAGES, type PageVersion, type SitePageAdmin, type SitePagePublic, type SitePageSlug } from '@c369/contracts';
import { audit } from '../common/audit';
import { DatabaseService } from '../db/database.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { DEFAULT_PAGE_BODIES } from './pages.defaults';

const COLUMNS = `v.id, v.slug, v.version_no, v.title, v.body, to_char(v.effective_date, 'YYYY-MM-DD') AS effective_date, v.status,
  ue.display_name AS edited_by, v.edited_by::text AS edited_by_id, us.display_name AS submitted_by, v.submitted_by::text AS submitted_by_id, v.submit_note, ud.display_name AS decided_by, v.decision_note, v.updated_at, v.decided_at`;
const FROM = `site_page_version v LEFT JOIN app_user ue ON ue.id = v.edited_by LEFT JOIN app_user us ON us.id = v.submitted_by LEFT JOIN app_user ud ON ud.id = v.decided_by`;

const toVersion = (r: Record<string, any>): PageVersion => ({
  id: r.id, slug: r.slug, versionNo: r.version_no, title: r.title, body: r.body, effectiveDate: r.effective_date, status: r.status,
  editedBy: r.edited_by ?? null, editedById: r.edited_by_id ?? null, submittedBy: r.submitted_by ?? null, submittedById: r.submitted_by_id ?? null, submitNote: r.submit_note, decidedBy: r.decided_by ?? null, decisionNote: r.decision_note,
  updatedAt: r.updated_at.toISOString(), decidedAt: r.decided_at ? r.decided_at.toISOString() : null,
});

export const defaultPage = (slug: SitePageSlug): SitePagePublic => ({
  slug, title: SITE_PAGES.find((p) => p.slug === slug)!.title, body: DEFAULT_PAGE_BODIES[slug], versionNo: 0, effectiveDate: null,
});

@Injectable()
export class PagesService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  /** The page as the public sees it today. */
  async live(slug: SitePageSlug): Promise<SitePagePublic> {
    const { rows } = await this.db.pool.query(
      `SELECT slug, title, body, version_no, to_char(effective_date, 'YYYY-MM-DD') AS effective_date FROM site_page_version
        WHERE slug = $1 AND status = 'published' AND effective_date <= (now() AT TIME ZONE 'Asia/Kolkata')::date
        ORDER BY version_no DESC LIMIT 1`,
      [slug],
    );
    const r = rows[0];
    return r ? { slug, title: r.title, body: r.body, versionNo: r.version_no, effectiveDate: r.effective_date } : defaultPage(slug);
  }

  async admin(slug: SitePageSlug): Promise<SitePageAdmin> {
    const { rows } = await this.db.pool.query(`SELECT ${COLUMNS} FROM ${FROM} WHERE v.slug = $1 ORDER BY v.version_no DESC`, [slug]);
    return { slug, live: await this.live(slug), versions: rows.map(toVersion) };
  }

  async adminAll(): Promise<SitePageAdmin[]> {
    return Promise.all(SITE_PAGES.map((p) => this.admin(p.slug)));
  }

  private async lockPage(c: PoolClient, slug: string): Promise<void> {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`site_page:${slug}`]);
  }

  /** Writes the open draft (creating it as the next version when there is none). */
  async saveDraft(by: Principal, slug: SitePageSlug, d: { title: string; body: string; effectiveDate: string }, meta: RequestMeta): Promise<SitePageAdmin> {
    await this.db.tx(async (c) => {
      await this.lockPage(c, slug);
      const open = await c.query(`SELECT id, status, version_no FROM site_page_version WHERE slug = $1 AND status IN ('draft', 'submitted') FOR UPDATE`, [slug]);
      if (open.rows[0]?.status === 'submitted') throw new ConflictException('A version is waiting for review. Ask the reviewer to publish or return it first.');
      let versionNo: number;
      if (open.rows[0]) {
        versionNo = open.rows[0].version_no;
        await c.query('UPDATE site_page_version SET title = $2, body = $3, effective_date = $4, edited_by = $5, updated_at = now() WHERE id = $1', [open.rows[0].id, d.title, d.body, d.effectiveDate, by.id]);
      } else {
        const next = await c.query('SELECT coalesce(max(version_no), 0) + 1 AS n FROM site_page_version WHERE slug = $1', [slug]);
        versionNo = next.rows[0].n;
        await c.query('INSERT INTO site_page_version (slug, version_no, title, body, effective_date, edited_by) VALUES ($1, $2, $3, $4, $5, $6)', [slug, versionNo, d.title, d.body, d.effectiveDate, by.id]);
      }
      await audit(c, { actorType: 'user', actorId: by.id, action: 'site.page_draft_saved', entityType: 'site_page', requestId: meta.requestId, details: { slug, version: versionNo, effectiveDate: d.effectiveDate } });
    });
    return this.admin(slug);
  }

  async submit(by: Principal, slug: SitePageSlug, note: string, meta: RequestMeta): Promise<SitePageAdmin> {
    await this.db.tx(async (c) => {
      await this.lockPage(c, slug);
      const r = await c.query(`UPDATE site_page_version SET status = 'submitted', submitted_by = $2, submit_note = $3, updated_at = now() WHERE slug = $1 AND status = 'draft' RETURNING version_no`, [slug, by.id, note]);
      if (!r.rowCount) throw new NotFoundException('There is no draft of this page to submit.');
      await audit(c, { actorType: 'user', actorId: by.id, action: 'site.page_submitted', entityType: 'site_page', requestId: meta.requestId, reason: note || undefined, details: { slug, version: r.rows[0].version_no } });
    });
    return this.admin(slug);
  }

  /** Publish or return a submitted version: never by the person who edited or submitted it. */
  async decide(by: Principal, slug: SitePageSlug, versionId: string, approve: boolean, note: string, meta: RequestMeta): Promise<SitePageAdmin> {
    await this.db.tx(async (c) => {
      await this.lockPage(c, slug);
      const { rows } = await c.query('SELECT status, version_no, edited_by::text, submitted_by::text FROM site_page_version WHERE id = $1 AND slug = $2 FOR UPDATE', [versionId, slug]);
      const v = rows[0];
      if (!v || v.status !== 'submitted') throw new NotFoundException('No version of this page is waiting for review.');
      if (v.edited_by === by.id || v.submitted_by === by.id) throw new ForbiddenException('Someone else must review and publish a page version you wrote or submitted.');
      await c.query('UPDATE site_page_version SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4, updated_at = now() WHERE id = $1', [versionId, approve ? 'published' : 'returned', by.id, note]);
      await audit(c, { actorType: 'user', actorId: by.id, action: approve ? 'site.page_published' : 'site.page_returned', entityType: 'site_page', requestId: meta.requestId, reason: note || undefined, details: { slug, version: v.version_no } });
    });
    return this.admin(slug);
  }
}
