import { CalendarDays, MessageCircle, Phone } from 'lucide-react';
import { site } from '@/data/site';
import { waText, whatsappHref } from '@/lib/contact';
import Divider from './Divider';
import Photo from './Photo';
import SplitBand from './SplitBand';

type Props = {
  title?: string;
  text?: string;
  whatsappText?: string;
  phones?: readonly string[];
  eyebrow?: string;
  /** photo for the band's other half */
  photo?: { src: string; alt: string };
  /** hotel slug for the Book button ('' = choose in the pop-up); null hides it (e.g. coming-soon hotels) */
  bookSlug?: string | null;
};

/** "Ready to stay?" split band: Book (booking pop-up) first, then Call + WhatsApp (no numbers on show, client request), beside a photo. */
export default function CallBand({
  title = 'Ready to stay?',
  text = 'Check dates and book online, or talk to our team about rooms, availability and rates.',
  whatsappText = waText.general,
  phones = site.phones,
  eyebrow = 'Book direct with the hotel',
  photo = { src: '/images/hotels/abhinandanam/abhinandanam-exterior-night-1.webp', alt: 'Hotel Abhinandanam lit up at night' },
  bookSlug = '',
}: Props) {
  return (
    <SplitBand
      side="right"
      labelledBy="call-band-title"
      className="border-t border-ink/10"
      compact
      media={<Photo src={photo.src} alt={photo.alt} sizes="(min-width: 768px) 50vw, 100vw" parallax={0.07} className="!absolute inset-0" />}
    >
      <div className="reveal max-w-xl">
        <p className="eyebrow-rule">{eyebrow}</p>
        <h2 id="call-band-title" className="h-card mt-5 !text-[clamp(2.25rem,3.4vw,3.25rem)]">
          {title}
        </h2>
        <Divider className="mt-4" />
        <p className="mt-4 text-ink/80">{text}</p>
        <div className="mt-8 flex flex-col flex-wrap gap-3 sm:flex-row">
          {bookSlug !== null && (
            // Without online booking (or if the API is down) this falls back to the page's booking panel
            <a href={bookSlug ? '#book' : '/#book'} data-book={bookSlug} data-track="call-band-book" className="btn-primary">
              <CalendarDays className="h-5 w-5" aria-hidden="true" /> Book a stay
            </a>
          )}
          <a href={`tel:${phones[0]}`} data-track="call-band" className={bookSlug !== null ? 'btn-outline' : 'btn-primary'}>
            <Phone className="h-5 w-5" aria-hidden="true" /> Call to book
          </a>
          <a href={whatsappHref(whatsappText)} data-track="call-band" target="_blank" rel="noopener noreferrer" className="btn-whatsapp">
            <MessageCircle className="h-5 w-5" aria-hidden="true" /> Chat on WhatsApp
          </a>
        </div>
      </div>
    </SplitBand>
  );
}
