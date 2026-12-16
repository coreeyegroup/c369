/**
 * Public website texts (0.9.0, DEC-19): business name, tagline, introduction, contact details and featured tours.
 * Each is a setting with a standard default (DEFAULT_SITE_SETTINGS); a person with system.settings.configure changes
 * one at a time with a reason, and every change is audited with its old and new value.
 * Must never: hold secrets or anything private (the whole set is public), or accept a value its schema refuses.
 * Consumers: SiteController (home page, footer, Website settings page), NotifyService (email signature, reply-to).
 */
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { stockPhoto, DEFAULT_SITE_SETTINGS, SITE_SETTING_KEYS, SITE_SETTING_SCHEMAS, type SiteSettingKey, type SiteSettings } from '@c369/contracts';
import { audit } from '../common/audit';
import { DatabaseService } from '../db/database.service';
import type { Principal, RequestMeta } from '../identity/identity.service';

export async function loadSiteSettings(q: Pool | PoolClient): Promise<SiteSettings> {
  const { rows } = await q.query('SELECT key, value FROM site_setting');
  const out: Record<string, unknown> = { ...DEFAULT_SITE_SETTINGS };
  for (const r of rows) {
    if (!(SITE_SETTING_KEYS as string[]).includes(r.key)) continue;
    const parsed = SITE_SETTING_SCHEMAS[r.key as SiteSettingKey].safeParse(r.value);
    if (parsed.success) out[r.key] = parsed.data;
  }
  return out as SiteSettings;
}

@Injectable()
export class SiteService {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  settings(): Promise<SiteSettings> {
    return loadSiteSettings(this.db.pool);
  }

  async update(by: Principal, key: SiteSettingKey, value: unknown, reason: string, meta: RequestMeta): Promise<SiteSettings> {
    const parsed = SITE_SETTING_SCHEMAS[key].safeParse(value);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues[0]?.message ? `Not a valid value: ${parsed.error.issues[0].message}` : 'Not a valid value.');
    await this.db.tx(async (c) => {
      // The Private Travel banner must be a photo in the library; choosing it makes it public (MediaService.read).
      if (key === 'private_photo' && parsed.data && !(await c.query('SELECT 1 FROM media_asset WHERE id = $1', [parsed.data])).rowCount)
        throw new BadRequestException('No photo in the library has this id. Upload it on a tour first, then copy its image address.');
      // 0.18.0 (DEC-28): every uploaded photo the library shows must exist; showing it makes it public.
      if (key === 'site_photos') {
        const ids = [...new Set((parsed.data as { src: string }[]).map((p) => p.src.toLowerCase()).filter((x) => !x.startsWith('stock:')))];
        if (ids.length && (await c.query('SELECT 1 FROM media_asset WHERE id = ANY($1::uuid[])', [ids])).rowCount !== ids.length)
          throw new BadRequestException('A photo in the library has an id that no uploaded photo has. Upload it first, then choose it.');
        const unknown = (parsed.data as { src: string }[]).find((p) => p.src.startsWith('stock:') && !stockPhoto(p.src.slice(6)));
        if (unknown) throw new BadRequestException(`There is no stand-in photo called ${unknown.src.slice(6)}.`);
      }
      const before = await c.query('SELECT value FROM site_setting WHERE key = $1 FOR UPDATE', [key]);
      await c.query(
        `INSERT INTO site_setting (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [key, JSON.stringify(parsed.data), by.id],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: 'site.setting_changed', entityType: 'site_setting', requestId: meta.requestId, reason, details: { key, before: before.rows[0]?.value ?? null, after: parsed.data } });
    });
    return this.settings();
  }
}
