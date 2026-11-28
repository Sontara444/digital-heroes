-- ============================================================================
-- Digital Heroes — Part 2 Seed Data (Idempotent)
-- Seed: 0002_part2_seed.sql
--
-- Populates materials, extensible template groups, templates with printable
-- zones + placeholder fitting rules, pricing rules, and volume discount tiers
-- (100+ unit floor) across all 6 product divisions.
-- ============================================================================

-- 1. Product Materials
insert into public.product_materials (product_id, name, code, finish, cost_multiplier, thickness_label, is_active)
select p.id, v.name, v.code, v.finish, v.cost_multiplier, v.thickness_label, true
from (
  values
    ('custom-vinyl-sticker', 'Matte Polymeric Vinyl', 'vinyl-matte', 'Matte UV', 1.000, '100 micron'),
    ('custom-vinyl-sticker', 'Gloss Weatherproof Vinyl', 'vinyl-gloss', 'High Gloss', 1.080, '100 micron'),
    ('custom-vinyl-sticker', 'Brushed Metallic Foil', 'vinyl-foil', 'Metallic Satin', 1.280, '120 micron'),

    ('tyvek-race-bib', 'Dupont Tyvek 75gsm', 'tyvek-75', 'Tear-Proof Matte', 1.000, '75 gsm'),
    ('tyvek-race-bib', 'Heavy Tyvek 105gsm + Eyelets', 'tyvek-105', 'Reinforced Matte', 1.220, '105 gsm'),

    ('enduro-mtb-number-board', 'Flexible Polypropylene 0.8mm', 'pp-800', 'Satin Anti-Glare', 1.000, '0.8 mm'),
    ('enduro-mtb-number-board', 'Pro Downhill Polycarbonate 1.0mm', 'pc-1000', 'Heavy Gloss', 1.300, '1.0 mm'),

    ('self-inking-studio-stamp', 'Laser-Engraved Rubber + Ink Pad', 'rubber-std', '600 DPI Crisp', 1.000, '3.2 mm die'),
    ('self-inking-studio-stamp', 'Oil-Resistant Industrial Rubber', 'rubber-ind', 'Solvent Ink Ready', 1.250, '3.5 mm die'),

    ('custom-acrylic-timber-trophy', 'Smoked Acrylic + Walnut Base', 'acrylic-walnut', 'UV Printed', 1.000, '10 mm + 30 mm'),
    ('custom-acrylic-timber-trophy', 'Clear Crystal Acrylic + Oak Base', 'acrylic-oak', 'Beveled Edge', 1.180, '12 mm + 30 mm'),

    ('precision-laser-cut-plate', 'Black Anodised Aluminium 1.5mm', 'alu-anodised', 'Laser Etched', 1.000, '1.5 mm'),
    ('precision-laser-cut-plate', 'Cast Matte Acrylic 5mm', 'acrylic-5mm', 'Precision Cut', 0.880, '5.0 mm'),
    ('precision-laser-cut-plate', 'Baltic Birch Plywood 6mm', 'birch-6mm', 'Natural Grain', 0.780, '6.0 mm')
) as v(product_slug, name, code, finish, cost_multiplier, thickness_label)
join public.products p on p.slug = v.product_slug
on conflict (product_id, code) do update
set
  name = excluded.name,
  finish = excluded.finish,
  cost_multiplier = excluded.cost_multiplier,
  thickness_label = excluded.thickness_label,
  is_active = true;

-- 2. Template Groups (extensible per PRD §14)
insert into public.template_groups (division_id, name, slug, is_active)
select d.id, v.name, v.slug, true
from (
  values
    ('labels-stickers', 'Packaging & Brand Seals', 'packaging-brand-seals'),
    ('race-event-numbers', 'Marathon & Trail Bibs', 'marathon-trail-bibs'),
    ('mtb-boards', 'Enduro & Downhill Plates', 'enduro-dh-plates'),
    ('stamps', 'Workshop & Studio Marks', 'workshop-studio-marks'),
    ('trophies', 'Podium & Series Awards', 'podium-series-awards'),
    ('laser-cut-work', 'Industrial Plates & Signage', 'industrial-plates-signage')
) as v(division_slug, name, slug)
join public.divisions d on d.slug = v.division_slug
on conflict (slug) do update
set name = excluded.name, is_active = true;

