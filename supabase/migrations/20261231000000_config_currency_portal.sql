-- TRiDY · Configuración centralizada, monedas/tasas congeladas y portal de clientes
-- Ejecutar después de 20261230010000_quote_first.sql

-- ============================================================
-- 1. Moneda de trabajo y congelamiento de tasa por pedido
-- ============================================================
alter table public.quotes
  add column if not exists currency text not null default 'EUR' check (currency in ('EUR', 'USD')),
  add column if not exists rate_source text not null default 'eur_bcv',
  add column if not exists initial_rate numeric(14, 4),
  add column if not exists locked_rate numeric(14, 4),
  add column if not exists locked_rate_source text,
  add column if not exists locked_rate_at timestamptz,
  add column if not exists locked_total_ves numeric(14, 2);

comment on column public.quotes.currency is 'Moneda de trabajo de la cotización/pedido: EUR o USD.';
comment on column public.quotes.rate_source is 'eur_bcv | usd_bcv | usd_binance | manual (fuente de conversión a Bs).';
comment on column public.quotes.initial_rate is 'Tasa Bs por unidad de moneda al crear la cotización (respaldo si falla la tasa en vivo).';
comment on column public.quotes.locked_rate is 'Tasa congelada al pasar el pedido a Abonado o Pagado.';
comment on column public.quotes.locked_rate_source is 'Fuente de la tasa congelada.';
comment on column public.quotes.locked_rate_at is 'Momento en que se congeló la tasa.';
comment on column public.quotes.locked_total_ves is 'Total en bolívares calculado con la tasa congelada.';

-- Compatibilidad con los datos existentes: antes se trabajaba en euros con BCV Euro.
update public.business_settings
   set brand = jsonb_set(
     jsonb_set(
       jsonb_set(
         brand,
         '{workingCurrency}', '"EUR"'::jsonb, true
       ),
       '{vesSource}', '"eur_bcv"'::jsonb, true
     ),
     '{publicMarginPct}', coalesce(brand->'publicMarginPct', '40'::jsonb), true
   )
 where id = 1;

update public.business_settings
   set brand = jsonb_set(
     brand,
     '{publicDisclaimer}',
     to_jsonb(coalesce(nullif(brand->>'publicDisclaimer', ''), 'Precio base estimado. Puede subir o bajar según la revisión del modelo y el acuerdo con el responsable de ventas.')),
     true
   )
 where id = 1;

update public.quotes
   set initial_rate = coalesce(initial_rate, (select (brand->>'vesRate')::numeric from public.business_settings where id = 1), 0),
       rate_source = coalesce(nullif(rate_source, ''), 'eur_bcv')
 where initial_rate is null;

update public.quotes q
   set locked_rate = coalesce(q.locked_rate, (select (brand->>'vesRate')::numeric from public.business_settings where id = 1), 0),
       locked_rate_source = coalesce(q.locked_rate_source, 'eur_bcv'),
       locked_rate_at = coalesce(q.locked_rate_at, q.updated_at, now())
 where q.payment_status in ('abonado', 'pagado')
   and q.quote_status = 'aprobada'
   and q.locked_rate is null;

update public.quotes q
   set locked_total_ves = round((
         select coalesce(sum(coalesce((qi.summary->>'unitFinalPrice')::numeric, 0) * qi.quantity), 0)
           from public.quote_items qi
          where qi.quote_id = q.id
       ) * (1 - least(90, greatest(0, coalesce(q.discount_pct, 0))) / 100.0) * coalesce(q.locked_rate, 0), 2)
 where q.locked_rate is not null and q.locked_total_ves is null;

-- ============================================================
-- 2. Filamentos visibles en el portal público
-- ============================================================
alter table public.filaments
  add column if not exists public_visible boolean not null default true;

comment on column public.filaments.public_visible is 'Si es true, el filamento se ofrece en el portal público de clientes (solo nombre, tipo y color).';

