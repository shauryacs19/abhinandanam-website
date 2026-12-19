// Opens the site-wide booking pop-up (components/booking/BookingModal.tsx) from any button.
// room: a room type's name (from a room card's "Book this room"): the flow goes straight to that room once dates are chosen.
export type BookingStart = { hotel?: string; room?: string; checkIn?: string; checkOut?: string; adults?: number; children?: number; rooms?: number };

export const BOOKING_EVENT = 'abh:open-booking';

export function openBooking(start: BookingStart = {}) {
  window.dispatchEvent(new CustomEvent<BookingStart>(BOOKING_EVENT, { detail: start }));
}
