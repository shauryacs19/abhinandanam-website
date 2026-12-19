# Design benchmark: leading hotel websites vs Abhinandanam (2026-12-17)

The owner asked us to compare the site with the world's top hotel websites, starting from Taj, and to adopt the best ideas.
Ten brand sites were opened in the browser on 2026-12-17 (desktop, ~1024px). We borrow patterns only: no logos, copy or
assets were taken.

The site's palette and fonts were left as they are. The owner chose them the same day ("light, airy & navy": white pages,
deep-navy bands, Hanken Grotesk headings, Inter body text). Most of the benchmark sites share that light, image-led look.

## What the leaders do

| Site | Strongest ideas worth borrowing |
|---|---|
| [Taj](https://www.tajhotels.com/en-in) | Full-bleed film/photo hero under a transparent header. A single gold **"Book a stay"** button always top-right. White body, section titles led by a short hairline rule. Offer cards in a 3-up row. |
| [Aman](https://www.aman.com/) | Extreme restraint: Menu left, wordmark centred, a dark **"Reserve"** button right. Tiny spaced eyebrows over large light headlines, lots of white space, warm off-white ground. |
| [Four Seasons](https://www.fourseasons.com/) | Cinematic film hero with almost no chrome; booking is always one tap away in the header. |
| [Rosewood](https://www.rosewoodhotels.com/en/default) | **"Reserve"** pinned in the header. Editorial "Experiences" carousel: each card has the place as a small label, a short title and "Discover". Storytelling sections between hotel lists. |
| [Oberoi](https://www.oberoihotels.com/) | Centred logo, warm photography of people. Short brand welcome text, then an **award line used as proof** ("ranked Best Hotel Group…"). On phones a **full-width "BOOK" bar** stays at the bottom of the screen. |
| [Six Senses](https://www.sixsenses.com/en) | Pill **"Book now"** in the header plus a **search bar** (destination, dates, guests) right under the hero. Featured hotels have a place eyebrow, a one-line promise, and a call to action written as a phrase. |
| [Mandarin Oriental](https://www.mandarinoriental.com/en) | A **row of icon shortcuts along the hero's bottom edge** (Hotels, Dine, Wellness, Explore…), so the main paths are visible before the first scroll. "Book Stay" stays in the header. The member benefits are listed as short icon items. |
| [The Leela](https://www.theleela.com/) | **"Book now"** in the header next to the centred logo. Short hero promise and "Know more". Hotel slider with filters (Palaces / Hotels / Resorts). The brand story is rooted in Indian hospitality ("Atithi Devo Bhava"). |
| [The Peninsula](https://www.peninsula.com/en/default) | **Booking bar docked to the bottom edge of the hero** (hotel, dates, guests, code, Reserve). "Our hotels" grid with region tabs. Serif display titles. |
| [ITC Hotels](https://www.itchotels.com/in/en) | Search/booking bar overlapping the hero. Brand lockup centred under it, then "Distinctive. Distinguished Brands." Dense, utilitarian top bar. |

### Patterns almost all of them share
1. **The main call to action is to book, not to phone.** Every site keeps "Book / Reserve" in the header on every page and
   opens its booking engine. Phone numbers sit in the footer or on contact pages.
2. **Booking search on or right under the hero** (Peninsula, ITC, Six Senses).
3. **Shortcuts to the main sections in the first screen** (Mandarin Oriental's icon row, Taj's menu).
4. **Section headings marked by a quiet hairline and a small spaced eyebrow** (Taj, Aman, Peninsula), then a lot of white space.
5. **Proof shown near the top** (Oberoi's award line, Leela's loyalty numbers), always factual.
6. **Room and hotel cards book in one tap** (they open the booking engine with that hotel already chosen).
7. **A booking button that stays reachable on phones**, at the bottom of the screen (Oberoi, Taj app banner).
8. **Slow, cinematic motion only**: crossfades, gentle zoom, fades on scroll. Nothing bouncy.

### Where Abhinandanam already matches them
Full-screen photo hero with slow crossfade + zoom and a pause button. Transparent header over the hero that turns solid when
you scroll. Booking bar on the hero edge. Hotel accordion. Scroll reveals. Phone bottom bar with Book. Sticky booking bar on
hotel pages. Filterable gallery and lightbox. Light palette.

## Changes made to our site (ranked by impact)

| # | Change | Borrowed from | Where |
|---|---|---|---|
| 1 | **"Book a stay" is the header's main button on every page** and opens the booking pop-up. Calling becomes a small round icon button beside it; still no number on show. The mobile menu also leads with Book. | Taj, Aman, Rosewood, Six Senses, Leela, Mandarin Oriental | `components/Header.tsx` |
| 2 | **Hero buttons: "Book your stay" + "Explore hotels"** instead of "Call to Book". | Taj, Leela | `app/page.tsx` |
| 3 | **"Book this room" on room cards opens the booking pop-up** with that hotel chosen. It falls back to WhatsApp when the hotel isn't taking online bookings. | Peninsula, Four Seasons room pages | `components/RoomCard.tsx`, `app/hotels/[slug]/page.tsx` |
| 4 | **Quick links row under the booking bar** (Hotels, Rooftop dining, Weddings & banquets, Gallery, About) with thin line icons. | Mandarin Oriental | `components/QuickLinks.tsx`, `app/page.tsx` |
| 5 | **Hairline eyebrows** (a short rule before the small spaced label) on section headings. | Taj, Aman | `.eyebrow-rule` in `app/globals.css`, `SectionHeading`, home sections |
| 6 | **"Ready to stay?" band and footer lead with booking**. Call and WhatsApp stay as secondary buttons. | Taj, Oberoi | `components/CallBand.tsx`, `components/Footer.tsx` |
| 7 | **Phone bottom bar reads "Book now"** and keeps its place as the first and most prominent item. | Oberoi | `components/MobileBar.tsx` |

Every Book button uses the existing `data-book` hook from `components/booking/BookingModal.tsx`. When a hotel isn't open
for online booking, or the booking API can't be reached, the link does what it did before (scrolls to the booking panel or
opens WhatsApp), so nothing dead-ends.

## Considered and left out (with reasons)
- **Serif display font** (Taj, Peninsula, Leela, Oberoi): the owner moved off serif headings today because the site felt
  "old". Worth showing the owner as an option for the hero and section titles only, not done unasked.
- **Hero film** (Taj, Four Seasons, Rosewood): we have no edited hotel film yet. The Drive has 2 raw .mp4 files that need
  editing first. The photo slideshow stays.
- **Offers / packages section** (Taj, Leela, Mandarin Oriental): no confirmed offers. We don't invent any.
- **Member/"book direct" benefits list** (Mandarin Oriental, Leela): no direct-booking benefits are confirmed
  (`PRODUCT.md`), so no such claims.
- **Award line / review rating** (Oberoi): no awards supplied and `data/reviews.ts` is empty. Add the real Google rating
  once the client confirms it.
- **Centred-logo + "Menu" header** (Aman, Oberoi, Leela): needs a horizontal-vs-stacked logo decision from the client, and
  our visible nav works for 5 links. Kept the left logo.
- **Newsletter signup** in the footer: there's no mailing-list backend.
- **"From ₹…" prices on room cards**: prices live in the booking API (D1), not the static build. Possible later by
  fetching `/api/availability` on hotel pages.