-- ============================================================
-- 3. Empaques y post-procesos configurables
-- ============================================================
create table if not exists public.service_options (
  id text primary key,
  kind text not null check (kind in ('empaque', 'postproceso')),
  name text not null,
  cost numeric(10, 2) not null default 0 check (cost >= 0),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists service_options_set_updated_at on public.service_options;
create trigger service_options_set_updated_at before update on public.service_options
for each row execute function public.set_updated_at();

alter table public.service_options enable row level security;

drop policy if exists "members_manage_service_options" on public.service_options;
create policy "members_manage_service_options" on public.service_options
  for all to authenticated using (public.is_member()) with check (public.is_member());

revoke all on public.service_options from anon;
grant select, insert, update, delete on public.service_options to authenticated;

insert into public.service_options (id, kind, name, cost, sort_order) values
  ('empaque-bolsa', 'empaque', 'Bolsa básica', 0.50, 10),
  ('empaque-caja', 'empaque', 'Caja impresa', 2.00, 20),
  ('empaque-regalo', 'empaque', 'Caja regalo', 3.50, 30),
  ('post-lijado', 'postproceso', 'Lijado', 1.50, 10),
  ('post-pintura', 'postproceso', 'Pintura', 4.00, 20),
  ('post-barniz', 'postproceso', 'Barniz protector', 2.00, 30)
on conflict (id) do nothing;

-- Precio final manual opcional por producto de la cotización interna.
alter table public.quote_items
  add column if not exists price_override numeric(12, 2) check (price_override is null or price_override >= 0);

-- ============================================================
-- 4. Portal público de autogestión
-- ============================================================
create table if not exists public.public_quote_requests (
  id uuid primary key default gen_random_uuid(),
  request_number bigint generated always as identity unique,
  public_token uuid not null default gen_random_uuid() unique,
  status text not null default 'pendiente' check (status in ('pendiente', 'aceptada', 'rechazada')),
  client_name text not null,
  client_phone text not null,
  model_url text not null,
  model_title text not null default '',
  profile_name text not null default '',
  seconds integer not null default 0 check (seconds >= 0),
  grams numeric(10, 2) not null default 0 check (grams >= 0),
  filament_id text references public.filaments(id) on delete set null,
  material_name text not null default '',
  material_type text not null default '',
  material_color text not null default '#10B981',
  quantity integer not null default 1 check (quantity >= 1),
  currency text not null check (currency in ('EUR', 'USD')),
  rate_source text not null default 'eur_bcv',
  exchange_rate numeric(14, 4) not null default 0 check (exchange_rate >= 0),
  estimated_unit_price numeric(12, 2) not null default 0 check (estimated_unit_price >= 0),
  estimated_total numeric(12, 2) not null default 0 check (estimated_total >= 0),
  estimated_total_ves numeric(14, 2) not null default 0 check (estimated_total_ves >= 0),
  public_margin_pct numeric(5, 2) not null default 40,
  disclaimer text not null default '',
  rejection_reason text not null default '',
  converted_quote_id uuid references public.quotes(id) on delete set null,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists public_quote_requests_status_idx on public.public_quote_requests (status, created_at desc);
create index if not exists public_quote_requests_token_idx on public.public_quote_requests (public_token);

drop trigger if exists public_quote_requests_set_updated_at on public.public_quote_requests;
create trigger public_quote_requests_set_updated_at before update on public.public_quote_requests
for each row execute function public.set_updated_at();

alter table public.public_quote_requests enable row level security;

drop policy if exists "members_manage_public_quote_requests" on public.public_quote_requests;
create policy "members_manage_public_quote_requests" on public.public_quote_requests
  for all to authenticated using (public.is_member()) with check (public.is_member());

revoke all on public.public_quote_requests from anon;
grant select, update, delete on public.public_quote_requests to authenticated;

-- Configuración pública segura: nunca devuelve costos internos, márgenes ocultos ni ajustes privados.
create or replace function public.public_portal_config()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'business', jsonb_build_object(
      'name', coalesce(brand->>'name', 'TRiDY'),
      'tagline', coalesce(brand->>'tagline', ''),
      'whatsapp', coalesce(brand->>'whatsapp', ''),
      'logoDataUrl', coalesce(brand->>'logoDataUrl', '')
    ),
    'currency', coalesce(brand->>'workingCurrency', 'EUR'),
    'currencySymbol', case when coalesce(brand->>'workingCurrency', 'EUR') = 'USD' then '$' else '€' end,
    'vesLabel', coalesce(brand->>'vesLabel', 'Bs.'),
    'vesRate', coalesce((brand->>'vesRate')::numeric, 0),
    'showVes', coalesce((brand->>'showVes')::boolean, true),
    'accentId', coalesce(nullif(brand->>'accentId', ''), 'tridy'),
    'disclaimer', coalesce(nullif(brand->>'publicDisclaimer', ''), 'Precio base estimado. Puede subir o bajar según la revisión del modelo y el acuerdo con el responsable de ventas.'),
    'materials', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', f.id, 'name', f.name, 'type', f.type, 'color', f.color)
        order by f.created_at
      )
      from public.filaments f
      where f.public_visible = true
    ), '[]'::jsonb)
  )
  from public.business_settings
  where id = 1;
$$;

revoke all on function public.public_portal_config() from public;
grant execute on function public.public_portal_config() to anon, authenticated;

