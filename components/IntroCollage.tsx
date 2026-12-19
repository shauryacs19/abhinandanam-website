import Img from './Img';

type Props = {
  /** Two photos of the same hotel (owner: never mix hotels in one photo group) */
  main: { src: string; alt: string };
  inset: { src: string; alt: string };
  /** Small caption chip on the main photo, e.g. the hotel name */
  caption?: string;
  priority?: boolean;
};

/**
 * Page-intro photo pair: a tall main photo with a second, smaller photo overlapping its lower corner.
 * Fills the right half of text-only page intros on wide screens; both photos curtain in (.reveal-img)
 * and drift slightly on scroll (data-parallax, see ParallaxObserver).
 */
export default function IntroCollage({ main, inset, caption, priority }: Props) {
  return (
    <div className="relative mx-auto w-full max-w-xl pb-10 pl-10 lg:max-w-none lg:pb-14 lg:pl-14">
      <div className="reveal-img relative overflow-hidden rounded-2xl shadow-lift">
        <div className="relative aspect-[5/4] overflow-hidden lg:aspect-[4/3.6]">
          <Img src={main.src} alt={main.alt} priority={priority} sizes="(min-width: 768px) 46vw, 90vw" className="h-full w-full object-cover" />
          {caption && <span className="absolute right-4 top-4 rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-[#0E1626] backdrop-blur">{caption}</span>}
        </div>
      </div>
      <div className="reveal-img absolute bottom-0 left-0 w-[44%] overflow-hidden rounded-xl border-[6px] border-cream shadow-lift" style={{ ['--d' as string]: '260ms' }}>
        <div className="aspect-[4/3] overflow-hidden" data-parallax="0.06">
          <Img src={inset.src} alt={inset.alt} sizes="(min-width: 768px) 20vw, 40vw" className="h-full w-full object-cover" />
        </div>
      </div>
    </div>
  );
}
