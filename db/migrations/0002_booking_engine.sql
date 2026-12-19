-- Booking engine (Phases 1 + 2): prices, per-night availability, OTA channels, guest self-service.
-- See BOOKING-PLAN.md. Never edit this file once it has been applied on Cloudflare; add 0003_*.sql instead.

-- ── Prices ─────────────────────────────────────────────────────────────────────
-- Base price per room per night, INCLUDING taxes (what the guest pays). Date-range overrides live in `rates`
-- (latest row wins). A room type with no price is never sold online.
ALTER TABLE room_types ADD COLUMN base_price INTEGER CHECK (base_price >= 0);
ALTER TABLE room_types ADD COLUMN weekend_price INTEGER CHECK (weekend_price >= 0);     -- Fri + Sat nights; NULL = base_price
ALTER TABLE room_types ADD COLUMN base_occupancy INTEGER NOT NULL DEFAULT 2;            -- adults included in the price
ALTER TABLE room_types ADD COLUMN extra_adult_price INTEGER NOT NULL DEFAULT 0;         -- per extra adult per night

-- Guests may cancel online until this many hours before check-in day (12:00 noon IST). 0 = never online.
ALTER TABLE hotels ADD COLUMN free_cancel_hours INTEGER NOT NULL DEFAULT 24;
-- Front-desk contact shown to guests (kept in step with data/hotels.ts by the seed script)
ALTER TABLE hotels ADD COLUMN phone TEXT;
ALTER TABLE hotels ADD COLUMN whatsapp TEXT;

-- ── Availability ───────────────────────────────────────────────────────────────
-- Per night: how many rooms of the type may be occupied before the WEBSITE stops selling.
-- NULL = total_rooms - web_buffer. Set it lower to hold rooms back for a date, higher (up to total) to sell all.
ALTER TABLE inventory_nights ADD COLUMN sellable INTEGER CHECK (sellable >= 0);

-- 1 = the closure also goes to MakeMyTrip & co. (renovation, wedding block); 0 = website only.
ALTER TABLE stop_sell ADD COLUMN all_channels INTEGER NOT NULL DEFAULT 1;

-- ── Bookings: rebuilt to allow any channel as source, plus guest self-service ───
CREATE TABLE bookings_new (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  ref              TEXT NOT NULL UNIQUE,           -- our booking code shown to guests, e.g. ABH-7K3Q9P
  source           TEXT NOT NULL,                  -- 'website' | 'phone' | 'walk-in' | 'whatsapp' | 'email' | a channels.code
  ota_ref          TEXT,                           -- the partner's booking ID
  status           TEXT NOT NULL CHECK (status IN ('held','confirmed','cancelled','no-show','checked-in','checked-out')),
  hotel_slug       TEXT NOT NULL REFERENCES hotels(slug),
  room_type_id     INTEGER NOT NULL REFERENCES room_types(id),
  rooms            INTEGER NOT NULL DEFAULT 1 CHECK (rooms > 0),
  check_in         TEXT NOT NULL,
  check_out        TEXT NOT NULL,                  -- departure day, not a night stayed
  adults           INTEGER NOT NULL DEFAULT 1,
  children         INTEGER NOT NULL DEFAULT 0,
  guest_name       TEXT NOT NULL,
  guest_phone      TEXT,
  guest_email      TEXT,
  amount           INTEGER,                        -- total in rupees incl. tax
  nightly          TEXT,                           -- JSON [{ night, price }] per room, as quoted
  notes            TEXT,
  hold_expires_at  TEXT,
  manage_token_hash TEXT,                          -- SHA-256 of the guest's "manage booking" link token
  overbooked       INTEGER NOT NULL DEFAULT 0,     -- 1 = more rooms sold than exist on some night
  cancelled_at     TEXT,
  cancel_reason    TEXT,
  created_by       TEXT,                           -- admin email, or 'guest' / 'channel:<code>'
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  CHECK (check_out > check_in)
);
INSERT INTO bookings_new (id, ref, source, ota_ref, status, hotel_slug, room_type_id, rooms, check_in, check_out, adults, children,
                          guest_name, guest_phone, guest_email, amount, notes, hold_expires_at, created_by, created_at, updated_at)
  SELECT id, ref, source, ota_ref, status, hotel_slug, room_type_id, rooms, check_in, check_out, adults, children,
         guest_name, guest_phone, guest_email, amount, notes, hold_expires_at, created_by, created_at, updated_at FROM bookings;