-- Crea una solicitud pública calculando el estimado del lado seguro con el motor interno
-- y el margen público oculto configurado en Ajustes.
create or replace function public.create_public_quote_request(
  p_client_name text,
  p_client_phone text,
  p_model_url text,
  p_model_title text,
  p_profile_name text,
  p_seconds integer,
  p_grams numeric,
  p_filament_id text,
  p_quantity integer
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_brand jsonb;
  v_currency text;
  v_rate_source text;
  v_rate numeric;
  v_margin numeric;
  v_rounding text;
  v_min_price numeric;
  v_elec_rate numeric;
  v_labor_rate numeric;
  v_failure_pct numeric;
  v_prep_minutes numeric;
  v_public_disclaimer text;
  v_filament public.filaments%rowtype;
  v_printer public.printers%rowtype;
  v_has_printer boolean := false;
  v_name text := btrim(coalesce(p_client_name, ''));
  v_phone text := btrim(coalesce(p_client_phone, ''));
  v_url text := btrim(coalesce(p_model_url, ''));
  v_title text := btrim(coalesce(p_model_title, ''));
  v_profile text := btrim(coalesce(p_profile_name, ''));
  v_seconds integer := greatest(0, least(coalesce(p_seconds, 0), 86400 * 30));
  v_grams numeric := greatest(0, least(coalesce(p_grams, 0), 100000));
  v_quantity integer := greatest(1, least(coalesce(p_quantity, 1), 500));
  v_hours numeric;
  v_material numeric;
  v_machine numeric;
  v_labor numeric;
  v_risk numeric;
  v_base numeric;
  v_raw_sale numeric;
  v_unit numeric;
  v_total numeric;
  v_total_ves numeric;
  v_request public.public_quote_requests%rowtype;
  v_reference text;
  v_whatsapp text;
  v_business_name text;
begin
  if length(v_name) < 2 or length(v_name) > 120 then
    raise exception 'Escribe tu nombre completo.';
  end if;
  if length(v_phone) < 7 or length(v_phone) > 25 then
    raise exception 'Escribe un número de WhatsApp válido.';
  end if;
  if v_url !~* '^https?://' then
    raise exception 'El enlace del modelo no es válido.';
  end if;
  if v_seconds <= 0 or v_grams <= 0 then
    raise exception 'No se pudieron obtener el tiempo y los gramos del modelo.';
  end if;
  if length(v_title) > 200 then
    v_title := left(v_title, 200);
  end if;
  if length(v_profile) > 160 then
    v_profile := left(v_profile, 160);
  end if;

  select * into v_filament from public.filaments where id = p_filament_id and public_visible = true;
  if not found then
    raise exception 'El material seleccionado no está disponible.';
  end if;

  select brand into v_brand from public.business_settings where id = 1;
  v_brand := coalesce(v_brand, '{}'::jsonb);
  v_currency := coalesce(nullif(v_brand->>'workingCurrency', ''), 'EUR');
  v_rate_source := coalesce(nullif(v_brand->>'vesSource', ''), 'eur_bcv');
  v_rate := coalesce((v_brand->>'vesRate')::numeric, 0);
  v_margin := least(95, greatest(0, coalesce((v_brand->>'publicMarginPct')::numeric, 40)));
  v_rounding := coalesce(nullif(v_brand->>'defaultRounding', ''), '0.5');
  v_min_price := greatest(0, coalesce((v_brand->>'defaultMinPrice')::numeric, 0));
  v_elec_rate := greatest(0, coalesce((v_brand->>'defaultElectricityRate')::numeric, 0.12));
  v_labor_rate := greatest(0, coalesce((v_brand->>'defaultLaborRate')::numeric, 5));
  v_failure_pct := least(80, greatest(0, coalesce((v_brand->>'defaultFailurePct')::numeric, 8)));
  v_prep_minutes := greatest(0, coalesce((v_brand->>'defaultPrepMinutes')::numeric, 15));
  v_public_disclaimer := coalesce(
    nullif(v_brand->>'publicDisclaimer', ''),
    'Precio base estimado. Puede subir o bajar según la revisión del modelo y el acuerdo con el responsable de ventas.'
  );

  -- Impresora de referencia: la primera configurada en el catálogo interno.
  select * into v_printer from public.printers order by created_at asc limit 1;
  v_has_printer := found;

  v_hours := v_seconds / 3600.0;
  v_material := (v_grams / 1000.0) * coalesce(v_filament.price_per_kg, 0);

  if v_has_printer then
    v_machine := v_hours * (
      (greatest(0, coalesce(v_printer.watts, 0)) / 1000.0) * v_elec_rate
      + greatest(0, coalesce(v_printer.price, 0)) / greatest(100, coalesce(v_printer.life_hours, 3000))
      + greatest(0, coalesce(v_printer.maintenance_per_hour, 0))
    );
  else
    v_machine := 0;
  end if;

  v_labor := (v_prep_minutes / 60.0) * v_labor_rate;
  v_risk := (v_material + v_machine + v_labor) * (v_failure_pct / 100.0);
  v_base := v_material + v_machine + v_labor + v_risk;

  -- Margen público oculto sobre venta: precio = costo / (1 - margen/100)
  v_raw_sale := case when v_base > 0 then v_base / (1 - (v_margin / 100.0)) else 0 end;
  v_raw_sale := greatest(v_raw_sale, case when v_base > 0 then v_min_price else 0 end);

  v_unit := case
    when v_raw_sale <= 0 then 0
    when v_rounding = '0.5' then ceil(v_raw_sale * 2) / 2.0
    when v_rounding = '1' then ceil(v_raw_sale)
    when v_rounding = '5' then ceil(v_raw_sale / 5.0) * 5
    else round(v_raw_sale, 2)
  end;
  v_unit := round(v_unit, 2);
  v_total := round(v_unit * v_quantity, 2);
  v_total_ves := round(v_total * v_rate, 2);

  insert into public.public_quote_requests (
    client_name, client_phone, model_url, model_title, profile_name, seconds, grams,
    filament_id, material_name, material_type, material_color, quantity,
    currency, rate_source, exchange_rate, estimated_unit_price, estimated_total, estimated_total_ves,
    public_margin_pct, disclaimer
  ) values (
    v_name, v_phone, v_url, v_title, v_profile, v_seconds, v_grams,
    v_filament.id, v_filament.name, v_filament.type, v_filament.color, v_quantity,
    v_currency, v_rate_source, v_rate, v_unit, v_total, v_total_ves,
    v_margin, v_public_disclaimer
  )
  returning * into v_request;

  v_reference := 'REF-' || lpad(v_request.request_number::text, 4, '0');
  v_whatsapp := regexp_replace(coalesce(v_brand->>'whatsapp', ''), '[^0-9]', '', 'g');
  v_business_name := coalesce(nullif(v_brand->>'name', ''), 'TRiDY');

  return jsonb_build_object(
    'id', v_request.id,
    'reference', v_reference,
    'public_token', v_request.public_token,
    'status', v_request.status,
    'business_name', v_business_name,
    'whatsapp', v_whatsapp,
    'currency', v_currency,
    'ves_rate', v_rate,
    'estimated_unit_price', v_unit,
    'estimated_total', v_total,
    'estimated_total_ves', v_total_ves,
    'disclaimer', v_public_disclaimer,
    'model_title', v_title,
    'material_name', v_filament.name,
    'material_type', v_filament.type,
    'material_color', v_filament.color,
    'quantity', v_quantity,
    'created_at', v_request.created_at
  );
end;
$$;

revoke all on function public.create_public_quote_request(text, text, text, text, text, integer, numeric, text, integer) from public;
grant execute on function public.create_public_quote_request(text, text, text, text, text, integer, numeric, text, integer) to anon, authenticated;

-- Consulta pública por token privado: devuelve solo datos seguros para el cliente.
create or replace function public.get_public_quote_request(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'reference', 'REF-' || lpad(r.request_number::text, 4, '0'),
    'status', r.status,
    'client_name', r.client_name,
    'model_title', r.model_title,
    'model_url', r.model_url,
    'material_name', r.material_name,
    'material_type', r.material_type,
    'material_color', r.material_color,
    'quantity', r.quantity,
    'currency', r.currency,
    'estimated_unit_price', r.estimated_unit_price,
    'estimated_total', r.estimated_total,
    'estimated_total_ves', r.estimated_total_ves,
    'exchange_rate', r.exchange_rate,
    'disclaimer', r.disclaimer,
    'rejection_reason', r.rejection_reason,
    'created_at', r.created_at,
    'reviewed_at', r.reviewed_at,
    'business_name', coalesce(b.brand->>'name', 'TRiDY'),
    'whatsapp', regexp_replace(coalesce(b.brand->>'whatsapp', ''), '[^0-9]', '', 'g'),
    'ves_label', coalesce(b.brand->>'vesLabel', 'Bs.')
  )
  from public.public_quote_requests r
  cross join public.business_settings b
  where r.public_token = p_token
    and b.id = 1;
$$;

revoke all on function public.get_public_quote_request(uuid) from public;
grant execute on function public.get_public_quote_request(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
