import type { Metadata, Viewport } from 'next';
import { Hanken_Grotesk, Inter } from 'next/font/google';
import './globals.css';
import Header, { type NavHotel } from '@/components/Header';
import Footer from '@/components/Footer';
import MobileBar, { type BarContext } from '@/components/MobileBar';
import ClickTracker from '@/components/ClickTracker';
import RevealObserver from '@/components/RevealObserver';
import ParallaxObserver from '@/components/ParallaxObserver';
import IntroSplash from '@/components/IntroSplash';
import BookingModal from '@/components/booking/BookingModal';
import { flowHotels } from '@/lib/flowHotels';
import { site } from '@/data/site';
import { getHotel, sortedHotels } from '@/lib/hotels';
import { directionsHref, formatPhone, mailHref, waText, whatsappHref } from '@/lib/contact';
import type { Hotel } from '@/data/hotels';

// Headings: Hanken Grotesk (a crisp, slightly humanist grotesque) at 500/600. The variable keeps its historical
// name --font-serif so every `font-serif` heading switches with it. Body text stays Inter.
const serif = Hanken_Grotesk({ subsets: ['latin'], weight: ['500', '600'], variable: '--font-serif', display: 'swap' });
const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: 'Abhinandanam Hospitality | Hotels in Vijay Nagar, Indore', template: '%s | Abhinandanam Hospitality' },
  description: `${site.tagline}. Hotel Abhinandanam, The Grey Circle and the upcoming Pradesha in Vijay Nagar, Indore. Call or WhatsApp to book direct.`,
  applicationName: site.name,
  openGraph: {
    type: 'website',
    siteName: site.name,
    locale: 'en_IN',
    images: [{ url: '/images/og/home.jpg', width: 1200, height: 630, alt: 'Hotel Abhinandanam at dusk' }],
  },
  twitter: { card: 'summary_large_image' },
  formatDetection: { telephone: true },
};

// Intro plays once per visit, only when the visit starts on the home page (the logo lands in the home hero).
const INIT_SCRIPT = `(function(){var d=document.documentElement;d.classList.add('js');try{var home=location.pathname==='/'||location.pathname==='/index.html';if(!home||sessionStorage.getItem('intro-seen')||matchMedia('(prefers-reduced-motion: reduce)').matches){d.classList.add('no-intro')}else{sessionStorage.setItem('intro-seen','1')}}catch(e){d.classList.add('no-intro')}})();`;

export const viewport: Viewport = { themeColor: '#0C182E', width: 'device-width', initialScale: 1 };

function barContext(h: Hotel): BarContext {
  return {
    slug: h.slug,
    phone: h.phones[0],
    whatsappHref: whatsappHref(waText.hotel(h), h.whatsapp),
    directionsHref: directionsHref(h),
    emailHref: mailHref(h.email, `Enquiry: ${h.name}`),
    comingSoon: h.status === 'coming-soon',
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const navHotels: NavHotel[] = sortedHotels.map((h) => ({
    slug: h.slug,
    name: h.name,
    featured: h.featured,
    tag: h.status === 'coming-soon' ? 'Coming soon' : undefined,
  }));
  const flagship = getHotel('abhinandanam')!;

  return (
    <html lang="en-IN" className={`${serif.variable} ${sans.variable}`} suppressHydrationWarning>
      <head>
        {/* Runs before first paint: .js lets CSS hide .reveal content only when JS can reveal it again;
            .no-intro skips the opening animation after the first page of a visit or for reduced motion. */}
        <script dangerouslySetInnerHTML={{ __html: INIT_SCRIPT }} />
      </head>
      <body className="pb-[calc(56px+env(safe-area-inset-bottom))] lg:pb-0">
        <IntroSplash />
        <a href="#main" className="sr-only z-[60] rounded-full bg-gold px-4 py-2 text-cream focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
          Skip to content
        </a>
        <Header
          hotels={navHotels}
          phone={{ tel: site.phones[0], display: formatPhone(site.phones[0]) }}
          whatsappHref={whatsappHref(waText.general)}
        />
        <main id="main">{children}</main>
        <Footer />
        <MobileBar fallback={{ ...barContext(flagship), slug: 'site', whatsappHref: whatsappHref(waText.general) }} hotels={sortedHotels.map(barContext)} />
        <BookingModal hotels={flowHotels()} />
        <ClickTracker />
        <RevealObserver />
        <ParallaxObserver />
      </body>
    </html>
  );
}
