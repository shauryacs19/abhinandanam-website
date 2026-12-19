export type Env = {
  DB: D1Database;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  /** Local development only (.dev.vars). Ignored unless the request is to localhost. */
  DEV_ADMIN_EMAIL?: string;

  /** Public address of the site, e.g. https://abhinandanam.com (links in emails) */
  SITE_URL?: string;
  /** Shared secret for /api/channels/* (Gmail script, channel manager webhooks). Secret, not a [vars] entry. */
  CHANNEL_INBOUND_SECRET?: string;
  /** Bearer token sent with automatic pushes to channels in 'webhook' mode. Secret. */
  CHANNEL_WEBHOOK_SECRET?: string;

  /** Optional email (Resend). Without it no emails are sent; everything else works. Secret. */
  RESEND_API_KEY?: string;
  /** e.g. "Abhinandanam Hotels <bookings@abhinandanam.com>" (domain verified in Resend) */
  MAIL_FROM?: string;
  /** Comma-separated staff addresses for new-booking alerts */
  STAFF_EMAILS?: string;
  /** Optional Telegram alerts to staff. Secrets. */
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;

  /** Razorpay (online payments). Key id is public; the two secrets are Cloudflare secrets. */
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  RAZORPAY_WEBHOOK_SECRET?: string;
};

export type Role = 'owner' | 'manager' | 'frontdesk';

export type Admin = {
  email: string;
  name: string | null;
  role: Role;
  /** null = every hotel */
  hotel_slug: string | null;
};

/** What the admin middleware puts on context.data */
export type AdminData = { admin: Admin };

export type AdminHandler = PagesFunction<Env, string, AdminData>;

export type BookingStatus = 'held' | 'confirmed' | 'cancelled' | 'no-show' | 'checked-in' | 'checked-out';

export type BookingRow = {
  id: number;
  ref: string;
  source: string;
  ota_ref: string | null;
  status: BookingStatus;
  hotel_slug: string;
  room_type_id: number;
  rooms: number;
  check_in: string;
  check_out: string;
  adults: number;
  children: number;
  guest_name: string;
  guest_phone: string | null;
  guest_email: string | null;
  amount: number | null;
  nightly: string | null;
  notes: string | null;
  overbooked: number;
  payment_status: 'none' | 'pending' | 'paid' | 'refunded' | 'partly_refunded' | 'failed';
  amount_due_online: number | null;
  paid_amount: number;
  refunded_amount: number;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  hold_expires_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Statuses that occupy a room */
export const ACTIVE: BookingStatus[] = ['held', 'confirmed', 'checked-in'];
export const isActive = (s: BookingStatus) => ACTIVE.includes(s);

/** Booking sources that aren't partner channels */
export const DIRECT_SOURCES = ['website', 'phone', 'walk-in', 'whatsapp', 'email'] as const;
