/**
 * Tour photos (0.9.0, DEC-19): staff upload JPEG, PNG or WebP files into a tour's photo library; a version lists the
 * photos it shows (tour_version.images) and goes through the normal review, so a photo reaches the public only once a
 * second person publishes a version that shows it.
 * - The file type is read from the bytes, not trusted from the browser; the size limit is MEDIA_MAX_MB.
 * - Files are stored by their SHA-256, so the same photo uploaded twice is stored once.
 * - 0.15.0 (DEC-25): the photo chosen as the Private Travel banner (Website setting private_photo, set only by
 *   system.settings.configure and audited) is public too.
 * - 0.18.0 (DEC-28): the site photo library. Staff with system.settings.configure upload photos without a tour
 *   (purpose site_photo); a photo is public once the Website setting site_photos shows it. Photos named in the older
 *   region_photos and team settings are public too (they were chosen for public pages in 0.17.0).
 * Must never: serve a photo that no published version shows (or the chosen banner) to someone without catalogue access, store anything
 * that is not one of the three image types, or let a version show another tour's photo.
 * Consumers: MediaController, CatalogService (checks a draft's photos).
 */
import { BadRequestException, Inject, Injectable, NotFoundException, PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { mediaUrl, type MediaAsset, type TourImage } from '@c369/contracts';
import { audit } from '../common/audit';
import { CONFIG, type Config } from '../config';
import { DatabaseService } from '../db/database.service';
import type { Principal, RequestMeta } from '../identity/identity.service';
import { keyFor, MEDIA_STORE, type MediaStore } from './media.store';

const CATALOGUE_READ = ['catalog.read', 'catalog.tours.update', 'catalog.publish'];

/** The real type of an image from its first bytes; null when it is not JPEG, PNG or WebP. */
export function sniffImage(b: Buffer): { type: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' } | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: 'image/jpeg', ext: 'jpg' };
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { type: 'image/png', ext: 'png' };
  if (b.length >= 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return { type: 'image/webp', ext: 'webp' };
  return null;
}

const toAsset = (r: Record<string, any>): MediaAsset => ({ id: r.id, url: mediaUrl(r.id), contentType: r.content_type, bytes: r.bytes, originalName: r.original_name, createdAt: r.created_at.toISOString() });

/** Every photo a draft shows must be in that tour's own library. */
export async function checkTourImages(c: Pool | PoolClient, packageId: string, images: TourImage[]): Promise<void> {
  if (!images.length) return;
  const { rows } = await c.query('SELECT id::text FROM media_asset WHERE package_id = $1 AND id = ANY($2::uuid[])', [packageId, images.map((i) => i.id)]);
  if (rows.length !== images.length) throw new BadRequestException('A photo in this draft is not in this tour’s photo library. Upload it to this tour first.');
}

@Injectable()
export class MediaService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(MEDIA_STORE) private readonly store: MediaStore,
    @Inject(CONFIG) private readonly cfg: Config,
  ) {}

  async upload(by: Principal, packageId: string, data: unknown, originalName: string, meta: RequestMeta): Promise<MediaAsset> {
    if (!Buffer.isBuffer(data) || data.length === 0) throw new UnsupportedMediaTypeException('Upload a JPEG, PNG or WebP photo.');
    if (data.length > this.cfg.mediaMaxBytes) throw new PayloadTooLargeException(`The photo is larger than ${Math.round(this.cfg.mediaMaxBytes / 1048576)} MB. Save it smaller and try again.`);
    const kind = sniffImage(data);
    if (!kind) throw new UnsupportedMediaTypeException('Only JPEG, PNG or WebP photos can be uploaded.');
    const pkg = await this.db.pool.query('SELECT 1 FROM tour_package WHERE id = $1 AND status = $2', [packageId, 'active']);
    if (!pkg.rowCount) throw new NotFoundException('Tour not found.');
    const sha = createHash('sha256').update(data).digest();
    const same = await this.db.pool.query('SELECT * FROM media_asset WHERE package_id = $1 AND sha256 = $2', [packageId, sha]);
    if (same.rows[0]) return toAsset(same.rows[0]);
    const key = keyFor(sha.toString('hex'), kind.ext);
    await this.store.put(key, data);
    const name = originalName.replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 120);
    const row = await this.db.tx(async (c) => {
      const { rows } = await c.query(
        'INSERT INTO media_asset (package_id, storage_key, content_type, bytes, sha256, original_name, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *',
        [packageId, key, kind.type, data.length, sha, name, by.id],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: 'media.uploaded', entityType: 'media_asset', entityId: rows[0].id, requestId: meta.requestId, details: { packageId, bytes: data.length, type: kind.type, store: this.store.name } });
      return rows[0];
    });
    return toAsset(row);
  }

  /** A photo for the site photo library (0.18.0): same checks as a tour photo, held without a tour. */
  async uploadSite(by: Principal, data: unknown, originalName: string, meta: RequestMeta): Promise<MediaAsset> {
    if (!Buffer.isBuffer(data) || data.length === 0) throw new UnsupportedMediaTypeException('Upload a JPEG, PNG or WebP photo.');
    if (data.length > this.cfg.mediaMaxBytes) throw new PayloadTooLargeException(`The photo is larger than ${Math.round(this.cfg.mediaMaxBytes / 1048576)} MB. Save it smaller and try again.`);
    const kind = sniffImage(data);
    if (!kind) throw new UnsupportedMediaTypeException('Only JPEG, PNG or WebP photos can be uploaded.');
    const sha = createHash('sha256').update(data).digest();
    const same = await this.db.pool.query("SELECT * FROM media_asset WHERE purpose = 'site_photo' AND sha256 = $1", [sha]);
    if (same.rows[0]) return toAsset(same.rows[0]);
    const key = keyFor(sha.toString('hex'), kind.ext);
    await this.store.put(key, data);
    const name = originalName.replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 120);
    const row = await this.db.tx(async (c) => {
      const { rows } = await c.query(
        "INSERT INTO media_asset (package_id, purpose, storage_key, content_type, bytes, sha256, original_name, uploaded_by) VALUES (NULL, 'site_photo', $1, $2, $3, $4, $5, $6) RETURNING *",
        [key, kind.type, data.length, sha, name, by.id],
      );
      await audit(c, { actorType: 'user', actorId: by.id, action: 'media.uploaded', entityType: 'media_asset', entityId: rows[0].id, requestId: meta.requestId, details: { purpose: 'site_photo', bytes: data.length, type: kind.type, store: this.store.name } });
      return rows[0];
    });
    return toAsset(row);
  }

  async listSite(): Promise<MediaAsset[]> {
    const { rows } = await this.db.pool.query("SELECT * FROM media_asset WHERE purpose = 'site_photo' ORDER BY created_at DESC LIMIT 300");
    return rows.map(toAsset);
  }

  async list(packageId: string): Promise<MediaAsset[]> {
    const { rows } = await this.db.pool.query('SELECT * FROM media_asset WHERE package_id = $1 ORDER BY created_at DESC LIMIT 200', [packageId]);
    return rows.map(toAsset);
  }

  /** The file, and whether it is public (shown by a published version) so it can be cached by anyone. */
  async read(id: string, who: Principal | undefined): Promise<{ data: Buffer; contentType: string; isPublic: boolean; etag: string }> {
    const { rows } = await this.db.pool.query(
      `SELECT m.storage_key, m.content_type, encode(m.sha256, 'hex') AS sha,
              EXISTS (SELECT 1 FROM tour_version v WHERE v.package_id = m.package_id AND v.status = 'published' AND v.images @> jsonb_build_array(jsonb_build_object('id', m.id::text)))
              OR EXISTS (SELECT 1 FROM site_setting s WHERE s.key = 'private_photo' AND s.value = to_jsonb(m.id::text))
              OR EXISTS (SELECT 1 FROM site_setting s WHERE s.key = 'site_photos' AND s.value @> jsonb_build_array(jsonb_build_object('src', m.id::text)))
              OR EXISTS (SELECT 1 FROM site_setting s, jsonb_array_elements_text(CASE WHEN jsonb_typeof(s.value) = 'array' THEN s.value ELSE '[]'::jsonb END) l WHERE s.key IN ('region_photos', 'team') AND position(m.id::text IN lower(l)) > 0) AS is_public
         FROM media_asset m WHERE m.id = $1`,
      [id],
    );
    const m = rows[0];
    const hidden = new NotFoundException('Photo not found.');
    if (!m) throw hidden;
    if (!m.is_public && !CATALOGUE_READ.some((p) => who?.permissions.includes(p as never))) throw hidden;
    const data = await this.store.get(m.storage_key);
    if (!data) throw hidden;
    return { data, contentType: m.content_type, isPublic: m.is_public, etag: `"${m.sha}"` };
  }
}
