import Link from 'next/link';
import { BedDouble, Images, MapPin, Sparkles, UtensilsCrossed, type LucideIcon } from 'lucide-react';

type Item = { href: string; label: string; Icon: LucideIcon };

const ITEMS: Item[] = [
  { href: '/hotels/', label: 'Our hotels', Icon: BedDouble },
  { href: '/hotels/abhinandanam/#dining', label: 'Rooftop dining', Icon: UtensilsCrossed },
  { href: '/banquets-events/', label: 'Weddings & events', Icon: Sparkles },
  { href: '/gallery/', label: 'Gallery', Icon: Images },
  { href: '#location', label: 'Location', Icon: MapPin },
];

/**
 * A row of line-icon shortcuts right under the hero's booking bar (Mandarin Oriental pattern), so the main paths
 * show on the first screen. Phones: a swipeable row.
 */
export default function QuickLinks({ className = '' }: { className?: string }) {
  return (
    <nav aria-label="Explore" className={className}>
      <ul className="no-scrollbar mx-auto flex max-w-[1120px] snap-x overflow-x-auto lg:grid lg:grid-cols-5 lg:overflow-visible lg:divide-x lg:divide-gold/10">
        {ITEMS.map(({ href, label, Icon }) => (
          <li key={href} className="min-w-[38%] snap-start sm:min-w-[24%] lg:min-w-0">
            <Link
              href={href}
              data-track={`quick-link:${label}`}
              className="group flex flex-col items-center gap-3 px-3 py-6 text-center text-[11.5px] font-semibold uppercase tracking-[0.16em] text-ink/80 transition-colors hover:text-brass"
            >
              <Icon className="h-7 w-7 text-brass transition-transform duration-300 group-hover:-translate-y-0.5" strokeWidth={1.25} aria-hidden="true" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
