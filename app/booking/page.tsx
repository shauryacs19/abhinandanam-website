import type { Metadata } from 'next';
import ManageBooking from '@/components/booking/ManageBooking';

export const metadata: Metadata = {
  title: 'Your booking',
  description: 'View or cancel your Abhinandanam booking.',
  robots: { index: false, follow: false },
};

export default function BookingPage() {
  return <ManageBooking />;
}