-- 3. Product Templates (printable bounds, bleed, DPI, and per-placeholder fitting rules)
insert into public.product_templates (
  product_id, template_group_id, name, slug, orientation,
  trim_width_mm, trim_height_mm, bleed_mm, dpi, print_area_bounds, placeholders, is_active
)
select
  p.id,
  tg.id,
  v.name,
  v.slug,
  v.orientation,
  v.trim_w,
  v.trim_h,
  v.bleed_mm,
  v.dpi,
  v.bounds::jsonb,
  v.placeholders::jsonb,
  true
from (
  values
    (
      'custom-vinyl-sticker', 'packaging-brand-seals',
      'Square Batch Seal (80x80mm)', 'tpl-sticker-square', 'square',
      80, 80, 3, 300,
      '{"xMm": 6, "yMm": 6, "widthMm": 68, "heightMm": 68}',
      '[
        {"id":"ph-brand","key":"brand_title","label":"Brand / Product Title","type":"text","xMm":10,"yMm":20,"widthMm":60,"heightMm":18,"defaultText":"DIGITAL HEROES","fontFamily":"display","fontWeight":"bold","minFontSizePt":8,"maxFontSizePt":26,"shrinkToFit":true,"minTrackingEm":-0.04,"maxTrackingEm":0.06,"colorHex":"#18181B","align":"center"},
        {"id":"ph-sub","key":"batch_note","label":"Batch / Spec Subtitle","type":"text","xMm":10,"yMm":44,"widthMm":60,"heightMm":14,"defaultText":"SMALL BATCH ROAST","fontFamily":"mono","fontWeight":"normal","minFontSizePt":6,"maxFontSizePt":14,"shrinkToFit":true,"minTrackingEm":-0.03,"maxTrackingEm":0.05,"colorHex":"#C84B1F","align":"center"}
      ]'
    ),
    (
      'tyvek-race-bib', 'marathon-trail-bibs',
      'Standard Event Bib (210x148mm)', 'tpl-race-bib-landscape', 'landscape',
      210, 148, 3, 300,
      '{"xMm": 10, "yMm": 10, "widthMm": 190, "heightMm": 128}',
      '[
        {"id":"ph-event","key":"event_name","label":"Event Header","type":"text","xMm":16,"yMm":14,"widthMm":178,"heightMm":20,"defaultText":"ALPINE TRAIL 50K","fontFamily":"display","fontWeight":"bold","minFontSizePt":10,"maxFontSizePt":24,"shrinkToFit":true,"minTrackingEm":-0.03,"maxTrackingEm":0.06,"colorHex":"#18181B","align":"center"},
        {"id":"ph-bib","key":"bib_number","label":"Race Number (CSV)","type":"variable_text","xMm":24,"yMm":40,"widthMm":162,"heightMm":56,"defaultText":"0428","fontFamily":"display","fontWeight":"bold","minFontSizePt":28,"maxFontSizePt":120,"shrinkToFit":true,"minTrackingEm":-0.04,"maxTrackingEm":0.02,"colorHex":"#18181B","align":"center"},
        {"id":"ph-runner","key":"runner_name","label":"Participant / Wave (CSV)","type":"variable_text","xMm":20,"yMm":102,"widthMm":170,"heightMm":24,"defaultText":"WAVE A \u00b7 ALEX MORGAN","fontFamily":"mono","fontWeight":"bold","minFontSizePt":8,"maxFontSizePt":20,"shrinkToFit":true,"minTrackingEm":-0.04,"maxTrackingEm":0.04,"colorHex":"#C84B1F","align":"center"}
      ]'
    ),
    (
      'enduro-mtb-number-board', 'enduro-dh-plates',
      'Enduro Handlebar Plate (185x205mm)', 'tpl-mtb-enduro', 'portrait',
      185, 205, 4, 300,
      '{"xMm": 14, "yMm": 24, "widthMm": 157, "heightMm": 164}',
      '[
        {"id":"ph-series","key":"series_name","label":"Series Header","type":"text","xMm":20,"yMm":28,"widthMm":145,"heightMm":20,"defaultText":"RIDGECREST ENDURO","fontFamily":"mono","fontWeight":"bold","minFontSizePt":9,"maxFontSizePt":18,"shrinkToFit":true,"minTrackingEm":-0.03,"maxTrackingEm":0.05,"colorHex":"#C84B1F","align":"center"},
        {"id":"ph-num","key":"rider_number","label":"Rider Number (CSV)","type":"variable_text","xMm":20,"yMm":56,"widthMm":145,"heightMm":74,"defaultText":"117","fontFamily":"display","fontWeight":"bold","minFontSizePt":32,"maxFontSizePt":120,"shrinkToFit":true,"minTrackingEm":-0.04,"maxTrackingEm":0.02,"colorHex":"#18181B","align":"center"},
        {"id":"ph-rider","key":"rider_name","label":"Rider Name / Class (CSV)","type":"variable_text","xMm":20,"yMm":142,"widthMm":145,"heightMm":28,"defaultText":"ELITE MEN \u00b7 M. KOWALSKI","fontFamily":"mono","fontWeight":"bold","minFontSizePt":8,"maxFontSizePt":18,"shrinkToFit":true,"minTrackingEm":-0.04,"maxTrackingEm":0.03,"colorHex":"#18181B","align":"center"}
      ]'
    ),
    (
      'self-inking-studio-stamp', 'workshop-studio-marks',
      'Studio QC Stamp (58x22mm)', 'tpl-stamp-qc', 'landscape',
      58, 22, 0, 600,
      '{"xMm": 3, "yMm": 3, "widthMm": 52, "heightMm": 16}',
      '[
        {"id":"ph-stamp-main","key":"stamp_line_1","label":"Primary Stamp Line","type":"text","xMm":4,"yMm":4,"widthMm":50,"heightMm":8,"defaultText":"PASSED QC \u00b7 VERIFIED","fontFamily":"display","fontWeight":"bold","minFontSizePt":6,"maxFontSizePt":14,"shrinkToFit":true,"minTrackingEm":-0.03,"maxTrackingEm":0.05,"colorHex":"#18181B","align":"center"},
        {"id":"ph-stamp-sub","key":"stamp_line_2","label":"Secondary Line","type":"text","xMm":4,"yMm":12,"widthMm":50,"heightMm":6,"defaultText":"DIGITAL HEROES LAB","fontFamily":"mono","fontWeight":"normal","minFontSizePt":5,"maxFontSizePt":10,"shrinkToFit":true,"minTrackingEm":-0.03,"maxTrackingEm":0.04,"colorHex":"#18181B","align":"center"}
      ]'
    ),
    (
      'custom-acrylic-timber-trophy', 'podium-series-awards',
      'Podium Acrylic Tower (140x210mm)', 'tpl-trophy-tower', 'portrait',
      140, 210, 2, 300,
      '{"xMm": 12, "yMm": 16, "widthMm": 116, "heightMm": 152}',
      '[
        {"id":"ph-rank","key":"award_rank","label":"Placement / Award (CSV)","type":"variable_text","xMm":16,"yMm":34,"widthMm":108,"heightMm":24,"defaultText":"1ST PLACE","fontFamily":"mono","fontWeight":"bold","minFontSizePt":10,"maxFontSizePt":26,"shrinkToFit":true,"minTrackingEm":-0.03,"maxTrackingEm":0.06,"colorHex":"#C84B1F","align":"center"},
        {"id":"ph-event","key":"award_title","label":"Event / Category","type":"text","xMm":16,"yMm":70,"widthMm":108,"heightMm":34,"defaultText":"GRAVEL OPEN SERIES","fontFamily":"display","fontWeight":"bold","minFontSizePt":10,"maxFontSizePt":28,"shrinkToFit":true,"minTrackingEm":-0.03,"maxTrackingEm":0.04,"colorHex":"#18181B","align":"center"},
        {"id":"ph-winner","key":"winner_name","label":"Recipient Name (CSV)","type":"variable_text","xMm":16,"yMm":116,"widthMm":108,"heightMm":22,"defaultText":"SAMIRA PATEL","fontFamily":"sans","fontWeight":"bold","minFontSizePt":9,"maxFontSizePt":20,"shrinkToFit":true,"minTrackingEm":-0.03,"maxTrackingEm":0.04,"colorHex":"#18181B","align":"center"}
      ]'
    ),
    (
      'precision-laser-cut-plate', 'industrial-plates-signage',
      'Industrial Spec Plate (200x100mm)', 'tpl-laser-spec-plate', 'landscape',
      200, 100, 2, 300,
      '{"xMm": 12, "yMm": 10, "widthMm": 176, "heightMm": 80}',
      '[
        {"id":"ph-plate-title","key":"plate_heading","label":"Machine / Asset Title","type":"text","xMm":18,"yMm":22,"widthMm":164,"heightMm":24,"defaultText":"UNIT SERIAL \u00b7 M4-208","fontFamily":"display","fontWeight":"bold","minFontSizePt":10,"maxFontSizePt":28,"shrinkToFit":true,"minTrackingEm":-0.03,"maxTrackingEm":0.05,"colorHex":"#18181B","align":"center"},
        {"id":"ph-plate-sub","key":"plate_specs","label":"Specification Line","type":"text","xMm":18,"yMm":54,"widthMm":164,"heightMm":18,"defaultText":"24V DC \u00b7 MAX LOAD 12A \u00b7 ISO-9001","fontFamily":"mono","fontWeight":"normal","minFontSizePt":7,"maxFontSizePt":14,"shrinkToFit":true,"minTrackingEm":-0.03,"maxTrackingEm":0.04,"colorHex":"#C84B1F","align":"center"}
      ]'
    )
) as v(product_slug, group_slug, name, slug, orientation, trim_w, trim_h, bleed_mm, dpi, bounds, placeholders)
join public.products p on p.slug = v.product_slug
join public.template_groups tg on tg.slug = v.group_slug
on conflict (slug) do update
set
  name = excluded.name,
  orientation = excluded.orientation,
  trim_width_mm = excluded.trim_width_mm,
  trim_height_mm = excluded.trim_height_mm,
  bleed_mm = excluded.bleed_mm,
  dpi = excluded.dpi,
  print_area_bounds = excluded.print_area_bounds,
  placeholders = excluded.placeholders,
  is_active = true;

