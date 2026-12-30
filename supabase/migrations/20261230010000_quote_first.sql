-- TRiDY · Flujo cotización primero
-- Evoluciona el esquema inicial: las tablas "orders/order_items" pasan a ser
-- "quotes/quote_items". Una cotización solo se convierte en pedido cuando su
-- quote_status pasa a 'aprobada'. A partir de ese momento se usan las columnas
-- de seguimiento (producción, cobro, prioridad, fecha de entrega).

-- ---------- Renombrar tablas y columnas ----------
alter table public.orders rename to quotes;
alter table public.quotes rename column order_number to quote_number;

alter table public.order_items rename to quote_items;
alter table public.quote_items rename column order_id to quote_id;

-- ---------- Estado del flujo de cotización ----------
alter table public.quotes
  add column quote_status text not null default 'borrador',
  add column sent_at timestamptz,
  add column approved_at timestamptz,
  add column rejected_at timestamptz;

alter table public.quotes
  add constraint quotes_quote_status_check
  check (quote_status in ('borrador', 'enviada', 'aprobada', 'rechazada'));

create index quotes_quote_status_idx on public.quotes (quote_status);
create index quotes_updated_at_idx on public.quotes (updated_at desc);

comment on column public.quotes.quote_status is
  'borrador | enviada | aprobada (crea el pedido) | rechazada';
comment on column public.quotes.production_status is
  'Solo aplica cuando quote_status = aprobada (pedido en producción).';
comment on column public.quotes.payment_status is
  'Solo aplica cuando quote_status = aprobada (pedido).';
comment on column public.quotes.priority is
  'Solo aplica cuando quote_status = aprobada (pedido).';
comment on column public.quotes.due_date is
  'Solo aplica cuando quote_status = aprobada (pedido).';

-- Cualquier registro que ya existiera en el esquema anterior era un pedido:
-- se conserva como cotización aprobada con su seguimiento.
update public.quotes
   set quote_status = 'aprobada',
       approved_at = coalesce(created_at, now())
 where quote_status = 'borrador';

-- Refresca la caché de esquema de la API REST.
notify pgrst, 'reload schema';
