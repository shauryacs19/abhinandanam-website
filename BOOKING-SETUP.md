# Booking system: setup and local use

What Phase 0 adds (see [BOOKING-PLAN.md](BOOKING-PLAN.md) for the whole plan):

| Path | What |
|---|---|
| `wrangler.toml` | Cloudflare Pages project: static `out/` + API + D1 database |
| `db/migrations/0001_init.sql` | Database tables: hotels, room types, rates, stop-sell, bookings, inventory, admins, audit log |
| `scripts/gen-booking-seed.mjs` | Writes `db/seed.sql` from `data/hotels.ts` (all hotels/rooms, everything **off**, 0 rooms) |
| `functions/api/*` | Booking API (Cloudflare Pages Functions) |
| `public/admin/index.html` | Staff admin page at `/admin/`: booking on/off per hotel and room type, room counts, change log |

API so far:

| Endpoint | Who | Does |
|---|---|---|
| `GET /api/health` | anyone | database check |
| `GET /api/hotels` | anyone | hotels + room types currently bookable on the website |
| `GET /api/admin/me` | staff | who is signed in |
| `GET /api/admin/hotels` | staff | hotels, room types, switches |
| `PATCH /api/admin/hotels/:slug` | owner, manager | `{ "booking_enabled": false }` delists a hotel instantly |
| `PATCH /api/admin/room-types/:id` | owner, manager | `booking_enabled`, `total_rooms`, `web_buffer`, `max_guests` |
| `GET /api/admin/audit` | staff | last 100 changes |

Roles: **owner** (everything), **manager** (their hotel, or all if no hotel set), **frontdesk** (view only for now).

---

## Run it on your computer (no Cloudflare account needed)

First time only: create your local login file and the local database.

```powershell
Copy-Item .dev.vars.example .dev.vars
```

Edit `.dev.vars` and put your email in `DEV_ADMIN_EMAIL`, then:

```powershell
npm run booking:db
```

Start the site + API together (builds first):

```powershell
npm run booking:dev
```

Open http://localhost:8788/admin/ for the admin page, http://localhost:8788/ for the website.

For front-end work with hot reload, run the API from the last build and the dev server side by side
(`npm run dev` forwards `/api/*` to port 8788):

```powershell
npx wrangler pages dev out --port 8788
```

```powershell
npm run dev
```

Then http://localhost:3000/book/ is the guest booking flow.

Local data lives in `.wrangler/` (git-ignored). Delete that folder and re-run `npm run booking:db` to start fresh.

---

## Put it live on Cloudflare (one time, ₹0)

You do these steps in your own accounts; nothing here needs a paid plan.

**1. Cloudflare account.** Sign up free at dash.cloudflare.com.

**2. Log Wrangler in** (opens the browser):

```powershell
npx wrangler login
```

**3. Create the database** and copy the `database_id` it prints into `wrangler.toml`:

```powershell
npx wrangler d1 create abhinandanam-booking
```

**4. Create the tables + hotels on Cloudflare**, with your email as the first owner:

```powershell
$env:OWNER_EMAIL = "you@example.com"; npm run booking:deploy-db
```

**5. Create the Pages project.** Push this repo to GitHub, then in Cloudflare: Workers & Pages → Create → Pages → Connect to Git → pick the repo.
Build command `npm run build`, output directory `out`. Cloudflare reads the database link from `wrangler.toml`.
You get a free `abhinandanam-website.pages.dev` address; check `/api/health` there.

**6. Your domain.** Add the domain to Cloudflare (free plan) and change the nameservers at your registrar to the two Cloudflare gives you. Then Pages project → Custom domains → add it. Remove the old host (Vercel/Netlify) once the site loads from Cloudflare.

**7. Staff login (Cloudflare Access).** Zero Trust → choose the **Free** plan (50 users). Cloudflare may ask for a card to activate Zero Trust; the Free plan isn't charged.
- Settings → Authentication → add **One-time PIN** (emailed codes, no passwords).
- Access → Applications → Add → **Self-hosted**. Add two destinations on your domain: path `admin` and path `api/admin`. Policy: **Allow**, Include → Emails → the staff emails.
- Copy the application's **AUD tag** and your **team domain** (`<team>.cloudflareaccess.com`) into `ACCESS_AUD` and `ACCESS_TEAM_DOMAIN` in `wrangler.toml`, commit, push.
- Never add `DEV_ADMIN_EMAIL` on Cloudflare; it only works on localhost anyway.

**8. Add more staff.** They need to be in the Access policy (step 7) **and** in the database:

