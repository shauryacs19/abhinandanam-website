import type { Admin } from './types';

/** Can see this hotel in the admin panel */
export const canView = (a: Admin, hotel: string) => a.hotel_slug === null || a.hotel_slug === hotel;

/** Can change switches, room counts, prices and availability for this hotel (not front desk) */
export const canManage = (a: Admin, hotel: string) => a.role !== 'frontdesk' && canView(a, hotel);

/** Can add and update bookings (front desk included) */
export const canBook = canView;

/** Partner (channel) settings affect every hotel: owner only */
export const canConfigure = (a: Admin) => a.role === 'owner';