-- 4. Pricing Rules (20% VAT standard, per-area rates + setup fee)
insert into public.pricing_rules (product_id, base_setup_fee, rate_per_sq_cm, min_unit_price, vat_rate)
select p.id, v.setup_fee, v.rate_sq_cm, v.min_unit, 0.2000
from (
  values
    ('custom-vinyl-sticker', 8.00, 0.0120, 0.35),
    ('tyvek-race-bib', 15.00, 0.0045, 0.75),
    ('enduro-mtb-number-board', 18.00, 0.0085, 2.20),
    ('self-inking-studio-stamp', 6.00, 0.6500, 12.00),
    ('custom-acrylic-timber-trophy', 20.00, 0.0950, 22.00),
    ('precision-laser-cut-plate', 14.00, 0.0550, 8.50)
) as v(product_slug, setup_fee, rate_sq_cm, min_unit)
join public.products p on p.slug = v.product_slug
on conflict (product_id) do update
set
  base_setup_fee = excluded.base_setup_fee,
  rate_per_sq_cm = excluded.rate_per_sq_cm,
  min_unit_price = excluded.min_unit_price,
  vat_rate = excluded.vat_rate;

-- 5. Volume Discount Tiers (Automatic discount floor from 100 units per PRD §05)
insert into public.volume_discount_tiers (product_id, min_quantity, discount_percent)
select p.id, t.min_qty, t.discount_pct
from public.products p
cross join (
  values
    (100, 12.00),
    (250, 20.00),
    (500, 28.00)
) as t(min_qty, discount_pct)
on conflict (product_id, min_quantity) do update
set discount_percent = excluded.discount_percent;
