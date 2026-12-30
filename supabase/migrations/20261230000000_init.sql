-- TRiDY · Gestión de pedidos
-- Migración inicial: miembros, ajustes de marca, catálogo, pedidos e ítems.
-- Segura para ejecutar en un proyecto nuevo de Supabase desde el SQL Editor.

-- ---------- Utilidades ----------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------- Miembros autorizados ----------
-- La app es interna: solo los correos listados aquí pueden leer o escribir datos.
create table if not exists public.app_members (
  email text primary key,
  display_name text not null default '',
  role text not null default 'member' check (role in ('owner', 'member')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.app_members enable row level security;

create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.app_members m
    where lower(m.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and m.active = true
  );
$$;

revoke all on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

drop policy if exists "members_read_self" on public.app_members;
create policy "members_read_self"
  on public.app_members
  for select
  to authenticated
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')) and active = true);

revoke all on public.app_members from anon;
grant select on public.app_members to authenticated;

-- ---------- Ajustes de marca / negocio (una sola fila) ----------
create table if not exists public.business_settings (
  id smallint primary key default 1 check (id = 1),
  brand jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------- Catálogo de filamentos ----------
create table if not exists public.filaments (
  id text primary key,
  name text not null,
  type text not null default 'PLA',
  color text not null default '#10B981',
  price_per_kg numeric(10, 2) not null default 20 check (price_per_kg >= 0),
  spool_grams numeric(10, 0) not null default 1000 check (spool_grams > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Catálogo de impresoras ----------
create table if not exists public.printers (
  id text primary key,
  name text not null,
  watts numeric(10, 1) not null default 150 check (watts >= 0),
  price numeric(12, 2) not null default 450 check (price >= 0),
  life_hours numeric(10, 0) not null default 3500 check (life_hours > 0),
  maintenance_per_hour numeric(10, 2) not null default 0.08 check (maintenance_per_hour >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Pedidos ----------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number bigint generated always as identity unique,
  client_name text not null,
  client_phone text not null default '',
  title text not null default '',
  notes text not null default '',
  production_status text not null default 'por_hacer'
    check (production_status in ('por_hacer', 'en_cola', 'imprimiendo', 'post_proceso', 'listo', 'entregado')),
  payment_status text not null default 'por_cobrar'
    check (payment_status in ('por_cobrar', 'abonado', 'pagado')),
  priority text not null default 'normal'
    check (priority in ('urgente', 'alta', 'normal', 'baja')),
  due_date date,
  discount_pct numeric(5, 2) not null default 0 check (discount_pct >= 0 and discount_pct <= 90),
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  delivered_at timestamptz
);

create index if not exists orders_production_status_idx on public.orders (production_status);
create index if not exists orders_payment_status_idx on public.orders (payment_status);
create index if not exists orders_priority_idx on public.orders (priority);
create index if not exists orders_due_date_idx on public.orders (due_date);

-- ---------- Productos / ítems del pedido ----------
-- config: datos de entrada del cálculo (tiempo, filamentos, precio, etc.)
-- summary: foto de los costos y precios calculados al guardar el ítem.
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  position integer not null default 0,
  name text not null,
  quantity integer not null default 1 check (quantity >= 1),
  config jsonb not null default '{}'::jsonb,
  summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists order_items_order_id_idx on public.order_items (order_id, position);

-- ---------- Triggers updated_at ----------
drop trigger if exists filaments_set_updated_at on public.filaments;
create trigger filaments_set_updated_at before update on public.filaments
for each row execute function public.set_updated_at();

drop trigger if exists printers_set_updated_at on public.printers;
create trigger printers_set_updated_at before update on public.printers
for each row execute function public.set_updated_at();

drop trigger if exists orders_set_updated_at on public.orders;
create trigger orders_set_updated_at before update on public.orders
for each row execute function public.set_updated_at();

drop trigger if exists order_items_set_updated_at on public.order_items;
create trigger order_items_set_updated_at before update on public.order_items
for each row execute function public.set_updated_at();

-- ---------- RLS ----------
alter table public.business_settings enable row level security;
alter table public.filaments enable row level security;
alter table public.printers enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

drop policy if exists "members_manage_settings" on public.business_settings;
create policy "members_manage_settings" on public.business_settings
  for all to authenticated using (public.is_member()) with check (public.is_member());

drop policy if exists "members_manage_filaments" on public.filaments;
create policy "members_manage_filaments" on public.filaments
  for all to authenticated using (public.is_member()) with check (public.is_member());

drop policy if exists "members_manage_printers" on public.printers;
create policy "members_manage_printers" on public.printers
  for all to authenticated using (public.is_member()) with check (public.is_member());

drop policy if exists "members_manage_orders" on public.orders;
create policy "members_manage_orders" on public.orders
  for all to authenticated using (public.is_member()) with check (public.is_member());

drop policy if exists "members_manage_order_items" on public.order_items;
create policy "members_manage_order_items" on public.order_items
  for all to authenticated using (public.is_member()) with check (public.is_member());

-- ---------- Permisos ----------
revoke all on public.business_settings, public.filaments, public.printers, public.orders, public.order_items from anon;
grant select, insert, update, delete on public.business_settings, public.filaments, public.printers, public.orders, public.order_items to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- ---------- Datos iniciales ----------
insert into public.business_settings (id, brand)
values (
  1,
  $json${
    "name": "TRiDY",
    "tagline": "Impresión 3D · @somostridy",
    "whatsapp": "584124755165",
    "instagram": "@somostridy",
    "accentId": "tridy",
    "logoDataUrl": "",
    "quoteFooter": "Precios sujetos a cambios de material o tamaño. Tiempo de entrega sujeto a disponibilidad.",
    "paymentDetails": "Pago móvil Jatniel\n0412-4755165\n24.648.014\nBanesco\n\nBinance: jallares@gmail.com",
    "showVes": true,
    "vesRate": 1014.43,
    "vesLabel": "Bs.",
    "vesSource": "bcv",
    "vesRateUpdatedAt": "",
    "defaultElectricityRate": 0.12,
    "defaultLaborRate": 5.0,
    "defaultFailurePct": 8,
    "defaultMarkupPct": 60,
    "defaultPricingMode": "markup",
    "defaultRounding": "0.5",
    "defaultMinPrice": 2.0,
    "defaultPurgeGrams": 0,
    "defaultPrepMinutes": 15
  }$json$::jsonb
)
on conflict (id) do nothing;

insert into public.filaments (id, name, type, color, price_per_kg, spool_grams) values
  ('petg', 'PETG', 'PETG', '#AAFF01', 24, 1000),
  ('petg-20', 'PETG Económico', 'PETG', '#22C55E', 20, 1000),
  ('petg-hf', 'PETG Alta Vel. / Mate', 'PETG', '#84CC16', 27, 1000),
  ('petg-cf', 'PETG-CF / Técnico', 'PETG-CF', '#64748B', 30, 1000),
  ('pla-std', 'PLA Básico', 'PLA', '#94A3B8', 20, 1000),
  ('pla-matte', 'PLA Mate', 'PLA', '#CBD5E1', 23, 1000),
  ('pla-plus', 'PLA+', 'PLA+', '#38BDF8', 24, 1000),
  ('pla-silk', 'PLA Silk', 'PLA', '#F59E0B', 28, 1000),
  ('abs', 'ABS / ASA', 'ABS', '#F97316', 28, 1000),
  ('tpu', 'TPU Flexible', 'TPU', '#EC4899', 30, 1000)
on conflict (id) do nothing;

insert into public.printers (id, name, watts, price, life_hours, maintenance_per_hour) values
  ('bambu-a1', 'Bambu Lab A1', 150, 450, 3500, 0.08),
  ('bambu-a1-mini', 'Bambu Lab A1 Mini', 110, 290, 3000, 0.06),
  ('bambu-p1s', 'Bambu Lab P1S', 210, 750, 4500, 0.12),
  ('bambu-x1c', 'Bambu Lab X1C', 240, 1200, 5000, 0.16),
  ('ender-3', 'Ender 3 / Clásica', 140, 240, 2500, 0.10)
on conflict (id) do nothing;
