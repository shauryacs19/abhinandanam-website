# Redesign pass (2026-11-01)

A full "premium redesign" (ivory/charcoal palette, new landing page) was built first, then **reverted at the
client's request**: they prefer the earlier landing page, now **cream on warm grey with no green** (bands, header and
footer `#26221E`, cream buttons), with white logos. What stayed from that pass:

- **Home "Our hotels"**: the 3-hotel hover slider (`HotelPanels`), contained in the page with rounded panels instead of
  full screen. The scroll glide (`PanelSnap`) is gone.
- **Every home section below the hotels is a split band** (`components/SplitBand.tsx`): Find your stay, Why stay with us,
  Location (map half) and Ready to stay (photo half), alternating sides; Location and Ready to stay are `compact`.
  A short white line sits at the top of the footer.
- **Themed form controls** (`components/booking/`): `Select` (replaces native dropdowns in the booking panel and the
  contact form) and `DateRangeFields` (two-month range calendar replacing the native date picker).
- **No overlapping images anywhere** (client: overlaps look AI-generated). "Why stay with us" photos sit side by side.
- **Hotel pages** (`app/hotels/[slug]/page.tsx`): full-bleed hero per hotel (`hero` field in `data/hotels.ts`), Book now /
  Explore gallery, booking panel on the hero edge, at-a-glance card, filterable gallery + lightbox (`HotelGallery`),
  new room cards (occupancy / bed / size / facilities, "Rates on request"), icon amenities, dining rows, banquet band,
  Google-reviews links (`GuestStories`, real reviews only), location, policies, desktop sticky booking bar (`StickyBookBar`).
- **Booking panel** (`AvailabilityBar`): adults / children / rooms popover, date validation messages, "opening WhatsApp"
  state. Still a WhatsApp hand-off: it never claims to check live availability.
- **Phone bottom bar** gained a Book button; **Privacy** and **Terms** pages (placeholders for legal review) linked in the footer.
- Motion utilities: staggered reveals, photo curtain reveal, hover zoom, desktop parallax (`ParallaxObserver`).

Open for the client: guest review quotes / rating badges, menu link + restaurant hours, booking terms (cancellation).
