/**
 * Private Travel & Experiences (0.15.0, DEC-25; owner, 14 Dec 2026, from the owner's own reference designs): a
 * premium, consultation-led service page. Banner crest, overview, philosophy with the values row, the scope of
 * arrangements, privacy and discretion, private engagement, taglines, the private consultation form (to the staff
 * Enquiries desk) and the disclaimer that specialist arrangements go through authorised independent providers.
 * Every text is a Website setting; an emptied list hides its section; private_enabled off answers "not found".
 * Must never: show prices, availability or client names, promise a provider the business has not contracted, or link
 * this service to joining, recruiting or earning.
 */
import { notFound } from 'next/navigation';
import { iconLine, photosFor } from '@c369/contracts';
import { Photo } from '../../components/Photo';
import { Emblem } from '../../components/Emblem';
import { LineIcon, iconFor } from '../../components/LineIcon';
import { Arcs, Crest, SideHead, Tagline } from '../../components/Ornament';
import { PrivateEnquiry } from '../../components/PrivateEnquiry';
import { siteSettings } from '../../lib/session';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const site = await siteSettings();
  return { title: `${site.private_title} · ${site.brand_name}`, description: site.private_overview[0] ?? site.private_title };
}

export default async function PrivateTravel() {
  const site = await siteSettings();
  if (!site.private_enabled) notFound();
  const values = site.private_values.map(iconLine);
  const scope = site.private_capabilities.map(iconLine);
  const half = Math.ceil(scope.length / 2);
  // 0.18.0 (DEC-28): an uploaded banner (private_photo) wins; else the library's Private Travel photo.
  const banner = site.private_photo ? { src: site.private_photo, alt: '', focal: '50% 50%' } : (photosFor(site.site_photos, 'private')[0] ?? null);
  return (
    <main className="private-page">
      <section className={`p-hero${banner ? ' has-photo' : ''}`} aria-labelledby="p-title" data-under-header="">
        {banner && <Photo photo={banner} decorative priority className="p-photo" />}
        <span className="p-glow" aria-hidden="true" />
        {site.fx_arcs && <Arcs />}
        <div className="wrap p-hero-inner">
          <Crest eyebrow={site.private_eyebrow} title={site.private_title} line={site.private_motto} id="p-title" />
          <p className="p-hero-cta">
            <a href="#consult" className="button">
              Request a private consultation
            </a>
          </p>
        </div>
      </section>

      <div className="p-body">
        {site.private_overview.length > 0 && (
          <section aria-labelledby="p-overview" className="p-sec">
            <SideHead id="p-overview">Overview</SideHead>
            <div className="p-text">
              {site.private_overview.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          </section>
        )}

        {(site.private_philosophy || values.length > 0) && (
          <section aria-labelledby="p-philosophy" className="p-sec">
            <SideHead id="p-philosophy">Our philosophy</SideHead>
            {site.private_philosophy && <p className="p-quote">{site.private_philosophy}</p>}
            {values.length > 0 && (
              <ul className="values-row" aria-label="Our values">
                {values.map((v, i) => (
                  <li key={v.text}>
                    <LineIcon name={iconFor(v.icon, i)} size={34} />
                    <span>{v.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {scope.length > 0 && (
          <section aria-labelledby="p-scope" className="p-sec">
            <SideHead id="p-scope">{site.private_scope_title || 'What we arrange'}</SideHead>
            {site.private_scope_intro && <p className="p-italic">{site.private_scope_intro}</p>}
            <div className="scope-cols">
              {[scope.slice(0, half), scope.slice(half)].map((col, c) => (
                <ul key={c} className="scope-list">
                  {col.map((s, i) => (
                    <li key={s.text}>
                      <LineIcon name={iconFor(s.icon, c * half + i)} size={30} />
                      <span>{s.text}</span>
                    </li>
                  ))}
                </ul>
              ))}
            </div>
          </section>
        )}

        {site.private_privacy.length > 0 && (
          <section aria-labelledby="p-privacy" className="p-sec">
            <SideHead id="p-privacy">Your privacy</SideHead>
            <div className="p-text p-italic">
              {site.private_privacy.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          </section>
        )}

        {site.private_engagement.length > 0 && (
          <section aria-labelledby="p-engage" className="p-sec">
            <SideHead id="p-engage">How it starts</SideHead>
            <div className="p-text p-italic">
              {site.private_engagement.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </div>
          </section>
        )}

        <Tagline text={site.private_tagline} sub={site.private_tagline_sub} />

        <section id="consult" aria-labelledby="p-consult" className="p-sec consult">
          {site.fx_motif && <Emblem size={40} className="consult-mark" turning />}
          <Crest as="h2" top={false} eyebrow="No charge, no obligation" title="Start a conversation" id="p-consult" />
          <PrivateEnquiry interests={scope.map((s) => s.text)} intro={site.private_form_intro} />
        </section>

        <Tagline text={site.private_closing} sub={site.private_closing_sub} />
        {site.private_disclaimer && <p className="p-disclaimer">{site.private_disclaimer}</p>}
      </div>
    </main>
  );
}