```powershell
npx wrangler d1 execute abhinandanam-booking --remote --command "INSERT INTO admin_users (email, name, role, hotel_slug) VALUES ('desk@example.com', 'Front desk', 'frontdesk', 'the-grey-circle')"
```

(A staff screen for this comes in Phase 1.)

**9. Enter room counts.** Open `https://<your domain>/admin/`, sign in with the emailed code, enter each room type's count from the MakeMyTrip extranet, and switch on what should be bookable. Nothing is sold yet: the public booking flow is Phase 2.

---

## Phases 1–2: what's built (2026-12-17)

| Where | What |
|---|---|
| Booking pop-up (every page) | Guest booking in a pop-up that closes only with its X: dates + guests → live rooms and prices → details → (Razorpay payment if the hotel takes payment online) → confirmed. Opened by the booking bar, "Book now" / "Check availability" buttons and the phone bar's Book button. Falls back to WhatsApp/call when a hotel isn't open online or the API isn't running. `/book/?hotel=…&in=…&out=…` still works for old links: it opens the pop-up. |
| `/booking/?ref=…&t=…` | Guest's private link: view, cancel inside the hotel's free-cancellation window. |
| Home + hotel page booking bar | Opens the pop-up for hotels open online, WhatsApp for the rest. |
| `/admin/` Today | Arrivals, departures, check-in/out/no-show, overbooking and partner alerts. |
| `/admin/` Bookings | Search, edit dates/room/guests, cancel, reinstate; add phone, walk-in, WhatsApp or partner bookings by hand. |
| `/admin/` Rates & availability | Calendar per room type: price per night, rooms the website may sell, booked/total. Bulk change any date range or weekdays: set price, back to base price, set rooms for the website, close (website only or all partners), reopen. |
| `/admin/` Rooms & hotels | Room counts, held back, base and Fri/Sat price, adults included, extra-adult charge, max guests, on/off switches, guest cancellation window, how website guests pay (at hotel / in full online / deposit %). |
| `/admin/` Partners | Partner sync to-do, partner emails needing review, partner settings and names. |

Money: whole rupees, **prices include taxes** (confirm GST treatment with the CA). Atomic booking: the website can't sell
the last room twice (tested: 5 simultaneous bookings for 2 free rooms → exactly 2 succeed).

### How partners stay in sync

Each partner (MakeMyTrip, Goibibo, Booking.com, Agoda, Expedia, Cleartrip, Airbnb; more can be added as rows in `channels`)
has a mode under Admin → Partners:

- **Staff update extranet** (default for MakeMyTrip; Goibibo shares MMT's inventory so it's covered): every booking,
  cancellation, closure or room-count change from any other source adds a card to the sync to-do with the **exact
  numbers to set** per date range ("12–14 Jan: set 2 rooms available"). Numbers are always current, so a missed step
  can't drift. Staff alerts (Telegram/email) include the same line. Tick "Done" once set on the extranet.
- **Automatic (channel manager / API)**: changes are POSTed as JSON to the partner's endpoint with
  `Authorization: Bearer CHANNEL_WEBHOOK_SECRET` (body: channel, kind, hotel, room with partner names/codes,
  nights [{date, available, price, closed}]). Use this when a channel manager (STAAH, AxisRooms, eZee…) is added: a
  small connector maps it to that product's API. Bookings coming back from it go to `POST /api/channels/booking`.
- **Prices too** + **Price ±%**: also send price changes, optionally marked up for commission. Check MMT price parity.

Incoming partner bookings, changes and cancellations:

- `scripts/ota-gmail-sync.gs` (Google Apps Script, free) forwards partner emails every minute to
  `POST /api/channels/email`. The server reads booking ID, dates, hotel, room, guests, amount; matches hotel/room
  (partner names under Partners → Names first, then our names); creates/changes/cancels the booking; dedupes repeats.
- Partner bookings are never refused: if one oversells, it is flagged **Overbooked** on Today with an alert.
- Anything not read with confidence lands in **Partner emails to review**, where staff correct the fields and add it.
- The email reader is untested against real MMT/Goibibo emails: send 2–3 real samples (booking, change, cancellation)
  to tune it.

### Partner sync: go-live steps

1. Secrets on Cloudflare (Pages project → Settings → Variables and secrets, type **Secret**):
   `CHANNEL_INBOUND_SECRET` (any 32+ random characters). Optional: `RESEND_API_KEY` + `MAIL_FROM` (guest emails),
   `STAFF_EMAILS`, `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` (staff alerts), `CHANNEL_WEBHOOK_SECRET`.
   Plain variable: `SITE_URL` = `https://<your domain>` in `wrangler.toml` under `[vars]` (links in guest emails).
