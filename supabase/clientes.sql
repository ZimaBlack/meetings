-- ─────────────────────────────────────────────────────────────────────────────
-- Turnos · consultas y altas de clientes, con correos automáticos
-- Se pega entero en Supabase → SQL Editor → Run, DESPUÉS de reuniones.sql y
-- calendario.sql (usa la misma conexión con tu script de Google).
-- Se puede volver a correr sin perder datos.
--
-- Qué hace:
--  · Consulta: el formulario de la landing de turnos la guarda acá. La base le
--    avisa al script, que le confirma al cliente y avisa a Zima Black.
--  · Alta: después de suscribirse en Mercado Pago, el cliente completa sus datos
--    en la página de gracias (plan, meses y cómo va a pagar la puesta en marcha).
--    El script le manda la bienvenida con el plazo de pago y el pedido de material.
--  · Desde el portal marcás "Pagada" y "Activa": cada cambio manda su correo.
--  · Si la puesta en marcha no se pagó, el script manda un recordatorio un día
--    antes de que venza.
--
-- Seguridad: igual que las reuniones. Las tablas no se leen desde la web; solo
-- se puede crear una consulta o un alta, con límites por correo y por hora.
-- ─────────────────────────────────────────────────────────────────────────────

-- ─── Ajustes (una sola fila) ─────────────────────────────────────────────────
create table if not exists reunion.clientes_ajustes (
  id                  boolean primary key default true check (id),
  horas_pago_tarjeta  int not null default 72  check (horas_pago_tarjeta between 12 and 720),  -- tarjeta, débito, dinero en cuenta o cuotas
  horas_pago_efectivo int not null default 120 check (horas_pago_efectivo between 12 and 720), -- Pago Fácil / Rapipago
  horas_pago_transf   int not null default 72  check (horas_pago_transf between 12 and 720),   -- transferencia
  dias_armado         int not null default 5   check (dias_armado between 1 and 60),           -- días hábiles para dejar la página lista
  max_consultas_hora  int not null default 20  check (max_consultas_hora between 1 and 500)
);
insert into reunion.clientes_ajustes default values on conflict do nothing;

