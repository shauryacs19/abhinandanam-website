-- Booking system, first schema (Phase 0). See BOOKING-PLAN.md.
-- Dates are 'YYYY-MM-DD' (hotel local time, IST). Money is whole rupees (INTEGER).
-- Timestamps are ISO-8601 UTC strings.

CREATE TABLE hotels (
  slug             TEXT PRIMARY KEY,               -- same slug as data/hotels.ts
  name             TEXT NOT NULL,
  booking_enabled  INTEGER NOT NULL DEFAULT 0,     -- the "delist" switch: 0 = not bookable on our site
  check_in         TEXT,
  check_out        TEXT,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE room_types (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  hotel_slug       TEXT NOT NULL REFERENCES hotels(slug) ON DELETE CASCADE,
  name             TEXT NOT NULL,                  -- matches the MakeMyTrip room name
  total_rooms      INTEGER NOT NULL DEFAULT 0 CHECK (total_rooms >= 0),
  web_buffer       INTEGER NOT NULL DEFAULT 1 CHECK (web_buffer >= 0),  -- rooms the website never sells
  max_guests       INTEGER,
  booking_enabled  INTEGER NOT NULL DEFAULT 0,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (hotel_slug, name)
);

-- Price per night for a date range; the latest-created matching row wins (season overrides base).
CREATE TABLE rates (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  room_type_id     INTEGER NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
  date_from        TEXT NOT NULL,
  date_to          TEXT NOT NULL,                  -- inclusive
  meal_plan        TEXT NOT NULL DEFAULT 'EP' CHECK (meal_plan IN ('EP','CP','MAP','AP')),
  price            INTEGER NOT NULL CHECK (price >= 0),
  weekend_price    INTEGER CHECK (weekend_price >= 0),  -- Fri + Sat nights; NULL = same as price
  extra_person     INTEGER CHECK (extra_person >= 0),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  CHECK (date_to >= date_from)
);
CREATE INDEX rates_lookup ON rates (room_type_id, date_from, date_to);

-- Close a whole hotel (room_type_id NULL) or one room type for a date range.
CREATE TABLE stop_sell (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  hotel_slug       TEXT NOT NULL REFERENCES hotels(slug) ON DELETE CASCADE,
  room_type_id     INTEGER REFERENCES room_types(id) ON DELETE CASCADE,
  date_from        TEXT NOT NULL,
  date_to          TEXT NOT NULL,                  -- inclusive
  reason           TEXT,
  created_by       TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  CHECK (date_to >= date_from)
);

CREATE TABLE bookings (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  ref              TEXT NOT NULL UNIQUE,           -- our booking code shown to guests, e.g. ABH-7K3Q9P
  source           TEXT NOT NULL CHECK (source IN ('website','mmt','goibibo','phone','walk-in','whatsapp')),
  ota_ref          TEXT,                           -- MakeMyTrip / Goibibo booking ID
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
  notes            TEXT,
  hold_expires_at  TEXT,                           -- for status 'held' (checkout in progress)
  ota_synced       INTEGER NOT NULL DEFAULT 0,     -- website booking: staff closed it on MMT
  ota_synced_by    TEXT,
  ota_synced_at    TEXT,
  created_by       TEXT,                           -- admin email, or 'guest' / 'mmt-mail'
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  CHECK (check_out > check_in)
);
CREATE INDEX bookings_stay ON bookings (room_type_id, check_in, check_out);
CREATE UNIQUE INDEX bookings_ota ON bookings (source, ota_ref) WHERE ota_ref IS NOT NULL;

-- One row per room type per night: kept in step with bookings inside the same transaction,
-- so "is there a room?" is a single-row check and two guests can't take the last room.
CREATE TABLE inventory_nights (
  room_type_id     INTEGER NOT NULL REFERENCES room_types(id) ON DELETE CASCADE,
  night            TEXT NOT NULL,
  sold             INTEGER NOT NULL DEFAULT 0 CHECK (sold >= 0),
  PRIMARY KEY (room_type_id, night)
);

-- Who can use the admin panel. Login itself is Cloudflare Access (email one-time code).
CREATE TABLE admin_users (
  email            TEXT PRIMARY KEY COLLATE NOCASE,
  name             TEXT,
  role             TEXT NOT NULL CHECK (role IN ('owner','manager','frontdesk')),
  hotel_slug       TEXT REFERENCES hotels(slug),   -- NULL = all hotels
  active           INTEGER NOT NULL DEFAULT 1,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE audit_log (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  at               TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  actor            TEXT NOT NULL,
  action           TEXT NOT NULL,                  -- e.g. 'hotel.booking_enabled'
  target           TEXT NOT NULL,                  -- e.g. 'hotel:the-grey-circle'
  detail           TEXT                            -- JSON: { from, to }
);
CREATE INDEX audit_at ON audit_log (at);
