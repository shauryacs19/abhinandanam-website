'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import Img from './Img';
import { roomAnchor } from '@/lib/anchors';
import SplitBand from './SplitBand';

const A = '/images/hotels/abhinandanam/abhinandanam';
const G = '/images/hotels/the-grey-circle/the-grey-circle';

// Occasion tiles (Hilton "stays by type", Four Seasons journey categories). Each deep-links to the
// section or room card that answers it. Minimal, image-led (client, 2026-10-30): a title and a 2-3 word
// tag only; the facts behind the tags are on the hotel pages.
const occasions = [
  {
    title: 'Business trips',
    tag: 'Work-ready rooms',
    href: `/hotels/abhinandanam/#${roomAnchor('Corporate Executive')}`,
    img: `${A}-rooms-corporate-1.webp`,
    alt: 'Corporate Executive room with king bed and sofa',
    backup: { img: `${A}-rooms-corporate-2.webp`, alt: 'Corporate Executive room with desk and TV' },
  },
  {
    title: 'Family holidays',
    tag: 'Rooms for four',
    href: `/hotels/abhinandanam/#${roomAnchor('Family Room')}`,
    img: `${A}-rooms-family-1.webp`,
    alt: 'Family Room with two double beds',
  },
  {
    title: 'Weddings & celebrations',
    tag: 'Halls for 400+',
    href: '/banquets-events/',
    img: `${G}-events-hall-3.webp`,
    alt: 'Banquet hall with round tables and a backlit stone wall',
  },
  {
    title: 'Meetings & conferences',
    tag: 'Halls & projectors',
    href: '/hotels/the-grey-circle/#banquets',
    img: `${G}-events-conference-1.webp`,
    alt: 'Banquet hall set up for a conference with projector',
  },
  {
    title: 'Rooftop evenings',
    tag: 'Dinner by the pool',
    href: '/hotels/abhinandanam/#dining',
    img: `${A}-pool-new-2.webp`,
    alt: 'Rooftop pool beside the restaurant tables',
    backup: { img: `${G}-rooftop-1.webp`, alt: 'Rooftop booth seating over Vijay Nagar at The Grey Circle' },
  },
  {
    title: 'Suites & special stays',
    tag: 'Lounge & jacuzzi',
    href: `/hotels/abhinandanam/#${roomAnchor('Executive Suite')}`,
    img: `${A}-rooms-exec-suite-2.webp`,
    alt: 'Executive Suite lounge with curved sofa',
    backup: { img: `${A}-rooms-exec-suite-3.webp`, alt: 'Executive Suite bed facing a city-view window' },
  },
];

/** Each occasion's photo: its own, or its backup when the own one is already shown higher up the page. */
function pick(exclude: string[]) {
  return occasions.map((o) => (o.backup && exclude.includes(o.img) ? { ...o, ...o.backup } : o));
}

/**
 * "What brings you to Indore?" as a split band: the occasions are a list on one half; hovering or focusing one
 * swaps the photo on the other half (crossfade). Every row links to the room or section that answers it.
 * `exclude`: photos already shown higher up the page (an occasion whose photo is in it uses its backup).
 */
export default function FindYourStay({ exclude = [] }: { exclude?: string[] }) {
  const items = pick(exclude);
  const [active, setActive] = useState(0);
  return (
    <SplitBand
      side="left"
      labelledBy="find-your-stay"
      media={items.map((o, i) => (
        <div key={o.title} className={`absolute inset-0 transition-opacity duration-700 ${i === active ? 'opacity-100' : 'opacity-0'}`} aria-hidden={i !== active}>
          <Img src={o.img} alt={o.alt} sizes="(min-width: 768px) 50vw, 100vw" className="h-full w-full object-cover" />
        </div>
      ))}
    >
      <div className="reveal max-w-xl">
        <p className="eyebrow-rule">Find your stay</p>
        <h2 id="find-your-stay" className="h-card mt-5 !text-[clamp(2.25rem,3.4vw,3.25rem)]">
          What brings you to Indore?
        </h2>
        <ul className="mt-8 border-t border-ink/10">
          {items.map((o, i) => (
            <li key={o.title} className="border-b border-ink/10">
              <Link
                href={o.href}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                className="group/o flex items-center justify-between gap-4 py-4"
              >
                <span>
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-brass">{o.tag}</span>
                  <span className={`mt-1 block font-serif text-2xl font-semibold leading-tight transition-colors ${i === active ? 'text-ink' : 'text-ink/60 group-hover/o:text-ink'}`}>{o.title}</span>
                </span>
                <ArrowRight className={`h-4 w-4 shrink-0 text-brass transition duration-300 ${i === active ? 'translate-x-1 opacity-100' : 'opacity-40'}`} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </SplitBand>
  );
}