2. Apply the new migration: `npm run booking:deploy-db` (runs `0002_booking_engine.sql`).
3. Gmail script: follow the steps at the top of `scripts/ota-gmail-sync.gs` in the inbox that receives MMT emails.
4. Admin → Partners: paste the MMT extranet link; under Names, enter MMT's room names where they differ from ours.
5. Admin → Rooms & hotels: room counts, prices; switch rooms and hotels on.
6. Run 1–2 weeks with the website switched off while MMT emails flow in; compare counts with the extranet.

---

## Online payments (Razorpay)

Each hotel chooses in **Admin → Rooms & hotels → "Website guests pay"**: *at the hotel* (default), *in full online*, or
*a deposit online, rest at hotel* (deposit %). Online options are refused until the Razorpay keys are set. Razorpay
charges about 2% per payment; there's no setup or monthly fee on the standard plan.

**How a paid booking works**

1. The guest confirms in the booking pop-up. The rooms are **held for 15 minutes** (status *Awaiting payment*) and a
   Razorpay order is created for the amount due now.
2. Razorpay Checkout opens (UPI, cards, net banking, wallets). On success the page sends the signed result to
   `/api/bookings/<ref>/pay`; the server checks the signature, marks it paid and confirms the booking.
3. The **webhook** `/api/payments/razorpay` does the same thing, so the booking is confirmed even if the guest closes
   the page right after paying. Whichever arrives second does nothing.
4. Holds not paid in time are released automatically (checked on every search and booking, and when staff open the
   admin). If a payment still arrives after that, the booking is put back and flagged *overbooked* if its room was
   resold, and staff are alerted.
5. Partners (MakeMyTrip etc.) are told about a paid booking only once it's confirmed, never about unpaid holds.

**Refunds.** A guest who cancels online inside the free-cancellation window gets everything they paid refunded
automatically. When staff cancel or mark a no-show, the admin asks how much to refund (0 = none). If Razorpay refuses
a refund, the booking change still goes through and staff see "refund failed: refund it in the Razorpay dashboard"
(guest cancellations also send this as a staff alert). Refunds take Razorpay's normal 5–7 working days.

**Setup (one time)**

1. Create an account at razorpay.com and finish KYC (business PAN, bank account, GST if registered, website URL with
   the privacy and terms pages: `/privacy/` and `/terms/` need the real policies first, including refunds).
2. **Test first.** Dashboard → switch to *Test mode* → Account & Settings → API Keys → generate. Put them in
   `.dev.vars` (never paste them into chat or commit them):
   ```
   RAZORPAY_KEY_ID=rzp_test_...
   RAZORPAY_KEY_SECRET=...
   RAZORPAY_WEBHOOK_SECRET=any-long-random-string
   ```
   Restart `npx wrangler pages dev out`, set a hotel to *in full online* in the admin and book with Razorpay's test
   UPI / test cards. (The webhook can't reach localhost; the page's own confirmation covers local testing.)
3. **Go live.** Generate *Live mode* keys and add them to Cloudflare as secrets:
   ```powershell
   npx wrangler pages secret put RAZORPAY_KEY_ID --project-name abhinandanam-website
   npx wrangler pages secret put RAZORPAY_KEY_SECRET --project-name abhinandanam-website
   npx wrangler pages secret put RAZORPAY_WEBHOOK_SECRET --project-name abhinandanam-website
   ```
   (The key id is public, so it could also be a plain variable; keeping all three as secrets is simpler.)
4. **Webhook.** Razorpay Dashboard → Account & Settings → Webhooks → Add: URL `https://<your domain>/api/payments/razorpay`,
   secret = the same `RAZORPAY_WEBHOOK_SECRET`, events **payment.captured**, **order.paid**, **payment.failed**,
   **refund.processed**. Save, then make one small real booking and refund it to check the whole loop.
5. Payment capture: leave Razorpay's default *automatic capture* on.

All payment events are logged in the `payment_events` table; the booking dialog in the admin shows paid, refunded,
due-at-hotel and the Razorpay payment id.

## Adding a hotel or room type later

Add it to `data/hotels.ts` as usual, then re-run the seed (locally: `npm run booking:db`; live: step 4). Existing counts and switches are never overwritten.

Schema changes go in a new numbered file in `db/migrations/` (never edit `0001_init.sql` once it's live).
