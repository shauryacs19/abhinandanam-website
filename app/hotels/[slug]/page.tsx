import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowRight, Baby, BedSingle, Check, Clock, FileText, IdCard, Images, Mail, MapPin, MessageCircle, Navigation, PawPrint, Phone, Plane, TrainFront, TramFront, Users } from 'lucide-react';
import SubNav from '@/components/SubNav';
import AvailabilityBar from '@/components/AvailabilityBar';
import RoomCard from '@/components/RoomCard';
import HotelGallery from '@/components/HotelGallery';
import Img from '@/components/Img';
import Photo from '@/components/Photo';
import MapEmbed from '@/components/MapEmbed';
import CopyButton from '@/components/CopyButton';
import HotelCard from '@/components/HotelCard';
import CallBand from '@/components/CallBand';
import GuestStories from '@/components/GuestStories';
import StickyBookBar from '@/components/StickyBookBar';
import JsonLd from '@/components/JsonLd';
import Stars from '@/components/Stars';
import { categoryLabels, galleryFor, getHotel, hotels, isPlaceholder, otherHotels, varietyOrder } from '@/lib/hotels';
import { directionsHref, mailHref, waText, whatsappHref } from '@/lib/contact';
import { amenityIcon } from '@/lib/amenity-icons';
import { abs, hotelJsonLd, hotelOgImage, pageMeta } from '@/lib/seo';
import type { AmenityGroup, Hotel } from '@/data/hotels';
import type { LightboxImage } from '@/components/Lightbox';

export function generateStaticParams() {
  return hotels.map((h) => ({ slug: h.slug }));
}

export function generateMetadata({ params }: { params: { slug: string } }) {
  const h = getHotel(params.slug);
  if (!h) return {};
  const where = h.area && h.area !== h.city ? `${h.area}, ${h.city}` : h.city;
  const kind = h.stars ? `${h.stars}-star hotel` : 'Hotel';
  const title = h.status === 'coming-soon' ? `${h.name}: upcoming ${kind} in ${where}` : `${h.name}: ${kind} in ${where}`;
  const extras = [h.rooms.length && `${h.rooms.length} room categories`, ...h.highlights.slice(0, 2)].filter(Boolean).join(', ');
  const description = `${h.tagline}.${extras ? ` ${extras}.` : ''} ${h.status === 'coming-soon' ? 'Pre-book' : 'Book direct'} with Abhinandanam Hospitality.`;
  return pageMeta({ title, description, path: `/hotels/${h.slug}/`, image: hotelOgImage(h) });
}

const groupLabels: Record<AmenityGroup, string> = { room: 'In your room', property: 'At the hotel', business: 'Business & events', dining: 'Dining' };

function SectionTitle({ id, eyebrow, title, intro, tone }: { id: string; eyebrow: string; title: React.ReactNode; intro?: string; tone?: 'dark' }) {
  return (
    <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
      <div className="reveal lg:col-span-7">
        <p className="eyebrow-rule">{eyebrow}</p>
        <h2 id={`${id}-title`} className={`h-section mt-6 ${tone === 'dark' ? '!text-ink' : ''}`}>
          {title}
        </h2>
      </div>
      {intro && <p className="reveal lede lg:col-span-4 lg:col-start-9">{intro}</p>}
    </div>
  );
}

