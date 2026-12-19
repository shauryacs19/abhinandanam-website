// Client helpers for the website booking flow (talks to the Cloudflare booking API on the same domain).

export type ApiRoom = {
  id: number;
  name: string;
  maxGuests: number | null;
  available: boolean;
  fits: boolean;
  fewLeft: number | null;
  total: number;
  perNight: { night: string; price: number }[];
  extraAdults: number;
  extraAdultPrice: number;
  soldOutNights: string[];
};

export type ApiAvailability = {
  hotel: { slug: string; name: string; checkIn: string | null; checkOut: string | null; phone: string | null; whatsapp: string | null; freeCancelHours: number };
  payment?: { mode: 'pay_at_hotel' | 'full' | 'deposit' | string; depositPct: number };
  bookable: boolean;
  rooms: ApiRoom[];
  stay?: { checkIn: string; checkOut: string; adults: number; children: number; rooms: number };
};

export type GuestBooking = {
  ref: string;
  status: string;
  hotel: { slug: string; name?: string; phone?: string | null; whatsapp?: string | null; checkInTime?: string | null; checkOutTime?: string | null };
  room?: string;
  rooms: number;
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
  guestName: string;
  amount: number | null;
  paymentStatus?: string;
  paid?: number;
  refunded?: number;
  canCancel: boolean;
  freeCancelHours: number;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public body: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export async function bookingApi<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, { ...init, headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) } });
  } catch {
    throw new ApiError('Online booking is not reachable right now.', 0);
  }
  const ct = res.headers.get('content-type') ?? '';
  // Static hosting without the booking API answers with an HTML page (or 404): treat as "not available"
  if (!ct.includes('application/json')) throw new ApiError('Online booking is not available on this site yet.', 0);
  const body = (await res.json()) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(String(body.error ?? `Error ${res.status}`), res.status, body);
  return body as T;
}

/** Hotels that can be booked online right now (slug list), or null if the booking API isn't reachable */
export async function onlineHotels(): Promise<Set<string> | null> {
  try {
    const r = await bookingApi<{ hotels: { slug: string }[] }>('hotels');
    return new Set(r.hotels.map((h) => h.slug));
  } catch {
    return null;
  }
}

export const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const parse = (s: string) => new Date(`${s}T00:00:00`);
export const nightsBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000);
export const dayLong = (s: string) => parse(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const dayShort = (s: string) => parse(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
