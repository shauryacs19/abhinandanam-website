import { ArrowUpRight, Star } from 'lucide-react';
import { reviews, GOOGLE_WRITE_REVIEW } from '@/data/reviews';
import type { Hotel } from '@/data/hotels';
import { mapsPlaceHref } from '@/lib/contact';

/**
 * "Stories from our guests". Shows only real, client-supplied reviews (data/reviews.ts) with name, rating and
 * source. Until there are any, it never invents quotes: it sends guests to each hotel's Google listing to read
 * reviews there, unedited, and invites past guests to write one.
 */
export default function GuestStories({ hotels, title = 'Stories from our guests.', compact = false }: { hotels: Hotel[]; title?: string; compact?: boolean }) {
  const slugs = new Set(hotels.map((h) => h.slug));
  const list = reviews.filter((r) => slugs.has(r.hotelSlug));
  const [lead, ...more] = list;
  const nameOf = (slug: string) => hotels.find((h) => h.slug === slug)?.name;

  return (
    <section id="reviews" aria-labelledby="reviews-title" className={compact ? '' : 'section'}>
      <div className={compact ? '' : 'container-wide'}>
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="reveal lg:col-span-5">
            <span className="block font-serif text-[120px] leading-[0.6] text-gold" aria-hidden="true">
              &ldquo;
            </span>
            {!compact && <p className="eyebrow-rule mt-6">Guest experiences</p>}
            <h2 id="reviews-title" className={`${compact ? 'h-card' : 'h-section'} mt-6`}>
              {title}
            </h2>
            {!lead && (
              <p className="lede mt-6 max-w-md">
                We&rsquo;d rather you hear about a stay from the people who&rsquo;ve had one. Our guests&rsquo; reviews live on Google, in their own words.
              </p>
            )}
          </div>

          <div className="lg:col-span-7 lg:pt-10">
            {lead ? (
              <>
                <figure className="reveal">
                  {lead.rating && (
                    <p className="flex gap-1 text-gold" aria-label={`Rated ${lead.rating} out of 5`}>
                      {Array.from({ length: lead.rating }, (_, i) => (
                        <Star key={i} className="h-4 w-4 fill-current" aria-hidden="true" />
                      ))}
                    </p>
                  )}
                  <blockquote className="mt-5 font-serif text-[clamp(1.6rem,2.6vw,2.4rem)] font-medium leading-[1.25]">&ldquo;{lead.quote}&rdquo;</blockquote>
                  <figcaption className="mt-6 text-[12px] font-semibold uppercase tracking-[0.14em] text-brass">
                    {lead.author} · {nameOf(lead.hotelSlug)} · via {lead.source}
                  </figcaption>
                </figure>
                {more.length > 0 && (
                  <ul className="mt-12 grid gap-8 border-t border-ink/10 pt-10 sm:grid-cols-2">
                    {more.slice(0, 4).map((r, i) => (
                      <li key={r.quote} className="reveal" style={{ '--d': `${i * 100}ms` } as React.CSSProperties}>
                        <blockquote className="text-[16px] leading-relaxed">&ldquo;{r.quote}&rdquo;</blockquote>
                        <p className="mt-3 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-brass">
                          {r.author} · via {r.source}
                          {r.rating ? ` · ${r.rating}/5` : ''}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : null}

            {/* Where to read (and write) the real thing */}
            <ul className={`${lead ? 'mt-12' : ''} border-t border-ink/10`}>
              {hotels.map((h, i) => (
                <li key={h.slug} className="reveal border-b border-ink/10" style={{ '--d': `${i * 80}ms` } as React.CSSProperties}>
                  <a href={mapsPlaceHref(h)} target="_blank" rel="noopener noreferrer" data-track={`reviews:${h.slug}`} className="group flex min-h-[80px] items-center justify-between gap-4 py-5">
                    <span>
                      <span className="block font-serif text-[clamp(1.5rem,2vw,2rem)] font-medium leading-tight transition-colors group-hover:text-earth">{h.name}</span>
                      <span className="mt-1 block text-[11.5px] font-semibold uppercase tracking-[0.14em] text-brass">Read guest reviews on Google</span>
                    </span>
                    <ArrowUpRight className="h-6 w-6 shrink-0 text-brass transition-transform duration-300 group-hover:-translate-y-1 group-hover:translate-x-1" aria-hidden="true" />
                    <span className="sr-only">(opens Google Maps in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
            <p className="reveal mt-8 text-sm text-muted">
              Stayed with us?{' '}
              <a href={GOOGLE_WRITE_REVIEW} target="_blank" rel="noopener noreferrer" data-track="write-review" className="link">
                Share your experience on Google
              </a>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
