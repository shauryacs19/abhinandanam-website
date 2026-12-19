import type { CSSProperties } from 'react';
import Img from './Img';

type Props = {
  src: string;
  alt: string;
  sizes?: string;
  /** frame classes: size / aspect ratio / position */
  className?: string;
  /** curtain reveal when scrolled into view (default on) */
  reveal?: boolean;
  /** parallax drift speed, e.g. 0.08 (desktop only) */
  parallax?: number;
  /** slow zoom on hover of the nearest .group */
  zoom?: boolean;
  priority?: boolean;
  /** reveal delay in ms (stagger) */
  delay?: number;
  /** small corner label, e.g. "Artist's impression" */
  label?: string;
};

/** A photo in a clipped frame: the frame sets the size, the photo covers it. Reveal, parallax and hover zoom are opt-in. */
export default function Photo({ src, alt, sizes = '100vw', className = '', reveal = true, parallax, zoom, priority, delay, label }: Props) {
  const img = <Img src={src} alt={alt} sizes={sizes} priority={priority} className={`h-full w-full object-cover ${zoom ? 'zoom-img' : ''}`} />;
  return (
    <div className={`${/(^|\s)!?absolute/.test(className) ? '' : 'relative '}overflow-hidden bg-sand ${reveal ? 'reveal-img' : ''} ${className}`} style={delay ? ({ '--d': `${delay}ms` } as CSSProperties) : undefined}>
      {parallax ? (
        <div className="parallax-fill" data-parallax={parallax}>
          {img}
        </div>
      ) : (
        <div className="absolute inset-0">{img}</div>
      )}
      {label && <span className="badge absolute bottom-3 left-3">{label}</span>}
    </div>
  );
}
