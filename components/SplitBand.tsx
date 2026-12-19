import type { ReactNode } from 'react';

type Props = {
  /** the half filled edge to edge: a <Photo className="!absolute inset-0">, a map, ... */
  media: ReactNode;
  /** which half the media takes on desktop (phones: media always on top) */
  side?: 'left' | 'right';
  children: ReactNode;
  id?: string;
  labelledBy?: string;
  as?: 'section' | 'article';
  className?: string;
  /** taller media on phones (maps, wide photos) */
  mediaClassName?: string;
  /** shorter band (location map, closing call to action) */
  compact?: boolean;
};

/**
 * The home page's band layout (client, 2026-11-01: "display other sections the way Pradesha is shown"):
 * light grey band (2026-12-17 restyle), media on one half edge to edge, content on the other. Nothing overlaps.
 */
export default function SplitBand({ media, side = 'right', children, id, labelledBy, as: Tag = 'section', className = '', mediaClassName = '', compact = false }: Props) {
  return (
    <Tag id={id} aria-labelledby={labelledBy} className={`group relative overflow-hidden bg-sand text-ink ${className}`}>
      <div className="grid lg:grid-cols-2">
        <div className={`relative ${compact ? 'min-h-[300px] sm:min-h-[360px] lg:min-h-[420px]' : 'min-h-[360px] sm:min-h-[460px] lg:min-h-[640px]'} ${side === 'right' ? 'lg:order-2' : ''} ${mediaClassName}`}>{media}</div>
        <div className={`container-page flex flex-col justify-center lg:max-w-none lg:px-16 xl:px-24 ${compact ? 'py-10 lg:py-14' : 'py-14 lg:py-24'}`}>{children}</div>
      </div>
    </Tag>
  );
}
