-- ============================================================================
-- Digital Heroes — Part 1 Seed Data (Idempotent)
-- Seed: 0001_part1_seed.sql
--
-- Populates:
--   - All 6 PRD print divisions (PRD §01, §04)
--   - Parameter-driven products across all 6 divisions (no per-size SKU bloat)
--   - Live work gallery items organized by division (PRD §12)
-- ============================================================================

-- 1. Seed the 6 Print Divisions
insert into public.divisions (name, slug, tagline, description, sort_order, is_active)
values
  (
    'Labels & Stickers',
    'labels-stickers',
    'Weatherproof die-cut & roll labels',
    'Custom vinyl decals, product packaging labels, and industrial warning stickers cut to any dimension.',
    1,
    true
  ),
  (
    'Race & Event Numbers',
    'race-event-numbers',
    'Sequential Tyvek bibs & CSV bulk runs',
    'Tear-resistant event bibs and race numbers with automated CSV variable-data numbering and sponsor zones.',
    2,
    true
  ),
  (
    'MTB Boards',
    'mtb-boards',
    'Enduro & downhill handlebar plates',
    'High-impact flexible polypropylene mountain bike race plates with custom rider numbers, names, and die-cut zip-tie slots.',
    3,
    true
  ),
  (
    'Stamps',
    'stamps',
    'Self-inking & heavy-duty workshop stamps',
    'Precision laser-engraved rubber stamps for packaging, compliance marks, and studio branding.',
    4,
    true
  ),
  (
    'Trophies',
    'trophies',
    'Custom acrylic, timber & anodised awards',
    'Precision-cut and UV-printed event trophies and podium plaques engineered to custom proportions.',
    5,
    true
  ),
  (
    'Laser-Cut Work',
    'laser-cut-work',
    'Bespoke acrylic, ply & anodised parts',
    'Custom signage, industrial tags, stencils, and architectural cutwork manufactured from your vector specs.',
    6,
    true
  )
on conflict (slug) do update
set
  name = excluded.name,
  tagline = excluded.tagline,
  description = excluded.description,
  sort_order = excluded.sort_order,
  is_active = excluded.is_active;

-- 2. Seed Parameter-Driven Products (one flexible model per product type)
insert into public.products (division_id, name, slug, summary, parameter_schema, is_active)
values
  (
    (select id from public.divisions where slug = 'labels-stickers'),
    'Custom Vinyl Sticker',
    'custom-vinyl-sticker',
    'Dynamic-size waterproof vinyl stickers and product labels with custom bleed and crisp contour finishing.',
    '{
      "minWidthMm": 20,
      "maxWidthMm": 600,
      "minHeightMm": 20,
      "maxHeightMm": 600,
      "defaultWidthMm": 80,
      "defaultHeightMm": 80,
      "allowedOrientations": ["square", "landscape", "portrait"],
      "minQuantity": 25,
      "supportsCsvVariableData": false,
      "defaultBleedMm": 3,
      "targetDpi": 300
    }'::jsonb,
    true
  ),
  (
    (select id from public.divisions where slug = 'race-event-numbers'),
    'Tyvek Race Bib (Variable Data)',
    'tyvek-race-bib',
    'Waterproof, tear-proof race bibs supporting instant CSV variable-data merge for rider/runner numbers and categories.',
    '{
      "minWidthMm": 140,
      "maxWidthMm": 300,
      "minHeightMm": 100,
      "maxHeightMm": 240,
      "defaultWidthMm": 210,
      "defaultHeightMm": 148,
      "allowedOrientations": ["landscape", "portrait"],
      "minQuantity": 20,
      "supportsCsvVariableData": true,
      "defaultBleedMm": 3,
      "targetDpi": 300
    }'::jsonb,
    true
  ),
  (
    (select id from public.divisions where slug = 'mtb-boards'),
    'Enduro MTB Number Board',
    'enduro-mtb-number-board',
    'Flexible high-impact MTB race plate with CSV rider number/name merge and safe-zone print constraints.',
    '{
      "minWidthMm": 150,
      "maxWidthMm": 240,
      "minHeightMm": 150,
      "maxHeightMm": 260,
      "defaultWidthMm": 185,
      "defaultHeightMm": 205,
      "allowedOrientations": ["portrait", "square"],
      "minQuantity": 10,
      "supportsCsvVariableData": true,
      "defaultBleedMm": 4,
      "targetDpi": 300
    }'::jsonb,
    true
  ),
  (
    (select id from public.divisions where slug = 'stamps'),
    'Self-Inking Studio Stamp',
    'self-inking-studio-stamp',
    'Precision laser-engraved stamp die sized dynamically to your imprint zone for crisp single-colour impressions.',
    '{
      "minWidthMm": 15,
      "maxWidthMm": 110,
      "minHeightMm": 15,
      "maxHeightMm": 75,
      "defaultWidthMm": 58,
      "defaultHeightMm": 22,
      "allowedOrientations": ["landscape", "square", "portrait"],
      "minQuantity": 1,
      "supportsCsvVariableData": false,
      "defaultBleedMm": 0,
      "targetDpi": 600
    }'::jsonb,
    true
  ),
  (
    (select id from public.divisions where slug = 'trophies'),
    'Custom Acrylic & Timber Trophy',
    'custom-acrylic-timber-trophy',
    'Layered UV-printed acrylic and hardwood awards with variable winner/category engraving.',
    '{
      "minWidthMm": 80,
      "maxWidthMm": 260,
      "minHeightMm": 120,
      "maxHeightMm": 360,
      "defaultWidthMm": 140,
      "defaultHeightMm": 210,
      "allowedOrientations": ["portrait", "square"],
      "minQuantity": 1,
      "supportsCsvVariableData": true,
      "defaultBleedMm": 2,
      "targetDpi": 300
    }'::jsonb,
    true
  ),
  (
    (select id from public.divisions where slug = 'laser-cut-work'),
    'Precision Laser-Cut Plate / Sign',
    'precision-laser-cut-plate',
    'Custom-dimensioned acrylic, birch ply, or anodised plates with UV print or crisp laser engraving.',
    '{
      "minWidthMm": 30,
      "maxWidthMm": 900,
      "minHeightMm": 30,
      "maxHeightMm": 600,
      "defaultWidthMm": 200,
      "defaultHeightMm": 100,
      "allowedOrientations": ["landscape", "portrait", "square"],
      "minQuantity": 1,
      "supportsCsvVariableData": false,
      "defaultBleedMm": 2,
      "targetDpi": 300
    }'::jsonb,
    true
  )
