import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { Hotel } from '@/data/hotels';
import Img from './Img';
import Stars from './Stars';

/** Editorial hotel card (photo, star/area line, name, tagline, link) for the cross-sell row and About. */
export default function HotelCard({ hotel, headingLevel = 'h3' }: { hotel: Hotel; headingLevel?: 'h2' | 'h3' }) {
  const H = headingLevel;
  const soon = hotel.status === 'coming-soon';
  const place = hotel.area && hotel.area !== hotel.city ? `${hotel.area}, ${hotel.city}` : hotel.city;
  return (
    <article className="reveal group relative">
      <div className="relative overflow-hidden bg-sand">
        <Img
          src={hotel.cover}
          alt={soon ? `${hotel.name} (artist's impression)` : hotel.name}
          sizes="(min-width: 1024px) 380px, (min-width: 640px) 50vw, 100vw"
          className="zoom-img aspect-[4/5] w-full object-cover"
        />
        {soon && (
          <span className="badge absolute left-4 top-4">Coming soon</span>
        )}
      </div>
      <p className="mt-6 flex flex-wrap items-center gap-x-2.5 text-brass">
        {hotel.stars && <Stars count={hotel.stars} />}
        <span className="text-[11px] font-semibold uppercase tracking-[0.14em]">
          {hotel.stars ? `${hotel.stars}-star · ` : ''}
          {place}
        </span>
      </p>
      <H className="mt-3 font-serif text-[32px] font-medium leading-tight text-ink">
        <Link href={`/hotels/${hotel.slug}/`} className="after:absolute after:inset-0 group-hover:text-earth">
          {hotel.name}
        </Link>
      </H>
      <p className="mt-1.5 line-clamp-2 text-[15px] text-muted">{hotel.tagline}</p>
      <span className="link-arrow mt-5">
        {soon ? 'Preview the hotel' : 'View hotel'} <ArrowRight aria-hidden="true" />
      </span>
    </article>
  );
}
