# Abhinandanam booking: go-live steps

Dec 17, 2026 · @Shaurya

Accounts: the hotel company owns every account and invites the developer. See [HANDOVER.md](HANDOVER.md).

## Hosting: Cloudflare Pages, not Vercel

- Host on **Cloudflare Pages**. The booking API and database are built on Cloudflare; they won’t run on Vercel.
- Vercel’s free plan also forbids commercial sites.
- No AWS or other stack needed.

Steps:

1. Sign up free at dash.cloudflare.com.
2. Run `npx wrangler login`.
3. Run `npx wrangler d1 create abhinandanam-booking`; paste the printed `database_id` into `wrangler.toml`.
4. Create the tables, with your email as owner: `$env:OWNER_EMAIL = "you@example.com"; npm run booking:deploy-db`
5. Push the code to GitHub. In Cloudflare: Workers & Pages → Create → **Pages** tab (not the default Worker flow) → Import Git repository → pick the repo, project name `abhinandanam-website`, framework None. Build command `npm run build`, output folder `out`.
6. Check `https://<project>.pages.dev/api/health` loads.
7. Add your domain to Cloudflare, change the nameservers at your registrar, then Pages → Custom domains → add it.
8. Change `SITE_URL` in `wrangler.toml` to `https://<your domain>` and push (the dashboard locks plain variables when `wrangler.toml` exists).

## Admin portal

The admin is at `https://<your domain>/admin/`. Staff log in with a code emailed to them; no passwords are stored.

Set-up (once):

1. Cloudflare → Zero Trust → choose the **Free** plan (50 users; it may ask for a card but doesn’t charge).
2. Settings → Authentication → add **One-time PIN**.
3. Access → Applications → Add → Self-hosted. Protect the paths `admin` and `api/admin` on your domain. Policy: Allow → Emails → your staff emails.
4. Copy the app’s **AUD tag** and your team domain (`<team>.cloudflareaccess.com`) into `ACCESS_AUD` and `ACCESS_TEAM_DOMAIN` in `wrangler.toml`, then push.
5. Add each staff member to the database too (command in BOOKING-SETUP.md, step 8). Roles: owner, manager, front desk.

What you can do there:

- Switch any hotel or room type on or off for online booking.
- Set room counts, prices per night, weekend prices, extra-adult charge.
- Close dates (website only, or all partners).
- Choose how guests pay: at hotel, in full online, or a deposit.
- See Today’s arrivals, departures and alerts; add phone, walk-in or WhatsApp bookings by hand.

## Sync with MakeMyTrip, Goibibo and other partners

Partner bookings come in automatically for free; our bookings go to MMT by a staff step, unless you pay for a channel manager. Goibibo shares MMT’s system, so one connection covers both.

**MMT bookings into our system (automatic, free):**

1. Add the secret `CHANNEL_INBOUND_SECRET` (32+ random characters) in Cloudflare → Pages → Settings → Variables and secrets.
2. In the Gmail inbox that receives MMT booking emails, set up `scripts/ota-gmail-sync.gs` (steps are at the top of that file). It forwards new bookings, changes and cancellations every minute.
3. Admin → Partners: paste the MMT extranet link; under Names, enter MMT’s room names where they differ from ours.
4. Emails it can’t read clearly land in **Partner emails to review** for staff to fix.
5. Send 2–3 real MMT emails (a booking, a change, a cancellation) so the reader can be tuned; it hasn’t seen real ones yet.

**Our website bookings to MMT (staff step, free):**

- Each website booking creates a to-do in Admin → Partners with the exact number to set, e.g. “21–23 Dec: set 2 rooms”.
- Staff set it in the MMT app and tick it done.

**Fully automatic both ways (paid, optional):**

- MMT only allows automatic sync through a certified channel manager (STAAH, AxisRooms, eZee and similar).
- The system already has a slot to plug one in; set the partner’s mode to Automatic and add `CHANNEL_WEBHOOK_SECRET`.

**Before switching the website on:** run 1–2 weeks with online booking off while MMT emails flow in, and check room counts match the extranet.

