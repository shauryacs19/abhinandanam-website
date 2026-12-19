-- Online payments (Razorpay). See BOOKING-SETUP.md "Online payments".

-- How guests pay for website bookings at this hotel:
--   pay_at_hotel = no online payment (booking confirmed at once)
--   full         = pay the whole amount online to confirm
--   deposit      = pay deposit_pct % online to confirm, the rest at the hotel
ALTER TABLE hotels ADD COLUMN payment_mode TEXT NOT NULL DEFAULT 'pay_at_hotel' CHECK (payment_mode IN ('pay_at_hotel','full','deposit'));
ALTER TABLE hotels ADD COLUMN deposit_pct INTEGER NOT NULL DEFAULT 25 CHECK (deposit_pct BETWEEN 1 AND 100);

-- Payment state of a booking. A website booking awaiting payment is status 'held' (rooms reserved until
-- hold_expires_at, ~15 min); paying confirms it.
ALTER TABLE bookings ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'none' CHECK (payment_status IN ('none','pending','paid','refunded','partly_refunded','failed'));
ALTER TABLE bookings ADD COLUMN amount_due_online INTEGER;      -- rupees the guest must pay online
ALTER TABLE bookings ADD COLUMN paid_amount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN refunded_amount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE bookings ADD COLUMN razorpay_order_id TEXT;
ALTER TABLE bookings ADD COLUMN razorpay_payment_id TEXT;
CREATE UNIQUE INDEX bookings_rzp_order ON bookings (razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;
CREATE INDEX bookings_held ON bookings (status, hold_expires_at);

-- Every payment event received (webhook / checkout callback), for audit and to ignore repeats
CREATE TABLE payment_events (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  provider         TEXT NOT NULL DEFAULT 'razorpay',
  event_id         TEXT UNIQUE,                    -- x-razorpay-event-id, or 'checkout:<payment id>'
  event            TEXT NOT NULL,                  -- payment.captured, order.paid, refund.processed, checkout.success …
  booking_ref      TEXT,
  payment_id       TEXT,
  amount           INTEGER,                        -- rupees
  payload          TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- While a booking awaits payment we keep the guest's manage-link token, so the confirmation email can include
-- the link even when the payment is confirmed by the webhook (guest closed the page). Cleared once emailed.
ALTER TABLE bookings ADD COLUMN pending_token TEXT;