DROP TABLE bookings;
ALTER TABLE bookings_new RENAME TO bookings;
CREATE INDEX bookings_stay ON bookings (room_type_id, check_in, check_out);
CREATE INDEX bookings_hotel_in ON bookings (hotel_slug, check_in);
CREATE UNIQUE INDEX bookings_ota ON bookings (source, ota_ref) WHERE ota_ref IS NOT NULL;

-- A booking statement inserts 0 here when it would oversell, failing the CHECK and rolling back the whole batch.
CREATE TABLE booking_guard (ok INTEGER NOT NULL CHECK (ok = 1));

-- ── Channels (MakeMyTrip, Goibibo, other partners) ─────────────────────────────
-- mode: off      = not used
--       manual   = staff update the partner's extranet; the admin panel lists what to change ("sync to-do")
--       webhook  = pushed automatically to a channel manager / partner API at `endpoint` (CHANNEL_WEBHOOK_SECRET)
CREATE TABLE channels (
  code             TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  mode             TEXT NOT NULL DEFAULT 'off' CHECK (mode IN ('off','manual','webhook')),
  covered_by       TEXT REFERENCES channels(code), -- e.g. Goibibo: changes made on the MakeMyTrip extranet cover it
  sync_rates       INTEGER NOT NULL DEFAULT 0,     -- also send price changes (not only availability)
  rate_adjust_pct  INTEGER NOT NULL DEFAULT 0,     -- partner price = our price × (1 + pct/100)
  endpoint         TEXT,
  extranet_url     TEXT,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
INSERT INTO channels (code, name, mode, covered_by, sort_order) VALUES
  ('mmt',        'MakeMyTrip',  'manual', NULL,  1),
  ('goibibo',    'Goibibo',     'manual', 'mmt', 2),
  ('booking_com','Booking.com', 'off',    NULL,  3),
  ('agoda',      'Agoda',       'off',    NULL,  4),
  ('expedia',    'Expedia',     'off',    NULL,  5),
  ('cleartrip',  'Cleartrip',   'off',    NULL,  6),
  ('airbnb',     'Airbnb',      'off',    NULL,  7);

-- What each partner calls our hotels and rooms (used to match incoming bookings and in pushes).
CREATE TABLE channel_hotels (
  channel          TEXT NOT NULL REFERENCES channels(code) ON DELETE CASCADE,
  hotel_slug       TEXT NOT NULL REFERENCES hotels(slug) ON DELETE CASCADE,
  external_name    TEXT,
  external_code    TEXT,
  PRIMARY KEY (channel, hotel_slug)
);
CREATE TABLE channel_rooms (
  channel          TEXT NOT NULL REFERENCES channels(code) ON DELETE CASCADE,
  room_type_id     INTEGER NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
  external_name    TEXT,
  external_code    TEXT,
  PRIMARY KEY (channel, room_type_id)
);

-- Outgoing changes a partner must receive. The values to send are worked out when the task is shown or pushed,
-- so a task never carries stale numbers.
CREATE TABLE channel_tasks (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  channel          TEXT NOT NULL REFERENCES channels(code) ON DELETE CASCADE,
  room_type_id     INTEGER NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
  kind             TEXT NOT NULL CHECK (kind IN ('availability','rate')),
  date_from        TEXT NOT NULL,
  date_to          TEXT NOT NULL,                  -- inclusive
  reason           TEXT,
  booking_ref      TEXT,
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','failed','skipped')),
  attempts         INTEGER NOT NULL DEFAULT 0,
  last_error       TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  done_at          TEXT,
  done_by          TEXT,
  CHECK (date_to >= date_from)
);
CREATE INDEX channel_tasks_open ON channel_tasks (status, channel);

-- Booking messages received from partners (emails forwarded by the Gmail script, or partner/channel-manager webhooks).
CREATE TABLE inbound_messages (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  channel          TEXT,
  message_id       TEXT UNIQUE,                    -- Gmail message id / partner event id (dedupe)
  received_at      TEXT,
  sender           TEXT,
  subject          TEXT,
  body             TEXT,
  parsed           TEXT,                           -- JSON of what we understood
  status           TEXT NOT NULL CHECK (status IN ('applied','needs_review','ignored','duplicate')),
  booking_ref      TEXT,
  note             TEXT,                           -- why it needs review
  resolved_by      TEXT,
  resolved_at      TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX inbound_status ON inbound_messages (status, id);
