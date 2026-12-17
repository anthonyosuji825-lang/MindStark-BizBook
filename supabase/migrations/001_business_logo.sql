-- Business logo (included in schema.sql as well)
alter table public.businesses add column if not exists logo text;
