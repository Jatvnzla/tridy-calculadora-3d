-- TRiDY · Miembros autorizados
-- Ejecuta este archivo en el SQL Editor de Supabase DESPUÉS de la migración inicial.
-- Sustituye los correos de ejemplo por los correos reales de las dos cuentas.
-- Los usuarios se crean en Authentication > Users (con "Auto Confirm User" activado).

insert into public.app_members (email, display_name, role) values
  ('correo-1@example.com', 'Jatniel', 'owner'),
  ('correo-2@example.com', 'Pareja', 'member')
on conflict (email) do update
  set display_name = excluded.display_name,
      role = excluded.role,
      active = true;
