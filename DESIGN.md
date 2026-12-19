---
name: Abhinandanam Hospitality
description: Light, airy and navy. Big real photographs on white, with deep navy doing the work.
colors:
  white: "#FFFFFF"
  cloud: "#F3F5F8"
  navy-deep: "#0C182E"
  navy-raised: "#162642"
  navy-button: "#122448"
  navy-accent: "#1F3F82"
  navy-accent-hover: "#122959"
  ink: "#0E1626"
  slate-muted: "#546073"
  slate-whatsapp: "#1E293B"
  band-ink: "#F4F6FA"
  band-accent: "#A0BAE8"
typography:
  display:
    fontFamily: "Hanken Grotesk, system-ui, sans-serif"
    fontSize: "clamp(38px, 9.6vw, 84px)"
    fontWeight: 600
    lineHeight: 0.98
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Hanken Grotesk, system-ui, sans-serif"
    fontSize: "2.6rem"
    fontWeight: 600
    lineHeight: 1.08
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    letterSpacing: "0.14em"
  button:
    fontFamily: "Inter, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
rounded:
  lg: "8px"
  xl: "12px"
  2xl: "16px"
  full: "9999px"
spacing:
  section: "56px"
  section-lg: "80px"
  content-max: "1360px"
components:
  button-primary:
    backgroundColor: "{colors.navy-button}"
    textColor: "{colors.white}"
    rounded: "{rounded.full}"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.navy-accent}"
  button-whatsapp:
    backgroundColor: "{colors.slate-whatsapp}"
    textColor: "{colors.white}"
    rounded: "{rounded.full}"
  button-outline:
    textColor: "{colors.navy-accent}"
    rounded: "{rounded.full}"
  header:
    backgroundColor: "{colors.navy-deep}"
    textColor: "{colors.band-ink}"
    height: "72px"
---

# Design System: Abhinandanam Hospitality

## Overview

**Since 2026-12-17: "Light, airy & navy".** The owner found the charcoal-and-champagne look "old, rusty" and chose a light background, modern sans-serif headings and a deep navy accent. White pages and cool light-grey bands let the real photographs carry the colour. Deep navy is the brand's working colour: primary buttons, links, icons, and the few dark surfaces (header over photos, hotel-page hero, banquets band, sticky bars, footer).

Earlier looks, all rejected by the owner: forest green and white (to 2026-10-30), ivory "emerald & gold", charcoal with champagne gold (2026-10-30 to 2026-12-17), arched "temple window" photo frames, and photo walls mixing several hotels.

**Key characteristics:**
- White page, `#F3F5F8` grey bands for rhythm (split bands, cards, raised panels).
- Navy `#0C182E` dark surfaces; inside them (`.theme-dark`, `bg-deep`) text is `#F4F6FA` and accents soft blue `#A0BAE8`, and the primary button turns white with navy text.
- Hanken Grotesk 500/600 for every heading (tight tracking), Inter for everything else. No italics in headings.
- Pill-shaped buttons; 12–16px rounded cards and photos; soft, offset shadows.
- Content width 1360px; text-only page intros pair with a two-photo collage (`IntroCollage`) of one hotel.
- Motion: sections rise, fade and un-blur on scroll (exponential ease); photos open with a curtain; cards lift on hover; all off with reduced motion.

## Colors

Token names in code are historical: `cream` = page background, `sand` = light grey band, `deep` = navy surface, `ink` = text, `gold` = primary-button navy (and hairlines at low alpha), `brass` = navy accent text, `muted` = secondary text, `teal-dark` = WhatsApp slate. Values live in `app/globals.css` (`:root` and the `.theme-dark` band set).

### Named Rules
**Navy Means Go.** A solid navy fill (white inside dark bands) is the primary action.
**Photos Carry Colour.** No decorative colour fields beyond white, light grey and navy.
**One Hotel Per Photo Group.** A collage or gallery row shows one hotel only.

## Typography

**Headings:** Hanken Grotesk 500/600 (`--font-serif` variable, name kept so every `font-serif` heading switches with it), letter-spacing −0.025em, balanced wrapping. **Body:** Inter.
Eyebrow labels: 12px, 600, uppercase, 0.14em tracking, navy accent.

## Layout

> **Not yet rewritten for the 2026-12-17 restyle.** The sections below still describe component shapes from the green theme. Read colour words through the new palette: forest/green surfaces are now white or light grey (navy where `.theme-dark`), pale jade is the navy accent, white primary buttons are navy pills, serif means Hanken Grotesk, content width is 1360px and sections are 56/80px.

Content sits in a centred 1200px column with 16 / 24 / 32px side gutters (phone / tablet / desktop). Sections breathe at 64px vertical padding on phones and 96px on desktop, and alternate forest, raised and deep green bands so the page has a rhythm of rooms at night. An 8px grid sets the smaller spacing.

The home hero fills the screen under a transparent header; the availability pill overlaps its bottom edge by 40–48px. Hotel showcases use a 12-column split (7 photo / 5 text), alternating sides, with a small inset photo overlapping the inner corner on desktop. Hotel pages open with a 1-large + 4-small photo grid and a sticky sub-navigation under the header. On phones, rows of tiles become horizontal swipe rows with scroll snap, and a fixed Call | WhatsApp | Directions bar sits at the bottom (the page reserves 56px for it).

## Elevation & Depth

Mostly flat and tonal: depth comes from the three green levels, from photos, and from thin white hairlines. Two soft, green-tinted shadows exist for things that float.

