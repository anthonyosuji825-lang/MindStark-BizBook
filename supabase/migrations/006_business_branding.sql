-- Each business can choose its own brand colour and how its receipts look.
alter table public.businesses
  add column if not exists brand_color text check (brand_color is null or brand_color ~ '^#[0-9A-Fa-f]{6}$'),
  add column if not exists receipt_options jsonb check (receipt_options is null or jsonb_typeof(receipt_options) = 'object');
