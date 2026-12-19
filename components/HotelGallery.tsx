'use client';

import { useMemo, useState } from 'react';
import { Expand } from 'lucide-react';
import Img from './Img';
import Lightbox, { type LightboxImage } from './Lightbox';

// Tile rhythm for the first 9 photos: a large lead, a tall one, then mixed sizes (desktop 4-column grid)
const spans = [
  'col-span-2 row-span-2',
  'row-span-2',
  '',
  '',
  'col-span-2',
  '',
  'row-span-2',
  '',
  'col-span-2',
];

/** Filterable photo grid (only the categories this hotel has) + full-screen lightbox. */
export default function HotelGallery({ images, title, limit = 9 }: { images: LightboxImage[]; title: string; limit?: number }) {
  const [category, setCategory] = useState('all');
  const [openAt, setOpenAt] = useState<number | null>(null);

  const tabs = useMemo(() => {
    const seen = new Map<string, string>();
    images.forEach((i) => i.category && !seen.has(i.category) && seen.set(i.category, i.categoryLabel ?? i.category));
    return [['all', 'All'] as const, ...Array.from(seen.entries())];
  }, [images]);
  const list = category === 'all' ? images : images.filter((i) => i.category === category);
  const shown = list.slice(0, limit);
  const count = (c: string) => (c === 'all' ? images.length : images.filter((i) => i.category === c).length);

  return (
    <div>
      {tabs.length > 2 && (
        <div role="group" aria-label="Filter photos" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={category === key}
              onClick={() => setCategory(key)}
              className={`shrink-0 rounded-full border px-4 py-2 text-[12px] font-semibold uppercase tracking-[0.12em] transition-colors ${
                category === key ? 'border-ink bg-ink text-cream' : 'border-ink/15 text-ink/70 hover:border-ink/40 hover:text-ink'
              }`}
            >
              {label} <span className="ml-1 opacity-60">{count(key)}</span>
            </button>
          ))}
        </div>
      )}

      <ul key={category} className="mt-8 grid grid-flow-dense auto-rows-[44vw] grid-cols-2 gap-2 sm:auto-rows-[200px] lg:auto-rows-[clamp(160px,15vw,230px)] lg:grid-cols-4 lg:gap-3">
        {shown.map((img, i) => (
          <li key={img.src} className={`animate-[fade-in_600ms_ease-out_both] ${spans[i % spans.length]}`} style={{ animationDelay: `${i * 50}ms` }}>
            <button
              type="button"
              onClick={() => setOpenAt(i)}
              className="group relative block h-full w-full overflow-hidden bg-sand"
              aria-label={`Open photo ${i + 1} of ${list.length}: ${img.alt}${img.isRender ? ' (artist’s impression)' : ''}`}
            >
              <Img src={img.src} alt="" sizes={i === 0 ? '(min-width: 768px) 50vw, 100vw' : '(min-width: 768px) 25vw, 50vw'} className="zoom-img h-full w-full object-cover" />
              <span className="absolute inset-0 bg-charcoal/0 transition-colors duration-500 group-hover:bg-charcoal/25" aria-hidden="true" />
              <Expand className="absolute right-3 top-3 h-4 w-4 text-white opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
              {img.isRender && i === 0 && <span className="badge absolute bottom-3 left-3">Artist&rsquo;s impression</span>}
            </button>
          </li>
        ))}
      </ul>
      {list.length > shown.length && (
        <button type="button" onClick={() => setOpenAt(0)} className="btn-outline mt-8">
          View all {list.length} photos
        </button>
      )}
      <Lightbox images={list} openAt={openAt} onClose={() => setOpenAt(null)} title={title} />
    </div>
  );
}
