// Server-only: hotel and room details for the booking pop-up (photos resolved here, so the image table stays
// out of the browser bundle). Prices and availability load live from the booking API.
import type { FlowHotel, FlowImage } from '@/components/booking/BookingFlow';
import { sortedHotels } from '@/lib/hotels';
import { imageInfo } from '@/lib/images';

const photo = (src: string): FlowImage => {
  const i = imageInfo(src);
  return { src: i.defaultSrc, srcSet: i.srcSet, width: i.width, height: i.height };
};

export function flowHotels(): FlowHotel[] {
  return sortedHotels
    .filter((h) => h.status === 'operating')
    .map((h) => ({
      slug: h.slug,
      name: h.name,
      phone: h.phones[0],
      whatsapp: h.whatsapp,
      checkIn: h.checkIn,
      checkOut: h.checkOut,
      facilities: [...new Set([...(h.amenities.property ?? []), ...(h.amenities.dining ?? [])])],
      policies: h.policies,
      rules: h.rules,
      rooms: h.rooms.map((r) => {
        const images = r.images.map(photo);
        return {
          name: r.name,
          description: r.description,
          image: images[0] ?? null,
          images,
          // The room's own list first, then the hotel's in-room list (no repeats)
          // ("Jacuzzi (suites)" etc. only for suites)
          amenities: [...new Set([...r.amenities, ...(h.amenities.room ?? [])])].filter((x) => !/\(suites?\)/i.test(x) || /suite/i.test(r.name)),
          sizeSqft: r.sizeSqft,
          bed: r.bed,
          occupancy: r.occupancy,
        };
      }),
    }));
}
