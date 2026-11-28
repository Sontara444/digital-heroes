-- =============================================================================
-- 0003 · Gallery photography
-- Replaces the original SVG placeholders with licensed photographs
-- (see README → Gallery image credits). Safe to run on an already-seeded DB.
-- =============================================================================

update public.gallery_items g
set title = 'Colour-Coded Dot Label Sheets',
    specs_summary = 'Kiss-cut vinyl dots · 6 colourways · Sheet-fed runs',
    image_url = '/gallery/labels-stickers.webp'
from public.divisions d
where g.division_id = d.id
  and d.slug = 'labels-stickers'
  and g.image_url = '/gallery/labels-stickers.svg';

update public.gallery_items g
set title = 'Quarter-Marathon Race Bibs',
    specs_summary = 'Tyvek · Sponsor logo band · CSV variable numbering',
    image_url = '/gallery/race-event-numbers.webp'
from public.divisions d
where g.division_id = d.id
  and d.slug = 'race-event-numbers'
  and g.image_url = '/gallery/race-event-numbers.svg';

update public.gallery_items g
set title = 'XC Race Handlebar Number Boards',
    specs_summary = 'Polypropylene · Zip-tie mount · Sequential rider numbers',
    image_url = '/gallery/mtb-boards.webp'
from public.divisions d
where g.division_id = d.id
  and d.slug = 'mtb-boards'
  and g.image_url = '/gallery/mtb-boards.svg';

update public.gallery_items g
set title = 'Business & Address Rubber Stamps',
    specs_summary = 'Laser-engraved rubber dies · Wooden handle mounts',
    image_url = '/gallery/stamps.webp'
from public.divisions d
where g.division_id = d.id
  and d.slug = 'stamps'
  and g.image_url = '/gallery/stamps.svg';

update public.gallery_items g
set title = 'Club Championship Cup Range',
    specs_summary = 'Metal cups on stone bases · Engraved name plates',
    image_url = '/gallery/trophies.webp'
from public.divisions d
where g.division_id = d.id
  and d.slug = 'trophies'
  and g.image_url = '/gallery/trophies.svg';

update public.gallery_items g
set title = 'Laser-Cut Snowflake Ornaments',
    specs_summary = 'Plywood · Vector cut + raster etch',
    image_url = '/gallery/laser-cut-work.webp'
from public.divisions d
where g.division_id = d.id
  and d.slug = 'laser-cut-work'
  and g.image_url = '/gallery/laser-cut-work.svg';