on conflict (slug) do update
set
  division_id = excluded.division_id,
  name = excluded.name,
  summary = excluded.summary,
  parameter_schema = excluded.parameter_schema,
  is_active = excluded.is_active;

-- 3. Seed Live Work Gallery Items (Idempotent insert by division + title)
insert into public.gallery_items (division_id, product_id, title, specs_summary, image_url, sort_order, is_published)
select
  d.id,
  p.id,
  v.title,
  v.specs_summary,
  v.image_url,
  v.sort_order,
  true
from (
  values
    (
      'labels-stickers',
      'custom-vinyl-sticker',
      'Roastery Batch Seal 75x75mm',
      'Matte laminate vinyl · 3mm bleed · 500 unit run',
      '/gallery/labels-stickers.svg',
      1
    ),
    (
      'race-event-numbers',
      'tyvek-race-bib',
      'Alpine Trail 50K Bibs (#001–#650)',
      '148x210mm Tyvek · CSV variable numbering · 300 DPI',
      '/gallery/race-event-numbers.svg',
      2
    ),
    (
      'mtb-boards',
      'enduro-mtb-number-board',
      'Ridgecrest Enduro Pro Plates',
      '185x205mm Polypropylene · Auto-fit rider names',
      '/gallery/mtb-boards.svg',
      3
    ),
    (
      'stamps',
      'self-inking-studio-stamp',
      'Warehouse QC Inspection Stamp',
      '58x22mm high-density die · 600 DPI crisp vector',
      '/gallery/stamps.svg',
      4
    ),
    (
      'trophies',
      'custom-acrylic-timber-trophy',
      'National Gravel Series Podium Set',
      '140x210mm Smoked Acrylic + Walnut · UV full-colour',
      '/gallery/trophies.svg',
      5
    ),
    (
      'laser-cut-work',
      'precision-laser-cut-plate',
      'Workshop Machine Spec Plates',
      '200x100mm Anodised Aluminium · Laser etched serials',
      '/gallery/laser-cut-work.svg',
      6
    )
) as v(division_slug, product_slug, title, specs_summary, image_url, sort_order)
join public.divisions d on d.slug = v.division_slug
left join public.products p on p.slug = v.product_slug
where not exists (
  select 1
  from public.gallery_items g
  where g.division_id = d.id
    and g.title = v.title
);