export default function HotelPage({ params }: { params: { slug: string } }) {
  const hotel = getHotel(params.slug);
  if (!hotel) notFound();
  const h: Hotel = hotel;
  const soon = h.status === 'coming-soon';
  const placeholder = isPlaceholder(h);
  const where = h.area && h.area !== h.city ? `${h.area}, ${h.city}` : h.city;
  const directions = directionsHref(h);
  const heroSrc = h.gallery.length ? h.hero ?? h.cover : undefined;

  const photos: LightboxImage[] = varietyOrder(galleryFor(h)).map((g) => ({
    src: g.src,
    alt: g.alt,
    category: g.category,
    categoryLabel: categoryLabels[g.category],
    isRender: g.isRender,
  }));
  const amenityGroups = (Object.keys(groupLabels) as AmenityGroup[]).filter((k) => h.amenities[k].length);
  const hasPoolPreview = soon && h.amenities.property.some((a) => /pool/i.test(a));

  const sections = [
    { id: 'overview', label: 'Overview', show: true },
    { id: 'gallery', label: 'Gallery', show: photos.length > 0 },
    { id: 'rooms', label: 'Rooms', show: h.rooms.length > 0 },
    { id: 'amenities', label: 'Amenities', show: amenityGroups.length > 0 },
    { id: 'dining', label: soon ? 'Pool & dining' : 'Dining', show: !!h.dining?.length || hasPoolPreview },
    { id: 'banquets', label: 'Banquets', show: !!h.banquet },
    { id: 'reviews', label: 'Reviews', show: !soon && !placeholder },
    { id: 'location', label: 'Location', show: true },
    { id: 'policies', label: 'Policies', show: !soon },
  ].filter((s) => s.show);

  const facts = [
    h.stars && { label: 'Category', value: `${h.stars}-star hotel` },
    h.rooms.length > 0 && { label: 'Room types', value: `${h.rooms.length} categories` },
    !soon && h.checkIn && { label: 'Check-in / out', value: `${h.checkIn} / ${h.checkOut}` },
    h.banquet && { label: 'Banquets', value: h.banquet.capacityLabel },
    h.connectivity && { label: 'Airport', value: `About ${h.connectivity.airport} min` },
  ].filter(Boolean) as { label: string; value: string }[];

  return (
    <>
      <JsonLd data={hotelJsonLd(h)} />
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: abs('/') },
            { '@type': 'ListItem', position: 2, name: 'Hotels', item: abs('/hotels/') },
            { '@type': 'ListItem', position: 3, name: h.name, item: abs(`/hotels/${h.slug}/`) },
          ],
        }}
      />

      {/* Property hero: full-bleed photo of this hotel (charcoal while a hotel has no photos yet) */}
      <section aria-labelledby="hotel-title" className="theme-dark relative isolate flex h-[calc(100svh-var(--header-h))] min-h-[600px] max-h-[940px] flex-col justify-end overflow-hidden bg-deep text-white">
        {heroSrc && (
          <>
            <div className="absolute inset-0 -z-10 animate-[hero-zoom_2400ms_cubic-bezier(0.2,0.7,0.2,1)_both]">
              <Img src={heroSrc} alt={`${h.name}${soon ? " (artist's impression)" : ''}`} sizes="100vw" priority className="h-full w-full object-cover" />
            </div>
            <div className="absolute inset-0 -z-10 bg-[linear-gradient(100deg,rgb(8_16_32/0.8)_0%,rgb(8_16_32/0.4)_50%,rgb(8_16_32/0.1)_85%)]" aria-hidden="true" />
            <div className="absolute inset-x-0 bottom-0 -z-10 h-3/4 bg-gradient-to-t from-[rgb(8_16_32/0.9)] to-transparent" aria-hidden="true" />
          </>
        )}
        <div className="container-wide hero-in pb-28 pt-16 sm:pb-32">
          <nav aria-label="Breadcrumb" className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-white/70">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <Link href="/" className="hover:text-white">
                  Home
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <Link href="/hotels/" className="hover:text-white">
                  Hotels
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li aria-current="page" className="text-gold">
                {h.name}
              </li>
            </ol>
          </nav>
          <p className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11.5px] font-semibold uppercase tracking-[0.14em] text-gold">
            {h.stars && <Stars count={h.stars} className="text-gold" />}
            <span>{[h.stars && `${h.stars}-star`, where].filter(Boolean).join(' · ')}</span>
            {soon && <span className="badge !bg-gold !text-charcoal">Coming soon</span>}
          </p>
          <h1 id="hotel-title" className="mt-5 max-w-5xl font-serif text-[clamp(3rem,8vw,7rem)] font-medium leading-[0.95] tracking-[-0.02em]">
            {h.name}
          </h1>
          <p className="mt-5 max-w-2xl text-[clamp(1.1rem,1.6vw,1.35rem)] font-normal leading-snug text-white/85">{h.tagline}</p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <a href="#book" {...(soon ? {} : { 'data-book': h.slug })} className="btn-primary">
              {soon ? 'Pre-book now' : 'Book now'}
            </a>
            {photos.length > 0 && (
              <a href="#gallery" className="btn-ghost-light">
                <Images aria-hidden="true" /> Explore gallery
              </a>
            )}
          </div>
          {soon && heroSrc && <p className="mt-6 text-xs text-white/60">Images of {h.name} are artist&rsquo;s impressions of the finished hotel.</p>}
        </div>
      </section>

      {/* Booking panel docked on the hero edge */}
      <div className="relative z-20 -mt-14 px-4 sm:-mt-16 sm:px-6 lg:px-10">
        <AvailabilityBar
          id="book"
          hotels={[{ slug: h.slug, name: h.name, soon, phone: h.phones[0], whatsapp: h.whatsapp }]}
          fixedSlug={h.slug}
          trackLabel={h.slug}
          className="mx-auto max-w-[1000px] scroll-mt-[calc(var(--header-h)+80px)]"
        />
      </div>

      <div className="mt-14">
        <SubNav sections={sections.map(({ id, label }) => ({ id, label }))} />
      </div>

      {/* Overview */}
      <section id="overview" aria-labelledby="overview-title" className="section">
        <div className="container-wide grid gap-14 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="eyebrow-rule reveal">{soon ? 'Opening soon' : 'Welcome'}</p>
            <h2 id="overview-title" className="h-section reveal mt-6">
              {h.tagline}
            </h2>
            <p className="reveal mt-7 text-[18px] leading-[1.8] text-ink/85">{h.description}</p>
            {placeholder && (
              <div className="reveal mt-8 border-l-2 border-gold bg-sand p-6 text-[15px]">
                <p className="font-semibold">Full details for this hotel are being added.</p>
                <p className="mt-1 text-muted">Our reservations team can tell you about rooms, amenities, availability and rates right now.</p>
              </div>
            )}
            {h.highlights.length > 0 && (
              <ul className="mt-12 grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3">
                {h.highlights.slice(0, 6).map((x, i) => {
                  const Icon = amenityIcon(x);
                  return (
                    <li key={x} className="reveal border-t border-ink/10 pt-5" style={{ '--d': `${i * 70}ms` } as React.CSSProperties}>
                      <Icon className="h-6 w-6 text-brass" strokeWidth={1.4} aria-hidden="true" />
                      <p className="mt-3 font-serif text-[1.35rem] font-medium leading-tight">{x}</p>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* At a glance + direct contact */}
          <aside className="reveal lg:col-span-4 lg:col-start-9" aria-label={`${h.name} at a glance`}>
            <div className="bg-sand p-8 lg:sticky lg:top-[calc(var(--header-h)+80px)]">
              <p className="eyebrow">At a glance</p>
              {facts.length > 0 && (
                <dl className="mt-6 divide-y divide-ink/10 border-y border-ink/10">
                  {facts.map((f) => (
                    <div key={f.label} className="flex items-baseline justify-between gap-4 py-3.5">
                      <dt className="text-[13px] text-muted">{f.label}</dt>
                      <dd className="text-right font-serif text-lg font-semibold">{f.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <div className="mt-7 grid gap-2.5">
                <a href="#book" {...(soon ? {} : { 'data-book': h.slug })} className="btn-primary w-full">
                  {soon ? 'Pre-book' : 'Check availability'}
                </a>
                <div className="grid grid-cols-2 gap-2.5">
                  <a href={`tel:${h.phones[0]}`} data-track={`glance:${h.slug}`} className="btn-outline !gap-1.5 !px-2 !text-[14px]">
                    <Phone aria-hidden="true" /> Call
                  </a>
                  <a href={whatsappHref(waText.hotel(h), h.whatsapp)} data-track={`glance:${h.slug}`} target="_blank" rel="noopener noreferrer" className="btn-outline !gap-1.5 !px-2 !text-[14px]">
                    <MessageCircle aria-hidden="true" /> WhatsApp
                  </a>
                </div>
                <a href={mailHref(h.email, `Enquiry: ${h.name}`)} data-track={`glance:${h.slug}`} className="mt-2 inline-flex items-center justify-center gap-2 text-sm text-muted hover:text-ink">
                  <Mail className="h-4 w-4" aria-hidden="true" /> {h.email}
                </a>
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* Gallery */}
      {photos.length > 0 && (
        <section id="gallery" aria-labelledby="gallery-title" className="section bg-sand">
          <div className="container-wide">
            <SectionTitle id="gallery" eyebrow={`${photos.length} photos`} title={<>Take a look <em className="text-earth">inside.</em></>} intro={soon ? 'Artist’s impressions of the finished hotel.' : 'Rooms, public spaces, dining and events, photographed at the hotel.'} />
            <div className="mt-12">
              <HotelGallery images={photos} title={`${h.name} photos`} />
            </div>
          </div>
        </section>
      )}

      {/* Rooms */}
      {h.rooms.length > 0 && (
        <section id="rooms" aria-labelledby="rooms-title" className="section">
          <div className="container-wide">
            <SectionTitle
              id="rooms"
              eyebrow={`${h.rooms.length} room categories`}
              title={<>Rooms <em className="text-earth">&amp;</em> suites</>}
              intro={soon ? 'Room categories planned for Pradesha. Pre-book on WhatsApp to be first in line.' : 'Every room comes with Wi‑Fi, air conditioning, a TV and tea and coffee. Ask us on WhatsApp for rates on your dates.'}
            />
            <div className="mt-14 grid gap-x-10 gap-y-20 md:grid-cols-2 lg:gap-x-14">
              {h.rooms.map((r, i) => (
                <RoomCard
                  key={r.name}
                  {...r}
                  index={i}
                  isRender={soon}
                  comingSoon={soon}
                  phone={h.phones[0]}
                  bookSlug={soon ? undefined : h.slug}
                  whatsappHref={whatsappHref(soon ? `Hi, I'd like to pre-book the ${r.name} at ${h.name}.` : waText.room(r.name, h), h.whatsapp)}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Amenities: icon grid by category */}
      {amenityGroups.length > 0 && (
        <section id="amenities" aria-labelledby="amenities-title" className="section bg-sand">
          <div className="container-wide">
            <SectionTitle id="amenities" eyebrow="Amenities" title={soon ? 'Signature amenities' : <>Everything, <em className="text-earth">thought of.</em></>} />
            <div className="mt-14 grid gap-x-14 gap-y-14 lg:grid-cols-2">
              {amenityGroups.map((g, gi) => (
                <div key={g} className="reveal" style={{ '--d': `${(gi % 2) * 120}ms` } as React.CSSProperties}>
                  <h3 className="flex items-center gap-4 font-sans text-[11.5px] font-semibold uppercase tracking-[0.14em] text-brass">
                    {groupLabels[g]} <span className="h-px flex-1 bg-ink/10" aria-hidden="true" />
                  </h3>
                  <ul className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-3">
                    {h.amenities[g].map((a) => {
                      const Icon = amenityIcon(a);
                      return (
                        <li key={a} className="flex flex-col gap-2.5 text-[14.5px] leading-snug">
                          <Icon className="h-5 w-5 text-earth" strokeWidth={1.5} aria-hidden="true" />
                          {a}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Dining (+ rooftop pool), alternating editorial rows */}
      {h.dining?.length ? (
        <section id="dining" aria-labelledby="dining-title" className="section overflow-hidden">
          <div className="container-wide">
            <SectionTitle
              id="dining"
              eyebrow={h.dining.some((d) => /pool/i.test(d.title)) ? 'Dining · Rooftop & pool' : 'Dining'}
              title={<>Dining, <em className="text-earth">with a view.</em></>}
              intro={h.amenities.dining.length ? h.amenities.dining.join(' · ') : undefined}
            />
            <div className="mt-16 space-y-24 lg:space-y-32">
              {h.dining.map((d, i) => (
                <article key={d.title} className="grid items-center gap-10 lg:grid-cols-12">
                  <div className={`relative lg:col-span-7 ${i % 2 ? 'lg:order-2 lg:col-start-6' : ''}`}>
                    <Photo src={d.images[0]} alt={`${d.title} at ${h.name}`} sizes="(min-width: 768px) 55vw, 100vw" parallax={0.06} className="aspect-[4/3] lg:aspect-[16/11]" />
                    {d.images.length > 2 && (
                      <div className="mt-3 grid grid-cols-2 gap-3">
                        {d.images.slice(1, 3).map((src, k) => (
                          <Photo key={src} src={src} alt={`${d.title} at ${h.name}`} sizes="(min-width: 768px) 27vw, 50vw" delay={k * 80} className="aspect-[4/3]" />
                        ))}
                      </div>
                    )}
                  </div>
                  <div className={`reveal lg:col-span-4 ${i % 2 ? 'lg:order-1' : 'lg:col-start-9'}`}>
                    <p className="font-serif text-lg text-gold">0{i + 1}</p>
                    <h3 className="h-card mt-2">{d.title}</h3>
                    <p className="mt-5 text-[16px] leading-relaxed text-muted">{d.description}</p>
                    {/* TODO (client): menu link and restaurant hours */}
                    <a href={whatsappHref(`Hi, I'd like to know more about ${d.title.toLowerCase()} at ${h.name}.`, h.whatsapp)} target="_blank" rel="noopener noreferrer" data-track={`dining:${h.slug}`} className="link-arrow mt-8">
                      Ask about {/pool/i.test(d.title) ? 'pool access' : 'a table'} <ArrowRight aria-hidden="true" />
                    </a>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      ) : hasPoolPreview ? (
        <section id="dining" aria-labelledby="dining-title" className="section">
          <div className="container-wide">
            <SectionTitle id="dining" eyebrow="Coming with Pradesha" title={<>Infinity pool <em className="text-earth">&amp;</em> cafeteria</>} />
            <div className="reveal mt-12 grid items-center gap-10 lg:grid-cols-12">
              {/* TODO: infinity pool render from the client */}
              <div className="grid aspect-[16/10] place-items-center border border-dashed border-ink/20 bg-sand p-8 text-center text-sm text-muted lg:col-span-7">
                Infinity pool render coming soon (placeholder)
              </div>
              <p className="lede lg:col-span-4 lg:col-start-9">
                Pradesha brings an infinity pool, a cafeteria, a gym and premium rooms with jacuzzi to Indore. Pre-book on WhatsApp to be the first to know when bookings open.
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {/* Banquets: charcoal band */}
      {h.banquet && (
        <section id="banquets" aria-labelledby="banquets-title" className="theme-dark section bg-deep text-ink">
          <div className="container-wide grid gap-14 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="reveal">
                <p className="eyebrow-rule">Banquets & events</p>
                <h2 id="banquets-title" className="h-section mt-6">
                  {soon ? (
                    <>
                      Where grand celebrations <em className="text-brass">come to life.</em>
                    </>
                  ) : (
                    <>
                      Celebrate and meet <em className="text-brass">in style.</em>
                    </>
                  )}
                </h2>
                <p className="lede mt-6">{h.banquet.description}</p>
              </div>
              <dl className="reveal mt-10 grid grid-cols-2 border-y border-white/10">
                <div className="py-6 pr-4">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{h.banquet.capacity && !soon ? 'Capacity, up to' : 'Capacity'}</dt>
                  <dd className="mt-2 font-serif text-[2.4rem] font-medium leading-none text-brass">{h.banquet.capacity ? `${h.banquet.capacity}${soon ? '+' : ''}` : 'On request'}</dd>
                  {h.banquet.capacity ? <dd className="mt-1 text-sm text-muted">guests</dd> : null}
                </div>
                <div className="border-l border-white/10 py-6 pl-6">
                  <dt className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Venues</dt>
                  <dd className="mt-2 font-serif text-[2.4rem] font-medium leading-none text-brass">{h.banquet.halls}</dd>
                  <dd className="mt-1 text-sm text-muted">banquet hall{h.banquet.halls > 1 ? 's' : ''}</dd>
                </div>
              </dl>
              <ul className="reveal mt-8 flex flex-wrap gap-2">
                {h.banquet.useCases.map((u) => (
                  <li key={u} className="rounded-full border border-white/20 px-3.5 py-1.5 text-[13px] text-ink/85">
                    {u}
                  </li>
                ))}
              </ul>
              <div className="reveal mt-10 flex flex-wrap gap-3">
                <a href={whatsappHref(waText.banquet(h), h.whatsapp)} data-track={`banquet:${h.slug}`} target="_blank" rel="noopener noreferrer" className="btn-primary">
                  <MessageCircle aria-hidden="true" /> Enquire about an event
                </a>
                <a href={`tel:${h.phones[0]}`} data-track={`banquet:${h.slug}`} className="btn-ghost-light">
                  <Phone aria-hidden="true" /> Call sales
                </a>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 lg:col-span-7 lg:gap-4">
              {h.banquet.images.slice(0, 3).map((src, i) => (
                <Photo
                  key={src}
                  src={src}
                  alt={`Banquet hall at ${h.name}${soon ? " (artist's impression)" : ''}`}
                  label={soon && i === 0 ? 'Artist’s impression' : undefined}
                  sizes={i === 0 ? '(min-width: 768px) 55vw, 100vw' : '(min-width: 768px) 27vw, 50vw'}
                  delay={i * 90}
                  className={i === 0 ? 'col-span-2 aspect-[16/10]' : 'aspect-[4/3]'}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Reviews (real ones only; otherwise a link to the hotel on Google) */}
      {!soon && !placeholder && (
        <div className="section">
          <div className="container-wide">
            <GuestStories hotels={[h]} title={`What guests say about ${h.name}`} compact />
          </div>
        </div>
      )}

      {/* Location */}
      <section id="location" aria-labelledby="location-title" className={`section ${!soon && !placeholder ? 'bg-sand' : ''}`}>
        <div className="container-wide">
          <SectionTitle id="location" eyebrow="Location" title={soon ? 'Location to be announced' : <>Find us in <em className="text-earth">{where}.</em></>} />
          <div className="mt-12 grid gap-10 lg:grid-cols-12">
            <div className="reveal lg:col-span-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brass">Address</p>
              <address className="mt-3 font-serif text-2xl font-medium not-italic leading-snug">{h.address}</address>
              <div className="mt-6 flex flex-wrap gap-3">
                {directions && (
                  <a href={directions} data-track={`directions:${h.slug}`} target="_blank" rel="noopener noreferrer" className="btn-dark">
                    <Navigation aria-hidden="true" /> Get directions
                  </a>
                )}
                {!placeholder && !soon && <CopyButton text={`${h.name}, ${h.address}`} />}
              </div>
              {h.connectivity && (
                <ul className="mt-10 border-t border-ink/10">
                  {[
                    { icon: Plane, label: 'Airport', v: h.connectivity.airport },
                    { icon: TrainFront, label: 'Railway station', v: h.connectivity.railway },
                    { icon: TramFront, label: 'Metro', v: h.connectivity.metro },
                  ].map(({ icon: Icon, label, v }) => (
                    <li key={label} className="flex items-center justify-between gap-4 border-b border-ink/10 py-4">
                      <span className="flex items-center gap-3 text-[15px]">
                        <Icon className="h-4 w-4 text-brass" aria-hidden="true" /> {label}
                      </span>
                      <span className="font-serif text-2xl font-medium">
                        {v} <span className="font-sans text-xs uppercase tracking-[0.14em] text-muted">min</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {h.connectivity && <p className="mt-3 text-xs text-muted">Approximate travel time by road.</p>}
            </div>
            <div className="relative min-h-[360px] lg:col-span-8 lg:min-h-[520px]">
              {h.mapEmbedUrl ? (
                <>
                  <MapEmbed src={h.mapEmbedUrl} title={h.geo || !soon ? `Map showing ${h.name}` : `Map of ${h.city}, where ${h.name} is coming up`} className="absolute inset-0 [&_iframe]:h-full" />
                  {soon && !h.geo && (
                    <p className="pointer-events-none absolute inset-x-4 bottom-4 flex items-center gap-2 bg-charcoal/90 px-4 py-3 text-sm text-ivory">
                      <MapPin className="h-4 w-4 shrink-0 text-gold" aria-hidden="true" /> Coming up in {h.city}. Exact location to be announced.
                    </p>
                  )}
                </>
              ) : (
                <div className="absolute inset-0 grid place-items-center border border-dashed border-ink/20 p-6 text-center text-muted">
                  <p>
                    <MapPin className="mx-auto mb-2 h-6 w-6 text-brass" aria-hidden="true" />
                    Exact address and map coming soon.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Policies */}
      {!soon && (
        <section id="policies" aria-labelledby="policies-title" className="section">
          <div className="container-wide">
            <SectionTitle id="policies" eyebrow="Good to know" title="Hotel policies" intro="Booking direct: our front desk confirms your room, rate and any policy questions on WhatsApp or by phone before you arrive." />
            <dl className="reveal mt-12 grid border-t border-ink/10 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { icon: Clock, label: 'Check-in', value: h.checkIn },
                { icon: Clock, label: 'Check-out', value: h.checkOut },
                { icon: IdCard, label: 'ID proof', value: h.policies?.idProof },
                { icon: PawPrint, label: 'Pets', value: h.policies?.pets },
                { icon: BedSingle, label: 'Extra bed', value: h.policies?.extraBed },
                { icon: Baby, label: 'Infants', value: h.policies?.children },
                // TODO (client): cancellation policy for direct bookings
                { icon: FileText, label: 'Cancellation', value: h.policies?.cancellation },
                { icon: Users, label: 'Groups & events', value: 'Call or email our sales team' },
              ].map(({ icon: Icon, label, value }) => (
                <div key={label} className="border-b border-ink/10 py-6 sm:pr-6">
                  <dt className="flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-brass">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> {label}
                  </dt>
                  <dd className={`mt-2.5 text-[15px] leading-relaxed ${value ? '' : 'text-muted'}`}>{value ?? 'Confirmed by the front desk when you book'}</dd>
                </div>
              ))}
            </dl>
            {h.rules?.length ? (
              <div className="reveal mt-12 grid gap-8 lg:grid-cols-12">
                <h3 className="font-sans text-[11.5px] font-semibold uppercase tracking-[0.14em] text-brass lg:col-span-3">House rules</h3>
                <ul className="grid gap-x-10 gap-y-3 sm:grid-cols-2 lg:col-span-9">
                  {h.rules.map((r) => (
                    <li key={r} className="flex items-start gap-3 text-[15px]">
                      <Check className="mt-1 h-4 w-4 shrink-0 text-brass" aria-hidden="true" />
                      {r}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </section>
      )}

      {/* Other hotels */}
      <section className="section border-t border-ink/10 bg-sand" aria-labelledby="other-hotels">
        <div className="container-wide">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="reveal">
              <p className="eyebrow-rule">Also from Abhinandanam</p>
              <h2 id="other-hotels" className="h-section mt-6">
                Continue <em className="text-earth">exploring.</em>
              </h2>
            </div>
            <Link href="/hotels/" className="link-arrow reveal">
              All hotels <ArrowRight aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-14 grid gap-12 sm:grid-cols-2 lg:grid-cols-3 lg:gap-8">
            {otherHotels(h.slug).map((o) => (
              <HotelCard key={o.slug} hotel={o} />
            ))}
          </div>
        </div>
      </section>

      <CallBand
        title={soon ? 'Be the first to stay.' : `Your stay at ${h.name} begins here.`}
        eyebrow={soon ? 'Pre-book / get notified' : 'Book direct with the hotel'}
        phones={h.phones}
        bookSlug={soon ? null : h.slug}
        whatsappText={waText.hotel(h)}
        photo={h.gallery.length ? { src: h.gallery.find((g) => g.category === 'lobby')?.src ?? h.cover, alt: `${h.name}${soon ? " (artist's impression)" : ''}` } : undefined}
      />

      <StickyBookBar
        slug={h.slug}
        name={h.name}
        place={[h.stars && `${h.stars}-star`, where].filter(Boolean).join(' · ')}
        phone={h.phones[0]}
        whatsappHref={whatsappHref(waText.hotel(h), h.whatsapp)}
        soon={soon}
        checkIn={h.checkIn}
        checkOut={h.checkOut}
      />
    </>
  );
}