-- ─── Consultas del formulario ────────────────────────────────────────────────
create table if not exists reunion.consultas (
  id       uuid primary key default gen_random_uuid(),
  nombre   text not null check (char_length(btrim(nombre)) between 2 and 80),
  local    text not null check (char_length(btrim(local)) between 2 and 120),
  correo   text not null check (char_length(correo) <= 120 and correo ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  telefono text check (telefono is null or char_length(telefono) <= 30),
  consulta text not null check (char_length(btrim(consulta)) between 2 and 2000),
  origen   text check (origen is null or char_length(origen) <= 80),
  creada   timestamptz not null default now()
);
create index if not exists consultas_correo on reunion.consultas (lower(correo), creada);

-- ─── Altas (un salón que se suscribió) ───────────────────────────────────────
create table if not exists reunion.altas (
  id         uuid primary key default gen_random_uuid(),
  nombre     text not null check (char_length(btrim(nombre)) between 2 and 80),
  salon      text not null check (char_length(btrim(salon)) between 2 and 120),
  correo     text not null check (char_length(correo) <= 120 and correo ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  telefono   text check (telefono is null or char_length(telefono) <= 30),
  plan       text not null check (plan in ('esencial', 'estilo', 'full')),
  meses      int  not null check (meses in (6, 12)),
  medio      text not null check (medio in ('tarjeta', 'cuotas', 'efectivo', 'transferencia')),
  estado     text not null default 'pendiente_pago' check (estado in ('pendiente_pago', 'pagada', 'activa', 'cancelada')),
  vence      timestamptz not null,
  enlace     text check (enlace is null or enlace ~ '^https://'),   -- la página del salón, al activarla
  recordada  timestamptz,                                           -- cuándo salió el recordatorio de pago
  creada     timestamptz not null default now()
);
create index if not exists altas_correo on reunion.altas (lower(correo), creada);

alter table reunion.clientes_ajustes enable row level security;
alter table reunion.consultas enable row level security;
alter table reunion.altas enable row level security;

-- ─── Desde la web: dejar una consulta ────────────────────────────────────────
create or replace function public.turnos_consultar(
  p_nombre text, p_local text, p_correo text, p_consulta text,
  p_telefono text default null, p_origen text default null)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  a reunion.clientes_ajustes;
  v_correo text := lower(btrim(coalesce(p_correo, '')));
begin
  select * into a from reunion.clientes_ajustes limit 1;
  if (select count(*) from reunion.consultas c where lower(c.correo) = v_correo and c.creada > now() - interval '1 day') >= 3 then
    raise exception using errcode = 'P0001', message = 'demasiadas_consultas';
  end if;
  if (select count(*) from reunion.consultas c where c.creada > now() - interval '1 hour') >= a.max_consultas_hora then
    raise exception using errcode = 'P0001', message = 'muchas_solicitudes';
  end if;
  begin
    insert into reunion.consultas (nombre, local, correo, telefono, consulta, origen)
    values (btrim(p_nombre), btrim(p_local), v_correo, nullif(btrim(p_telefono), ''), btrim(p_consulta), nullif(btrim(p_origen), ''));
  exception when check_violation or not_null_violation then
    raise exception using errcode = 'P0001', message = 'datos_invalidos';
  end;
  return true;
end;
$$;

-- ─── Desde la página de gracias: registrar el alta ───────────────────────────
create or replace function public.turnos_alta(
  p_nombre text, p_salon text, p_correo text, p_plan text, p_meses int, p_medio text,
  p_telefono text default null)
returns timestamptz
language plpgsql volatile security definer set search_path = ''
as $$
declare
  a reunion.clientes_ajustes;
  v_correo text := lower(btrim(coalesce(p_correo, '')));
  v_horas int;
  v_vence timestamptz;
begin
  select * into a from reunion.clientes_ajustes limit 1;
  if (select count(*) from reunion.altas x where lower(x.correo) = v_correo and x.creada > now() - interval '1 day') >= 2 then
    raise exception using errcode = 'P0001', message = 'ya_registrada';
  end if;
  if (select count(*) from reunion.altas x where x.creada > now() - interval '1 hour') >= a.max_consultas_hora then
    raise exception using errcode = 'P0001', message = 'muchas_solicitudes';
  end if;
  v_horas := case p_medio when 'efectivo' then a.horas_pago_efectivo
                          when 'transferencia' then a.horas_pago_transf
                          else a.horas_pago_tarjeta end;
  v_vence := now() + make_interval(hours => v_horas);
  begin
    insert into reunion.altas (nombre, salon, correo, telefono, plan, meses, medio, vence)
    values (btrim(p_nombre), btrim(p_salon), v_correo, nullif(btrim(p_telefono), ''),
            lower(btrim(p_plan)), p_meses, lower(btrim(p_medio)), v_vence);
  exception when check_violation or not_null_violation then
    raise exception using errcode = 'P0001', message = 'datos_invalidos';
  end;
  return v_vence;
end;
$$;

-- ─── Portal: ver altas y cambiar su estado ───────────────────────────────────
create or replace function public.turnos_admin_altas()
returns table (id uuid, nombre text, salon text, correo text, telefono text, plan text, meses int,
               medio text, estado text, vence timestamptz, enlace text, recordada timestamptz, creada timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.reunion_es_admin() then
    raise exception using errcode = '42501', message = 'no_autorizado';
  end if;
  return query select x.id, x.nombre, x.salon, x.correo, x.telefono, x.plan, x.meses, x.medio, x.estado,
                      x.vence, x.enlace, x.recordada, x.creada
               from reunion.altas x
               where x.estado <> 'cancelada' or x.creada > now() - interval '60 days'
               order by x.creada desc;
end;
$$;

create or replace function public.turnos_admin_estado(p_id uuid, p_estado text, p_enlace text default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.reunion_es_admin() then
    raise exception using errcode = '42501', message = 'no_autorizado';
  end if;
  update reunion.altas
     set estado = p_estado,
         enlace = coalesce(nullif(btrim(p_enlace), ''), enlace)
   where id = p_id;
exception when check_violation then
  raise exception using errcode = 'P0001', message = 'datos_invalidos';
end;
$$;

-- ─── Aviso al script ─────────────────────────────────────────────────────────
create or replace function reunion.avisar_script_clientes()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  i reunion.integracion;
  aj reunion.clientes_ajustes;
  v_tipo text;
  v_datos jsonb;
begin
  select * into i from reunion.integracion limit 1;
  if i.script_url is null then return new; end if;
  select * into aj from reunion.clientes_ajustes limit 1;

  if tg_table_name = 'consultas' then
    v_tipo := 'consulta';
    v_datos := jsonb_build_object('id', new.id, 'nombre', new.nombre, 'local', new.local, 'correo', new.correo,
                                  'telefono', new.telefono, 'consulta', new.consulta, 'origen', new.origen);
  else
    if tg_op = 'INSERT' then v_tipo := 'alta';
    elsif new.estado is distinct from old.estado and new.estado in ('pagada', 'activa', 'cancelada') then v_tipo := new.estado;
    else return new;
    end if;
    v_datos := jsonb_build_object('id', new.id, 'nombre', new.nombre, 'salon', new.salon, 'correo', new.correo,
                                  'telefono', new.telefono, 'plan', new.plan, 'meses', new.meses, 'medio', new.medio,
                                  'vence', new.vence, 'enlace', new.enlace, 'dias_armado', aj.dias_armado);
  end if;

  perform net.http_post(
    url := i.script_url,
    body := jsonb_build_object('secreto', i.secreto, 'tipo', v_tipo, 'cliente', v_datos),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 10000);
  return new;
end;
$$;
revoke all on function reunion.avisar_script_clientes() from public;

drop trigger if exists consultas_avisar on reunion.consultas;
create trigger consultas_avisar after insert on reunion.consultas
  for each row execute function reunion.avisar_script_clientes();

drop trigger if exists altas_avisar on reunion.altas;
create trigger altas_avisar after insert or update of estado on reunion.altas
  for each row execute function reunion.avisar_script_clientes();

-- ─── Recordatorios: el script pregunta cada hora ─────────────────────────────
-- Devuelve las altas sin pagar a las que les falta un día o menos para vencer, una sola vez cada una.
create or replace function public.turnos_para_recordar(p_secreto text)
returns setof jsonb
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_secreto is null or length(p_secreto) < 32
     or not exists (select 1 from reunion.integracion where secreto = p_secreto) then
    raise exception using errcode = '42501', message = 'no_autorizado';
  end if;
  return query
    with u as (
      update reunion.altas x set recordada = now()
       where x.estado = 'pendiente_pago' and x.recordada is null and x.vence > now() and x.vence - interval '24 hours' <= now()
      returning x.*)
    select jsonb_build_object('id', u.id, 'nombre', u.nombre, 'salon', u.salon, 'correo', u.correo,
                              'telefono', u.telefono, 'plan', u.plan, 'meses', u.meses, 'medio', u.medio,
                              'vence', u.vence)
    from u;
end;
$$;

-- ─── Permisos ────────────────────────────────────────────────────────────────
revoke all on reunion.clientes_ajustes, reunion.consultas, reunion.altas from public;
revoke execute on function
  public.turnos_consultar(text, text, text, text, text, text),
  public.turnos_alta(text, text, text, text, int, text, text),
  public.turnos_admin_altas(),
  public.turnos_admin_estado(uuid, text, text),
  public.turnos_para_recordar(text)
from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on reunion.clientes_ajustes, reunion.consultas, reunion.altas from anon, authenticated';
    execute 'revoke execute on function reunion.avisar_script_clientes() from anon, authenticated';
    execute 'grant execute on function public.turnos_consultar(text, text, text, text, text, text) to anon, authenticated';
    execute 'grant execute on function public.turnos_alta(text, text, text, text, int, text, text) to anon, authenticated';
    execute 'grant execute on function public.turnos_admin_altas(), public.turnos_admin_estado(uuid, text, text) to authenticated';
    -- El script llama con la clave pública; lo que lo autoriza es el secreto
    execute 'grant execute on function public.turnos_para_recordar(text) to anon';
  end if;
end $$;