### Shadow Vocabulary
- **Card** (`box-shadow: 0 1px 2px rgb(16 35 31 / 0.06), 0 8px 24px -12px rgb(16 35 31 / 0.18)`): photo frames in hotel cards and showcases, carousel arrows.
- **Lift** (`box-shadow: 0 2px 4px rgb(16 35 31 / 0.08), 0 16px 40px -16px rgb(16 35 31 / 0.28)`): things that sit above the page: the availability pill, the booking card, the Hotels dropdown, the showcase inset photo.

### Named Rules
**The Float Only Rule.** Only an element that overlaps or follows the page (pill, sticky card, menu) gets Lift. Ordinary content cards stay flat with a gold hairline.

## Shapes

Corners are gently tight: 6px on buttons, 8px on photo cards and menus, 12px on room cards, the availability pill and the photo header. Pills and badges are fully round. Borders are 1px white at 15–35% opacity; dividers between list rows are white at 15%. The one ornament is the white divider: two hairlines, two dots and an outlined diamond (160×12px). The only arch left is the single photo on the About page.

## Components

### Buttons
Solid, compact and unmistakable.
- **Shape:** gently rounded (6px), at least 48px tall (44px in the header), 15px semibold with slight tracking, icon on the left.
- **Primary (white):** white with forest-green text, pale jade on hover. Works on every green and over photos. Used for "Call to Book", "Explore the hotel".
- **WhatsApp (teal):** teal with white text, darker teal on hover. Always has the chat icon.
- **Outline (jade):** 1px pale jade border and text, fills jade with green text on hover. Secondary actions such as Email.
- **Ghost light:** white outline and text over photos, fills white on hover ("Explore Hotels" in the hero).
- **Focus:** a 3px pale jade outline, offset 3px, on everything focusable.

### Chips
- **Style:** fully round, raised green with a 1px white hairline (20%), 13px white text, small jade icon. Used for room amenities. Badges ("Coming soon") are solid teal pills with white uppercase text; "Artist's impression" is a black 60% pill over the image.

### Cards / Containers
- **Hotel card:** photo first (4:3, 8px corners, Card shadow, slow 3% zoom on hover), then a jade star/area line, serif name, two-line tagline and a jade "View hotel →".
- **Room card:** 12px corners, white hairline, raised green; photo carousel on the left with round green arrow buttons and a "2 / 5" counter, facts in a two-column list with jade icons, amenity chips, then white Call and teal WhatsApp buttons stacked.
- **Booking card:** sticky on hotel pages, raised green, 12px corners, Lift shadow, eyebrow + serif hotel name, three buttons, the phone numbers large in serif, check-in/out below a white hairline.
- **Feature tiles on deep green:** cards with a hairline border and jade line icons.

### Inputs / Fields
- **Availability pill:** one raised-green rounded bar (12px, Lift shadow, white hairline) holding Hotel / Check-in / Check-out / Guests / Rooms as borderless fields with tiny uppercase grey labels; a field tints lighter on hover and shows a 2px jade ring on focus. The submit is the teal WhatsApp button. On phones it becomes a two-column grid with a full-width button.

### Navigation
- **Header:** forest at 90–95% with a blur and **no border** (a border made it 1px taller than the hero's pull-up and showed a light sliver), 72px tall: white horizontal logo left, Hotels dropdown and four links in 15px medium white (jade on hover and on the current page), white "Call to Book" on the right. Transparent over the home hero until the page scrolls.
- **Hotels dropdown:** a forest panel with Lift shadow; featured hotels in serif, the rest in a two-column list, "View all 9 hotels →" link.
- **Mobile:** a round white-outlined menu button opens a full-height forest panel with serif hotel names and full-width Call and WhatsApp buttons. The fixed bottom bar has Call (solid white, green text), WhatsApp (jade text) and Directions.
- **Hotel sub-nav:** sticky under the header, forest with blur, scroll-spy highlights the current section.

### Photo Train (signature)
Each hotel's photos run as a slow endless horizontal strip (~40px/s), alternating direction per row, with faded edges, a Pause button per row, and pause on hover or focus. Tapping a photo opens that hotel's lightbox. With reduced motion it becomes a still row you swipe.

### Hero Slideshow (signature)
Full-screen photos crossfading every 6.5s with a slow zoom from 108% to 100%, a dark gradient for legibility, the stacked logo, the HOSPITALITY / Beyond Stays lockup, a caption with a "View" link, thin progress bars and a Pause button.

## Do's and Don'ts

### Do:
- **Do** keep every section on forest, raised or deep green, or on a full-bleed photo or video.
- **Do** use white for text, logos and the primary button; pale jade for eyebrows, icons and links.
- **Do** use the all-white logo files (`*-white.webp`, made by `scripts/build_white_logos.py`) anywhere a logo sits on green.
- **Do** put the white divider under every section headline and a jade eyebrow above it.
- **Do** keep headings in Cormorant Garamond 600 with lining numerals, and everything else in Inter.
- **Do** give every moving thing a Pause control and a still version for reduced motion.
- **Do** label any 3D render "Artist's impression" on the image.
- **Do** keep tap targets at least 44px and check new colour pairs against WCAG AA.

### Don't:
- **Don't** bring back light sections (ivory, white or grey backgrounds), the gold accents, the pastel look or the arched hotel cards.
- **Don't** put a border on the header.
- **Don't** mix photos from different hotels in one wall or strip.
- **Don't** use white hairlines above 35% opacity; they turn into stripes on dark green.
- **Don't** add a second serif weight, a third typeface or decorative script.
- **Don't** add heavy shadows, gradients on buttons or glossy effects; depth comes from the green levels, photos and hairlines.
- **Don't** use teal for anything that isn't WhatsApp or a status badge.
