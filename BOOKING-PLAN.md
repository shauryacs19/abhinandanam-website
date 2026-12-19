# Booking system plan (draft v1, 2026-12-09)

Own direct booking on the Abhinandanam website, running alongside MakeMyTrip/Goibibo (MMT), with no double bookings and **₹0 running cost**. This is a starting plan; change anything as needs become clear.

## What we know

- All hotels must be bookable, but each hotel (and each room type) can be **switched off for booking from our side at any time**.
- (2026-12-17: other partners may be added; Admin → Partners supports any number, manual or automatic.) Original: the only OTA is **MMT/Goibibo** (one company, one extranet: InGo-MMT / MMT Connect). No Booking.com, Agoda, Airbnb.
- No channel manager today, and none planned (₹0 rule).
- Room types are already on the site (`data/hotels.ts`, taken from MMT). Room **counts**, **rates** and **rate plans** are only visible inside the MMT extranet, so they come from the owner (screenshots are fine).

## The honest limit

MMT only syncs availability automatically through paid, certified channel managers. So for ₹0:

| Direction | How | Speed |
|---|---|---|
| MMT booking/cancellation → our system | Automatic: a free Gmail script reads MMT's booking emails and blocks the room | 1–5 minutes |
| Our website booking → MMT | Semi-manual: staff get an instant alert and close 1 room on the MMT app; the admin panel tracks it until ticked off | Minutes, depends on staff |

Double bookings become **rare and recoverable**, not impossible. Three safeguards close most of the gap (see "Preventing double bookings"). If a channel manager is ever added, only the sync part changes; everything else stays.

## How it fits together

```
 Guest on website ──► Booking page (static, part of this site)
                          │  fetch
                          ▼
                  Booking API (Cloudflare Pages Functions)
                          │
                          ▼
                  Database (Cloudflare D1)  ◄── Gmail script reads MMT emails
                          │                     (Google Apps Script, every 1–5 min)
                          ▼
   Admin panel (staff only, Cloudflare Access login)
   Alerts to staff (email + Telegram) ──► staff close room on MMT app
```

### Stack (all free tiers)

| Piece | Choice | Free limit | Why |
|---|---|---|---|
| Hosting | **Cloudflare Pages** (move off Vercel/Netlify) | Unlimited static traffic | Vercel's free plan forbids commercial use; Cloudflare's doesn't |
| API | Cloudflare Pages Functions | 100,000 requests/day | Sits next to the static site, same domain |
| Database | Cloudflare D1 (SQLite) | 5 GB, 100k writes/day | Atomic writes stop two web bookings taking the last room |
| Staff login | Cloudflare Access (Zero Trust free) | 50 users | Email one-time-code login, so we never store passwords |
| MMT email reader | Google Apps Script on the Gmail that receives MMT emails | Runs every minute | Free, no server |
| Guest emails | Resend (or Brevo) | 3,000/month (Brevo 300/day) | Confirmation + cancellation emails |
| Staff alerts | Telegram bot + email | Unlimited | WhatsApp automated messages cost money; Telegram doesn't |
| Payments (phase 1) | Pay at hotel | ₹0 | Only truly free option |

The marketing site stays a static export; booking is added beside it, not rewritten.

## Data model (first cut)

- **hotels**: slug, name, `booking_enabled` (the delist switch), check-in/out times, GST settings, policies.
- **room_types**: hotel, name (matches MMT name), total rooms, max guests, `booking_enabled`, `web_buffer` (rooms held back from the website).
- **rates**: room type, date range, price per night, weekend price, meal plan (EP/CP/MAP), extra-person charge.
- **stop_sell**: hotel or room type, date range, reason (e.g. wedding block, renovation).
- **bookings**: source (`website` / `mmt` / `goibibo` / `walk-in` / `phone`), OTA booking ID, guest name/phone/email, hotel, room type, rooms, check-in, check-out, guests, amount, status (`held` / `confirmed` / `cancelled` / `no-show`), `ota_synced` (website bookings: has staff closed it on MMT?).
- **inventory_nights**: one row per room type per night: total, sold, blocked. Every booking change updates it inside one transaction.
- **audit_log**: who changed what, when.

## Preventing double bookings

