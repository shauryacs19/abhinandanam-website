import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Book your stay',
  description: 'Book a room at an Abhinandanam hotel in Indore: live availability and prices.',
  alternates: { canonical: '/book/' },
  robots: { index: false, follow: true },
};

// Booking happens in the site-wide pop-up (components/booking/BookingModal.tsx). This address still works for
// old links: the pop-up opens on load with the dates from the link, and closing it goes to the home page.
export default function BookPage() {
  return (
    <section className="container-page min-h-[60vh] pb-24 pt-16">
      <p className="eyebrow-rule">Book direct</p>
      <h1 className="h-display mt-5">Book your stay</h1>
      <p className="mt-6 max-w-xl text-muted">
        The booking window opens on its own. If it doesn’t, <Link href="/" className="link">go to the home page</Link> and choose “Check availability”.
      </p>
    </section>
  );
}
