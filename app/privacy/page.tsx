import LegalPage from '@/components/LegalPage';
import { pageMeta } from '@/lib/seo';
import { site } from '@/data/site';

export const metadata = pageMeta({
  title: 'Privacy policy',
  description: 'How the Abhinandanam Hospitality website handles your information: no accounts, no tracking cookies, enquiries by WhatsApp, phone or email.',
  path: '/privacy/',
});

// Drafted from how this site actually works (static pages, no forms posting to a server, no analytics cookies).
// TODO (client): legal review before launch.
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" path="/privacy/" updated="1 November 2026">
      <p>
        This policy explains what happens to your information when you use the {site.name} website ({site.url}). It is operated by {site.legalName}, {site.headOffice.address}.
      </p>
      <h2>What we collect on this website</h2>
      <ul>
        <li>This website has no user accounts and does not take payments.</li>
        <li>
          When you book a room online, we store the details you enter (name, mobile number, optional email, dates, guests and any special requests) to confirm and manage your stay. Only our hotel staff can see them.
        </li>
        <li>
          The enquiry forms do not send anything to our servers. They open WhatsApp, your phone or your email app with your request typed out; nothing is sent until you choose to send it there.
        </li>
        <li>We do not set advertising or analytics cookies.</li>
      </ul>
      <h2>When you contact us</h2>
      <p>
        If you message, call or email us, we use the details you share (such as your name, phone number, dates and number of guests) only to answer your enquiry and manage your stay or event. Messages sent through WhatsApp are also subject to WhatsApp&rsquo;s own privacy policy.
      </p>
      <h2>Third-party services</h2>
      <p>
        Our hotel pages show maps from Google Maps, which load only when you scroll to them. Links to Google, WhatsApp and social networks take you to those services, which have their own privacy policies.
      </p>
      <h2>During your stay</h2>
      <p>As required by law, our hotels ask for a government photo ID at check-in. This is handled at the hotel, not through this website.</p>
      <h2>Contact</h2>
      <p>
        Questions about this policy: <a className="link" href={`mailto:${site.emails.info}`}>{site.emails.info}</a>
      </p>
    </LegalPage>
  );
}
