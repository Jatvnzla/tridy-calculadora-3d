-- TRiDY · Portal público: varios modelos por solicitud y varios colores por modelo
-- Ejecutar después de 20261231000000_config_currency_portal.sql

alter table public.public_quote_requests
  add column if not exists items jsonb not null default '[]'::jsonb;

comment on column public.public_quote_requests.items is
  'Lista segura de modelos cotizados en el portal: título, enlace, perfil, gramos/tiempo, cantidad, líneas de color/gramos y estimados por modelo.';

-- Crea una solicitud agrupada con uno o varios modelos. El precio de cada
-- modelo y el total se calculan en el servidor con los costos internos del
-- taller y el margen público oculto. No se exponen costos internos.
create or replace function public.create_public_quote_request_multi(
  p_client_name text,
  p_client_phone text,
  p_items jsonb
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
  v_printer public.printers%rowtype;
  v_has_printer boolean := false;
  v_name text := btrim(coalesce(p_client_name, ''));
  v_phone text := btrim(coalesce(p_client_phone, ''));
  v_items jsonb;
  v_count integer;
  v_index integer;
  v_item jsonb;
  v_lines jsonb;
  v_line_count integer;
  v_line_index integer;
  v_line jsonb;
  v_filament public.filaments%rowtype;
  v_url text;
  v_title text;
  v_profile text;
  v_seconds integer;
  v_qty integer;
  v_line_grams numeric;
  v_line_sum numeric;
  v_hours numeric;
  v_material numeric;
  v_machine numeric;
  v_labor numeric;
  v_risk numeric;
  v_base numeric;
  v_raw_sale numeric;
  v_unit numeric;
  v_item_total numeric;
  v_total numeric := 0;
  v_total_ves numeric;
  v_total_units integer := 0;
  v_lines_out jsonb;
  v_items_out jsonb := '[]'::jsonb;
  v_first_url text := '';
  v_first_title text := '';
  v_first_profile text := '';
  v_first_seconds integer := 0;
  v_first_grams numeric := 0;
  v_first_qty integer := 1;
  v_first_filament_id text;
  v_first_material_name text := '';
  v_first_material_type text := '';
  v_first_material_color text := '#10B981';
  v_first_unit numeric := 0;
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
  if p_items is null or coalesce(jsonb_typeof(p_items), '') <> 'array' then
    raise exception 'Agrega al menos un modelo para cotizar.';
  end if;

  v_count := jsonb_array_length(p_items);
  if v_count < 1 or v_count > 10 then
    raise exception 'Puedes cotizar entre 1 y 10 modelos en una misma solicitud.';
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

  for v_index in 0 .. v_count - 1 loop
    v_item := p_items -> v_index;
    v_url := btrim(coalesce(v_item ->> 'model_url', ''));
    v_title := left(btrim(coalesce(v_item ->> 'model_title', '')), 200);
    v_profile := left(btrim(coalesce(v_item ->> 'profile_name', '')), 160);
    v_seconds := greatest(0, least(coalesce((v_item ->> 'seconds')::numeric, 0), 86400 * 30))::integer;
    v_qty := greatest(1, least(coalesce((v_item ->> 'quantity')::numeric, 1), 500))::integer;
    v_lines := v_item -> 'lines';

    if v_url !~* '^https?://' then
      raise exception 'Uno de los enlaces de modelo no es válido.';
    end if;
    if v_seconds <= 0 then
      raise exception 'No se pudieron obtener el tiempo de impresión de todos los modelos.';
    end if;
    if v_title = '' then
      v_title := 'Modelo sin título';
    end if;
    if v_lines is null or coalesce(jsonb_typeof(v_lines), '') <> 'array' then
      raise exception 'Cada modelo necesita al menos un color o material.';
    end if;

    v_line_count := jsonb_array_length(v_lines);
    if v_line_count < 1 or v_line_count > 8 then
      raise exception 'Cada modelo puede tener entre 1 y 8 colores o materiales.';
    end if;

    v_material := 0;
    v_line_sum := 0;
    v_lines_out := '[]'::jsonb;

    for v_line_index in 0 .. v_line_count - 1 loop
      v_line := v_lines -> v_line_index;
      v_line_grams := greatest(0, least(coalesce((v_line ->> 'grams')::numeric, 0), 100000));
      if v_line_grams <= 0 then
        raise exception 'Cada color o material necesita gramos mayores que cero.';
      end if;

      select * into v_filament
        from public.filaments
       where id = nullif(v_line ->> 'filament_id', '')
         and public_visible = true;
      if not found then
        raise exception 'Uno de los materiales seleccionados no está disponible.';
      end if;

      v_material := v_material + (v_line_grams / 1000.0) * coalesce(v_filament.price_per_kg, 0);
      v_line_sum := v_line_sum + v_line_grams;
      v_lines_out := v_lines_out || jsonb_build_array(
        jsonb_build_object(
          'filament_id', v_filament.id,
          'material_name', v_filament.name,
          'material_type', v_filament.type,
          'material_color', v_filament.color,
          'grams', round(v_line_grams, 2)
        )
      );

      if v_index = 0 and v_line_index = 0 then
        v_first_filament_id := v_filament.id;
        v_first_material_name := v_filament.name;
        v_first_material_type := v_filament.type;
        v_first_material_color := v_filament.color;
      end if;
    end loop;

    if v_line_sum <= 0 then
      raise exception 'Cada modelo necesita gramos de material.';
    end if;

    v_hours := v_seconds / 3600.0;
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
    v_item_total := round(v_unit * v_qty, 2);
    v_total := v_total + v_item_total;
    v_total_units := v_total_units + v_qty;

    v_items_out := v_items_out || jsonb_build_array(
      jsonb_build_object(
        'model_url', v_url,
        'model_title', v_title,
        'profile_name', v_profile,
        'seconds', v_seconds,
        'grams', round(v_line_sum, 2),
        'quantity', v_qty,
        'lines', v_lines_out,
        'filament_id', v_lines_out -> 0 ->> 'filament_id',
        'material_name', v_lines_out -> 0 ->> 'material_name',
        'material_type', v_lines_out -> 0 ->> 'material_type',
        'material_color', v_lines_out -> 0 ->> 'material_color',
        'estimated_unit_price', v_unit,
        'estimated_total', v_item_total
      )
    );

    if v_index = 0 then
      v_first_url := v_url;
      v_first_title := v_title;
      v_first_profile := v_profile;
      v_first_seconds := v_seconds;
      v_first_grams := round(v_line_sum, 2);
      v_first_qty := v_qty;
      v_first_unit := v_unit;
    end if;
  end loop;

  v_total := round(v_total, 2);
  v_total_ves := round(v_total * v_rate, 2);

  insert into public.public_quote_requests (
    client_name, client_phone, model_url, model_title, profile_name, seconds, grams,
    filament_id, material_name, material_type, material_color, quantity,
    currency, rate_source, exchange_rate, estimated_unit_price, estimated_total, estimated_total_ves,
    public_margin_pct, disclaimer, items
  ) values (
    v_name, v_phone, v_first_url, v_first_title, v_first_profile, v_first_seconds, v_first_grams,
    v_first_filament_id, v_first_material_name, v_first_material_type, v_first_material_color, v_first_qty,
    v_currency, v_rate_source, v_rate, v_first_unit, v_total, v_total_ves,
    v_margin, v_public_disclaimer, v_items_out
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
    'estimated_unit_price', v_first_unit,
    'estimated_total', v_total,
    'estimated_total_ves', v_total_ves,
    'item_count', v_count,
    'total_units', v_total_units,
    'items', v_items_out,
    'disclaimer', v_public_disclaimer,
    'model_title', v_first_title,
    'material_name', v_first_material_name,
    'material_type', v_first_material_type,
    'material_color', v_first_material_color,
    'quantity', v_first_qty,
    'created_at', v_request.created_at
  );
end;
$$;

revoke all on function public.create_public_quote_request_multi(text, text, jsonb) from public;
grant execute on function public.create_public_quote_request_multi(text, text, jsonb) to anon, authenticated;

-- Consulta pública por token: siempre devuelve items. Los pedidos anteriores
-- que solo tenían un modelo se presentan como una lista de un elemento.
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
    'items', case
      when coalesce(jsonb_typeof(r.items), '') = 'array' and jsonb_array_length(r.items) > 0 then r.items
      else jsonb_build_array(
        jsonb_build_object(
          'model_url', r.model_url,
          'model_title', r.model_title,
          'profile_name', r.profile_name,
          'seconds', r.seconds,
          'grams', r.grams,
          'quantity', r.quantity,
          'lines', jsonb_build_array(
            jsonb_build_object(
              'filament_id', r.filament_id,
              'material_name', r.material_name,
              'material_type', r.material_type,
              'material_color', r.material_color,
              'grams', r.grams
            )
          ),
          'filament_id', r.filament_id,
          'material_name', r.material_name,
          'material_type', r.material_type,
          'material_color', r.material_color,
          'estimated_unit_price', r.estimated_unit_price,
          'estimated_total', r.estimated_total
        )
      )
    end,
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
