-- ─────────────────────────────────────────────────────────────────────────────
-- Reuniones · conexión con Google Calendar y correos (vía Google Apps Script)
-- Se pega entero en Supabase → SQL Editor → Run, DESPUÉS de reuniones.sql.
-- Se puede volver a correr sin perder datos.
--
-- Qué hace:
--  · Cuando entra una reserva (o se cancela desde el portal), la base le avisa
--    a tu script de Google. El script crea o borra el evento en tu calendario
--    y manda los correos.
--  · Tu script manda cada 15 minutos tus horarios ocupados, y la página de
--    reservas deja de ofrecerlos.
--
-- Seguridad: el aviso y la sincronización llevan un secreto que solo conocen
-- la base y tu script. La dirección del script y el secreto no salen nunca en
-- la página pública.
-- ─────────────────────────────────────────────────────────────────────────────

create extension if not exists pg_net;

-- Datos de la conexión (una sola fila). El secreto se genera solo.
create table if not exists reunion.integracion (
  id         boolean primary key default true check (id),
  script_url text check (script_url is null or script_url ~ '^https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec$'),
  secreto    text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
);
insert into reunion.integracion default values on conflict do nothing;
alter table reunion.integracion enable row level security;
revoke all on reunion.integracion from public;

-- Los bloqueos ahora saben de dónde vienen: los tuyos del portal o los de tu calendario
alter table reunion.bloqueos add column if not exists origen text not null default 'manual';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'bloqueos_origen_check') then
    alter table reunion.bloqueos add constraint bloqueos_origen_check check (origen in ('manual', 'calendario'));
  end if;
end $$;

-- ─── Aviso al script cuando entra o se cancela una reserva ──────────────────
create or replace function reunion.avisar_script()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  i reunion.integracion;
  v_tipo text;
begin
  select * into i from reunion.integracion limit 1;
  if i.script_url is null then return new; end if;

  if tg_op = 'INSERT' then
    v_tipo := 'nueva';
  elsif new.estado = 'cancelada' and old.estado <> 'cancelada' then
    v_tipo := 'cancelada';
  elsif old.estado = 'cancelada' and new.estado in ('pendiente', 'confirmada') then
    v_tipo := 'nueva';
  else
    return new;
  end if;

  -- Se encola y sale después: la reserva no espera la respuesta de Google
  perform net.http_post(
    url := i.script_url,
    body := jsonb_build_object(
      'secreto', i.secreto,
      'tipo', v_tipo,
      'reserva', jsonb_build_object(
        'id', new.id, 'inicio', new.inicio, 'fin', new.fin, 'nombre', new.nombre, 'correo', new.correo,
        'telefono', new.telefono, 'negocio', new.negocio, 'mensaje', new.mensaje)),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 10000);
  return new;
end;
$$;
revoke all on function reunion.avisar_script() from public;

drop trigger if exists reservas_avisar on reunion.reservas;
create trigger reservas_avisar
  after insert or update of estado on reunion.reservas
  for each row execute function reunion.avisar_script();

-- ─── Horarios ocupados que manda el script ──────────────────────────────────
-- Reemplaza todos los bloqueos "calendario" por los que llegan. Los del portal no se tocan.
create or replace function public.reunion_sync_calendario(p_secreto text, p_eventos jsonb)
returns int
language plpgsql volatile security definer set search_path = ''
as $$
declare n int;
begin
  if p_secreto is null or length(p_secreto) < 32
     or not exists (select 1 from reunion.integracion where secreto = p_secreto) then
    raise exception using errcode = '42501', message = 'no_autorizado';
  end if;
  if jsonb_typeof(p_eventos) is distinct from 'array' or jsonb_array_length(p_eventos) > 1000 then
    raise exception using errcode = 'P0001', message = 'datos_invalidos';
  end if;

  delete from reunion.bloqueos where origen = 'calendario';
  insert into reunion.bloqueos (desde, hasta, motivo, origen)
  select e.desde, e.hasta, 'Google Calendar', 'calendario'
  from (select (x ->> 'desde')::timestamptz as desde, (x ->> 'hasta')::timestamptz as hasta
        from jsonb_array_elements(p_eventos) x) e
  where e.hasta > e.desde and e.hasta > now() and e.desde < now() + interval '120 days';
  get diagnostics n = row_count;
  return n;
end;
$$;

-- El portal muestra y deja quitar solo los días que bloqueaste vos
create or replace function public.reunion_admin_bloqueos()
returns table (id bigint, desde timestamptz, hasta timestamptz, motivo text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.reunion_es_admin() then
    raise exception using errcode = '42501', message = 'no_autorizado';
  end if;
  return query select b.id, b.desde, b.hasta, b.motivo from reunion.bloqueos b
               where b.hasta > now() and b.origen = 'manual' order by b.desde;
end;
$$;

create or replace function public.reunion_admin_desbloquear(p_id bigint)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.reunion_es_admin() then
    raise exception using errcode = '42501', message = 'no_autorizado';
  end if;
  delete from reunion.bloqueos where id = p_id and origen = 'manual';
end;
$$;

revoke execute on function public.reunion_sync_calendario(text, jsonb) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on reunion.integracion from anon, authenticated';
    execute 'revoke execute on function reunion.avisar_script() from anon, authenticated';
    -- El script llama con la clave pública; lo que lo autoriza es el secreto
    execute 'revoke execute on function public.reunion_sync_calendario(text, jsonb) from anon, authenticated';
    execute 'grant execute on function public.reunion_sync_calendario(text, jsonb) to anon';
  end if;
end $$;

-- Al terminar, este es el secreto que va en el script (copialo de los resultados):
select secreto as "secreto para el script" from reunion.integracion;
