import LegalPage from '@/components/LegalPage';
import { pageMeta } from '@/lib/seo';
import { site } from '@/data/site';

export const metadata = pageMeta({
  title: 'Terms & conditions',
  description: 'Terms for using the Abhinandanam Hospitality website and for booking directly with our hotels in Indore.',
  path: '/terms/',
});

// TODO (client): replace with the hotels' approved booking terms (cancellation, deposits, refunds) and a legal review.
export default function TermsPage() {
  return (
    <LegalPage title="Terms & conditions" path="/terms/" updated="1 November 2026">
      <p className="border-l-2 border-gold bg-sand p-5 text-[15px]">
        Placeholder: the full booking terms, including cancellation, deposit and refund rules for direct bookings, are being finalised. Until they are published here, our front desk confirms the terms that
        apply to your booking before you pay anything.
      </p>
      <h2>Using this website</h2>
      <ul>
        <li>Room descriptions, photos and amenities are provided in good faith. Photos of Pradesha by Abhinandanam are artist&rsquo;s impressions of a hotel that is not yet open.</li>
        <li>Rates are not published on this website and are quoted by the hotel on enquiry.</li>
        <li>A request sent from this website is an enquiry, not a confirmed booking. A booking is confirmed only when the hotel confirms it to you.</li>
      </ul>
      <h2>Stays</h2>
      <ul>
        <li>Standard check-in is 12:00 PM and check-out is 10:00 AM. Early check-in and late check-out depend on availability.</li>
        <li>Each hotel&rsquo;s house rules and policies (ID, extra beds, children, pets) are listed on its page and apply to every stay.</li>
      </ul>
      <h2>Contact</h2>
      <p>
        {site.legalName}, {site.headOffice.address}. Email <a className="link" href={`mailto:${site.emails.info}`}>{site.emails.info}</a>.
      </p>
    </LegalPage>
  );
}