1. **Web buffer**: the website sells `total − web_buffer` rooms per type per night (e.g. buffer 1). MMT can still sell the last room; the website can't. Settable per room type and turned off for slow dates.
2. **Atomic booking**: the website reserves a room only if `sold + blocked < web limit` in the same database write, so two guests can't take the last room together. A 10-minute hold covers the checkout form.
3. **Close-the-loop alert**: every website booking pings staff instantly ("Close 1 Executive Room, Grey Circle, 12–14 Jan, on MMT"). It stays red in the admin panel until someone ticks "done on MMT", and escalates if not ticked within 15 minutes.
4. **Fallback policy** (written now, used rarely): if a clash still happens, the website guest is upgraded or moved to a sister hotel with free transfer. Three hotels in Vijay Nagar make this realistic.

## Features by phase

### Phase 0: groundwork (no guest-facing change) — code done 2026-12-09, Cloudflare setup pending (BOOKING-SETUP.md)
- Move hosting to Cloudflare Pages; move DNS to Cloudflare (free) so the staff login works on the real domain.
- Set up D1, the API skeleton and the admin login.
- Owner sends: room counts per type, current MMT rates and plans, policies, 2–3 sample MMT emails (booking, modification, cancellation).

### Phase 1: admin + MMT email sync (staff-only) — code done 2026-12-17 (see BOOKING-SETUP.md)
- Admin panel: today's arrivals/departures, availability calendar per hotel, bookings list.
- **Booking on/off switch** per hotel and per room type, plus date-range stop-sell.
- Rate editor (base, weekend, season overrides).
- Manual entry for phone, WhatsApp and walk-in bookings, so everything is in one place.
- Gmail script: parse MMT/Goibibo emails → create, modify or cancel bookings automatically; unknown formats go to a "needs review" list instead of being guessed.
- Run alongside the current way of working for 1–2 weeks to check the counts match MMT.

### Phase 2: public booking on the website — code done 2026-12-17
- Booking flow: dates + guests → available room types with prices → guest details → confirm.
- Pay at hotel; booking confirmed instantly (or "request" mode per hotel if preferred).
- Confirmation email with booking ID, plus tap-to-WhatsApp link to the hotel.
- Guest cancellation link (follows the hotel's policy).
- Hidden or "Call to book" automatically when a hotel or room is switched off or sold out.
- The existing availability pill and "Call about this room" buttons point into this flow.

### Payments: Razorpay — code done 2026-12-17 (setup: BOOKING-SETUP.md → Online payments)
- Per hotel: pay at hotel, full online, or deposit %. 15-minute room hold while paying; webhook + signed checkout callback; automatic refund on guest cancellation; refund prompt for staff.
- Booking flow is now a site-wide pop-up (closes only with its X) instead of the `/book/` page.

### Phase 3: later, when needed
- Reports: occupancy, revenue, bookings by source.
- GST invoice PDF.
- Banquet/event enquiries in the same admin.
- Swap the manual MMT step for a channel manager if volume makes it worth it.

## Rules and compliance

- **GST**: rate depends on room price per night and changes with government notifications; the rate is a setting, to be confirmed with the hotel's CA.
- **Guest data (DPDP Act 2023)**: collect only name, phone, email, ID at check-in; privacy notice on the booking page; staff-only access; delete old guest data after a set period.
- **MMT parity**: MMT contracts may require the website not to undercut MMT prices; check the hotel's MMT agreement before offering a lower direct rate.

## What could cost money (and when)

| Item | When | Cost |
|---|---|---|
| Online payments (Razorpay) | Built; on when a hotel chooses it | ~2% per transaction |
| SMS / automated WhatsApp to guests | Only if email isn't enough | Per message |
| Paid tiers | Only above roughly 100k API calls/day or 3,000 emails/month | Unlikely for 3 hotels |
| Channel manager | Only if manual MMT updates become a problem | ~₹1,500–4,000/hotel/month |
| Domain | Already owned (assumed) | Existing renewal |

## Open questions (answer whenever)

1. Which Gmail/Workspace inbox receives MMT booking emails? (The email reader runs there.)
2. Room counts per type per hotel, and current MMT rates/plans.
3. Who closes rooms on MMT when the website books, and who covers nights?
4. Instant confirmation, or staff approval first?
5. Cancellation policy for direct bookings.
6. Where is the site deployed today, and who owns the domain/DNS account?
7. Admin users: who, and should front desk see only their own hotel?