## Payment gateway (Razorpay)

1. Sign up at razorpay.com and finish KYC: business PAN, bank account, GST if registered, website URL. The site’s privacy and terms pages need your real policies (including refunds) first.
2. **Test first:** in Test mode, generate API keys and put them in `.dev.vars` on your computer: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. Never paste keys into chat or commit them.
3. Restart the local booking server, set a hotel to “in full online” in the admin, and book with Razorpay’s test UPI or test cards.
4. **Go live:** generate Live keys and add all three as Cloudflare secrets (`npx wrangler pages secret put RAZORPAY_KEY_ID --project-name abhinandanam-website`, same for the other two).
5. Razorpay → Webhooks → Add: URL `https://<your domain>/api/payments/razorpay`, the same webhook secret, events payment.captured, order.paid, payment.failed, refund.processed.
6. Make one small real booking and refund it to check the whole loop.
7. In Admin → Rooms & hotels, choose per hotel: pay at hotel, in full online, or a deposit %.

How it behaves: rooms are held 15 minutes while the guest pays; unpaid holds are released automatically; guest cancellations inside the free window are refunded automatically.

## Checking a booking reached the database

- **Admin → Today / Bookings:** every booking shows with its code (e.g. ABH-7K3Q9P), source (website or MMT), status and payment.
- **Guest side:** the confirmation screen shows the same code, plus an email if email is set up.
- **Razorpay dashboard:** the payment and its order ID match the booking (shown in the admin booking dialog).
- **Database directly:**

```
npx wrangler d1 execute abhinandanam-booking --remote --command "SELECT ref, source, status, guest_name, check_in, amount FROM bookings ORDER BY id DESC LIMIT 10"
```

## Sending booking details to the hotel

- Every booking (website, MMT, phone) appears instantly in the admin for that hotel’s staff.
- **Email alerts to the hotel:** add the secret `STAFF_EMAILS` (comma-separated) plus a free Resend account: `RESEND_API_KEY` and `MAIL_FROM`.
- **Telegram alerts (free, instant on phone):** create a bot with @BotFather; add `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.
- Alerts carry guest name, phone, dates, room, amount and the MMT update to make.
- **Guest confirmation email:** sent automatically once Resend is set up.
- Automated WhatsApp messages cost money per message, so alerts use Telegram and email.

## Costs and platforms

Running cost is ₹0 a month apart from Razorpay’s fee per payment; a channel manager is the only optional monthly cost.

| What | Platform | Cost |
| --- | --- | --- |
| Website, booking API, database | Cloudflare Pages + D1 | ₹0 |
| Staff login (up to 50) | Cloudflare Zero Trust | ₹0 |
| MMT email reader | Google Apps Script | ₹0 |
| Guest + staff emails (3,000/month) | Resend | ₹0 |
| Staff alerts | Telegram | ₹0 |
| Online payments | Razorpay | \~2% per payment, no monthly fee |
| Domain | Your registrar | Existing renewal |
| Automatic MMT sync (optional) | Channel manager (STAAH, AxisRooms, eZee) | \~₹1,500–4,000 per hotel per month |

Free limits (100,000 API requests a day, 3,000 emails a month) are far above what three hotels use.

## Remaining to-do before launch

- [ ] Commit the current work and merge branch `feature/booking-engine` into main
- [ ] Cloudflare setup: hosting, database, domain (Hosting section)
- [ ] Staff login and staff list (Admin portal section)
- [ ] Enter room counts and prices for each room type in the admin
- [ ] Gmail script on the MMT inbox; send 2–3 real MMT emails to tune the reader
- [ ] Run 1–2 weeks with website booking off; check counts match MMT
- [ ] Real privacy, terms and cancellation policies on the site
- [ ] Razorpay KYC, test, then live keys and webhook
- [ ] Email (Resend) and Telegram alerts
- [ ] Confirm GST treatment with the CA (prices are entered including tax)
- [ ] Check the MMT contract on whether the website may be cheaper than MMT
- [ ] Decide who updates MMT after website bookings, and who covers nights
- [ ] Switch hotels on for online booking in the admin
