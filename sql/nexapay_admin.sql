-- =============================================================================
--  NexaPay · Console d'administration (admin.html) · script SQL
--  NexaPay · Admin console (admin.html) · SQL script
--
--  Où l'exécuter / where to run it:
--    Supabase → SQL Editor → New query → coller ce fichier → Run.
--  Ré-exécutable sans risque (idempotent) / safe to run more than once.
--  Depuis le 17/12/2026, exécutez ENSUITE sql/nexapay_admin_v2_simple.sql : connexion
--  par e-mail + code d'accès, sans application d'authentification (demande de l'équipe).
--  Since 2026-12-17, run sql/nexapay_admin_v2_simple.sql AFTER this one (simple sign-in).
--
--  Partie A  Console admin : schéma privé, admins, journal d'audit, fonctions.
--  Partie B  Durcissement des fonctions existantes (avertissements get_advisors).
--            Mêmes noms, mêmes paramètres, mêmes résultats : l'application
--            marchand (index.html) et pay.html ne voient aucune différence.
--  Partie C  Vérification : la dernière requête doit afficher "OK" partout.
--
--  Principes de sécurité
--   * Aucune clé service_role / aucun mot de passe dans le navigateur : la page
--     admin utilise la clé publique (anon) ; tout le contrôle est ici.
--   * Droits admin dans private.admins (schéma NON exposé par l'API).
--     Ne jamais ajouter "private" ni "nx_internal" dans
--     Settings → Data API → Exposed schemas.
--   * Chaque fonction admin exige : compte dans private.admins + connexion à
--     2 facteurs (auth.jwt()->>'aal' = 'aal2') + session encore ouverte +
--     moins de 15 minutes d'inactivité. Sinon : erreur, aucune donnée.
--   * Lecture seule par défaut. Suspendre / supprimer passent par des fonctions
--     séparées qui exigent un mot de confirmation et un motif.
--   * Toute consultation et toute action écrit une ligne dans
--     private.admin_audit, que personne ne peut modifier ni effacer.
--   * Numéros de téléphone masqués ; le numéro complet n'est rendu que par
--     admin_reveal_phone, qui est journalisée.
-- =============================================================================

begin;

-- =============================================================================
-- PARTIE A · CONSOLE ADMIN
-- =============================================================================

-- A1. Schéma privé (non exposé par l'API REST) --------------------------------
create schema if not exists private;
comment on schema private is
  'NexaPay admin: never add this schema to Settings > Data API > Exposed schemas.';
revoke all on schema private from public;
revoke all on schema private from anon;
-- "authenticated" may only reach private.admin_* through the public wrappers;
-- each private.admin_* function checks admin + aal2 itself.
grant usage on schema private to authenticated;
alter default privileges in schema private revoke execute on functions from public;

-- A2. Tables --------------------------------------------------------------------
create table if not exists private.admins (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now(),
  note     text
);
comment on table private.admins is 'NexaPay admins. Add a row by hand in the SQL Editor.';

create table if not exists private.admin_audit (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  admin_id    uuid not null,          -- no foreign key: the log must outlive the account
  admin_email text,
  session_id  uuid,
  action      text not null,          -- view.* / reveal.* / action.* / session.*
  merchant_id uuid,
  detail      jsonb not null default '{}'::jsonb
);
create index if not exists admin_audit_at_idx       on private.admin_audit (at desc);
create index if not exists admin_audit_merchant_idx on private.admin_audit (merchant_id, at desc);
create index if not exists admin_audit_action_idx   on private.admin_audit (action, at desc);

create table if not exists private.admin_sessions (
  session_id   uuid primary key,      -- = auth.sessions.id (JWT claim session_id)
  admin_id     uuid not null,
  started_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  closed_at    timestamptz
);

-- Defence in depth: RLS on, no policy, no grant. Only the SECURITY DEFINER
-- functions below (owned by postgres) read or write these tables.
alter table private.admins         enable row level security;
alter table private.admin_audit    enable row level security;
alter table private.admin_sessions enable row level security;
revoke all on private.admins, private.admin_audit, private.admin_sessions from public, anon, authenticated;
-- Explicit "nobody" policies: states the intent (and clears advisor 0008).
drop policy if exists "no direct access" on private.admins;
drop policy if exists "no direct access" on private.admin_audit;
drop policy if exists "no direct access" on private.admin_sessions;
create policy "no direct access" on private.admins         as restrictive for all to public using (false) with check (false);
create policy "no direct access" on private.admin_audit    as restrictive for all to public using (false) with check (false);
create policy "no direct access" on private.admin_sessions as restrictive for all to public using (false) with check (false);

-- A3. Journal en ajout seul / append-only audit log -----------------------------
create or replace function private.audit_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'private.admin_audit is append-only: rows cannot be changed or deleted'
    using errcode = '42501';
end;
$$;
drop trigger if exists admin_audit_no_change on private.admin_audit;
create trigger admin_audit_no_change
  before update or delete on private.admin_audit
  for each row execute function private.audit_append_only();
drop trigger if exists admin_audit_no_truncate on private.admin_audit;
create trigger admin_audit_no_truncate
  before truncate on private.admin_audit
  for each statement execute function private.audit_append_only();

-- A4. Fonctions de contrôle -------------------------------------------------------

-- Is the signed-in user listed in private.admins?
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.admins a where a.user_id = (select auth.uid()));
$$;

-- One line in the audit log (called only by the admin functions below).
create or replace function private.write_audit(p_action text, p_merchant uuid, p_detail jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_jwt jsonb := auth.jwt();
begin
  insert into private.admin_audit (admin_id, admin_email, session_id, action, merchant_id, detail)
  values (auth.uid(),
          v_jwt ->> 'email',
          case when coalesce(v_jwt ->> 'session_id', '') ~ '^[0-9a-fA-F-]{36}$' then (v_jwt ->> 'session_id')::uuid end,
          p_action, p_merchant, coalesce(p_detail, '{}'::jsonb));
end;
$$;

-- Gate called first by every admin function. Raises (= no data) unless:
--   1. signed in and listed in private.admins            (private.is_admin())
--   2. two-factor login done for this token              (auth.jwt()->>'aal' = 'aal2')
--   3. the session still exists and is aal2              (auth.sessions; signed-out tokens die at once)
--   4. less than 15 minutes since the last admin request (private.admin_sessions)
create or replace function private.assert_admin()
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid    uuid  := auth.uid();
  v_jwt    jsonb := auth.jwt();
  v_sid    uuid;
  v_seen   timestamptz;
  v_closed timestamptz;
begin
  if v_uid is null or not private.is_admin() then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if coalesce(v_jwt ->> 'aal', '') <> 'aal2' then
    raise exception 'MFA_REQUISE' using errcode = '42501';
  end if;
  if coalesce(v_jwt ->> 'session_id', '') !~ '^[0-9a-fA-F-]{36}$' then
    raise exception 'SESSION_INVALIDE' using errcode = '42501';
  end if;
  v_sid := (v_jwt ->> 'session_id')::uuid;
  if not exists (select 1 from auth.sessions s
                  where s.id = v_sid and s.user_id = v_uid and s.aal = 'aal2'
                    and (s.not_after is null or s.not_after > now())) then
    raise exception 'SESSION_INVALIDE' using errcode = '42501';
  end if;

  select s.last_seen_at, s.closed_at into v_seen, v_closed
    from private.admin_sessions s where s.session_id = v_sid and s.admin_id = v_uid;
  if found then
    if v_closed is not null or v_seen < now() - interval '15 minutes' then
      raise exception 'SESSION_EXPIREE' using errcode = '42501';
    end if;
    update private.admin_sessions set last_seen_at = now() where session_id = v_sid;
  else
    insert into private.admin_sessions (session_id, admin_id) values (v_sid, v_uid)
      on conflict (session_id) do nothing;
    if found then
      perform private.write_audit('session.start', null, '{}'::jsonb);
    end if;
  end if;
  return v_uid;
end;
$$;

-- Masked phone: +213 ••• ••• 56 (the full number only via admin_reveal_phone).
create or replace function private.mask_phone(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p is null or btrim(p) = '' then null
    when length(p) <= 4 then '••••'
    when p like '213%' then '+213 ••• ••• ' || right(p, 2)
    else '+' || left(p, 2) || ' •••• ••• ' || right(p, 2)
  end;
$$;

-- One order as JSON for the admin screens (no pay-link code, phone masked).
create or replace function private.order_json(o public.orders, p_merchant_name text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id, 'merchant_id', o.merchant_id, 'merchant_name', p_merchant_name,
    'ref_no', o.ref_no, 'kind', o.kind, 'product_name', o.product_name, 'description', o.description,
    'quantity', o.quantity, 'unit', o.unit, 'amount', o.amount, 'status', o.status, 'method', o.method,
    'late', (o.kind = 'invoice' and o.status = 'pending' and o.due_at < now()),
    'created_at', o.created_at, 'resolved_at', o.resolved_at, 'due_at', o.due_at, 'expires_at', o.expires_at,
    'opened_at', o.opened_at, 'open_count', o.open_count,
    'customer_name', o.customer_name, 'phone_masked', private.mask_phone(o.customer_phone),
    'has_phone', o.customer_phone is not null and o.customer_phone <> '',
    'cancel_reason', o.cancel_reason, 'canceled_by', o.canceled_by, 'demo', o.demo);
$$;

-- A5. Fonctions de lecture (chacune écrit une ligne d'audit) ---------------------
-- Pattern: private.admin_x() SECURITY DEFINER does the work and the checks;
--          public.admin_x() SECURITY INVOKER is the only door, for "authenticated" only.

drop function if exists private.admin_whoami();
create function private.admin_whoami()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.assert_admin();
begin
  return jsonb_build_object(
    'user_id', v_uid,
    'email', auth.jwt() ->> 'email',
    'idle_minutes', 15,
    'server_now', now());
end;
$$;

-- Keeps the admin session alive while the page is used (no audit row: not a view).
drop function if exists private.admin_ping();
create function private.admin_ping()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_admin();
  return jsonb_build_object('ok', true, 'server_now', now());
end;
$$;

-- Logs the end of an admin session (sign-out button or 15-minute inactivity).
drop function if exists private.admin_end_session(text);
create function private.admin_end_session(p_reason text default 'manual')
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_jwt jsonb := auth.jwt();
  v_sid uuid;
begin
  if auth.uid() is null or not private.is_admin() then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if coalesce(v_jwt ->> 'aal', '') <> 'aal2' then
    raise exception 'MFA_REQUISE' using errcode = '42501';
  end if;
  if coalesce(v_jwt ->> 'session_id', '') ~ '^[0-9a-fA-F-]{36}$' then
    v_sid := (v_jwt ->> 'session_id')::uuid;
    update private.admin_sessions set closed_at = now()
     where session_id = v_sid and admin_id = auth.uid() and closed_at is null;
    if found then
      perform private.write_audit('session.end', null,
        jsonb_build_object('reason', case when p_reason in ('manual', 'idle') then p_reason else 'other' end));
    end if;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

drop function if exists private.admin_overview();
create function private.admin_overview()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v       jsonb;
  v_week0 timestamp := date_trunc('week', now() at time zone 'Africa/Algiers');
begin
  perform private.assert_admin();
  select jsonb_build_object(
    'generated_at', now(),
    'merchants', (select count(*) from public.profiles),
    'merchants_with_orders', (select count(distinct o.merchant_id) from public.orders o),
    'merchants_active_30d', (select count(distinct o.merchant_id) from public.orders o where o.created_at > now() - interval '30 days'),
    'merchants_suspended', (select count(*) from auth.users u join public.profiles p on p.id = u.id where u.banned_until > now()),
    'products', (select count(*) from public.products),
    'customers', (select count(*) from public.customers),
    'income_reports', (select count(*) from public.income_reports),
    'orders', (select jsonb_build_object(
        'total', count(*),
        'pending', count(*) filter (where o.status = 'pending'),
        'paid', count(*) filter (where o.status = 'paid'),
        'failed', count(*) filter (where o.status = 'failed'),
        'expired', count(*) filter (where o.status = 'expired'),
        'canceled', count(*) filter (where o.status = 'canceled'),
        'late', count(*) filter (where o.kind = 'invoice' and o.status = 'pending' and o.due_at < now()),
        'demo_seed', count(*) filter (where o.demo))
      from public.orders o),
    'amounts', (select jsonb_build_object(
        'paid', coalesce(sum(o.amount) filter (where o.status = 'paid'), 0),
        'paid_link', coalesce(sum(o.amount) filter (where o.status = 'paid' and o.method = 'card_simulation'), 0),
        'paid_declared', coalesce(sum(o.amount) filter (where o.status = 'paid' and o.method is distinct from 'card_simulation'), 0),
        'pending', coalesce(sum(o.amount) filter (where o.status = 'pending'), 0),
        'failed', coalesce(sum(o.amount) filter (where o.status = 'failed'), 0),
        'expired', coalesce(sum(o.amount) filter (where o.status = 'expired'), 0),
        'paid_demo_seed', coalesce(sum(o.amount) filter (where o.status = 'paid' and o.demo), 0))
      from public.orders o),
    'by_kind', (select coalesce(jsonb_object_agg(k.kind, k.n), '{}'::jsonb)
                  from (select o.kind, count(*) as n from public.orders o group by o.kind) k),
    'weeks', (select jsonb_agg(jsonb_build_object(
        'week', to_char(w, 'YYYY-MM-DD'),
        'signups', (select count(*) from auth.users u
                     where (u.created_at at time zone 'Africa/Algiers') >= w
                       and (u.created_at at time zone 'Africa/Algiers') <  w + interval '7 days'),
        'orders', (select count(*) from public.orders o
                    where (o.created_at at time zone 'Africa/Algiers') >= w
                      and (o.created_at at time zone 'Africa/Algiers') <  w + interval '7 days'),
        'paid_amount', (select coalesce(sum(o.amount), 0) from public.orders o
                         where o.status = 'paid'
                           and (coalesce(o.resolved_at, o.created_at) at time zone 'Africa/Algiers') >= w
                           and (coalesce(o.resolved_at, o.created_at) at time zone 'Africa/Algiers') <  w + interval '7 days'))
        order by w)
      from generate_series(v_week0 - interval '11 weeks', v_week0, interval '1 week') as w)
  ) into v;
  perform private.write_audit('view.overview', null, '{}'::jsonb);
  return v;
end;
$$;

drop function if exists private.admin_merchants(text, integer, integer);
create function private.admin_merchants(p_search text default null, p_limit integer default 50, p_offset integer default 0)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  q   text    := nullif(lower(btrim(coalesce(p_search, ''))), '');
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  off integer := greatest(coalesce(p_offset, 0), 0);
  v   jsonb;
begin
  perform private.assert_admin();
  with m as (
    select p.id, p.name, p.city, p.activity, p.business_type,
           u.email, u.created_at, u.last_sign_in_at,
           (u.banned_until is not null and u.banned_until > now()) as suspended,
           exists (select 1 from private.admins a where a.user_id = p.id) as is_admin
      from public.profiles p
      left join auth.users u on u.id = p.id
     where q is null
        or strpos(lower(concat_ws(' ', p.name, p.city, p.activity, u.email, p.id::text)), q) > 0
  ), page as (
    select m.* from m order by m.created_at desc nulls last limit lim offset off
  )
  select jsonb_build_object(
    'total', (select count(*) from m),
    'rows', coalesce((
      select jsonb_agg(to_jsonb(page) || jsonb_build_object(
               'n_products',  (select count(*) from public.products x where x.merchant_id = page.id),
               'n_customers', (select count(*) from public.customers x where x.merchant_id = page.id),
               'n_orders',    (select count(*) from public.orders x where x.merchant_id = page.id),
               'n_paid',      (select count(*) from public.orders x where x.merchant_id = page.id and x.status = 'paid'),
               'paid_amount', (select coalesce(sum(x.amount), 0) from public.orders x where x.merchant_id = page.id and x.status = 'paid'),
               'last_order_at', (select max(x.created_at) from public.orders x where x.merchant_id = page.id))
             order by page.created_at desc nulls last)
        from page), '[]'::jsonb)
  ) into v;
  perform private.write_audit('view.merchants', null,
    jsonb_build_object('search', left(coalesce(p_search, ''), 100), 'offset', off));
  return v;
end;
$$;

drop function if exists private.admin_merchant(uuid);
create function private.admin_merchant(p_merchant uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v      jsonb;
  v_name text;
begin
  perform private.assert_admin();
  select p.name into v_name from public.profiles p where p.id = p_merchant;
  if not found then
    perform private.write_audit('view.merchant', p_merchant, jsonb_build_object('found', false));
    return null;
  end if;
  select jsonb_build_object(
    'profile', (select to_jsonb(x) from (
        select p.id, p.name, p.city, p.activity, p.business_type, p.order_seq,
               u.email, u.created_at, u.last_sign_in_at, u.email_confirmed_at,
               (u.banned_until is not null and u.banned_until > now()) as suspended,
               case when u.banned_until > now() then u.banned_until end as banned_until,
               exists (select 1 from private.admins a where a.user_id = p.id) as is_admin
          from public.profiles p left join auth.users u on u.id = p.id
         where p.id = p_merchant) x),
    'products', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at) from (
        select id, name, price, unit, track_stock, stock, reserved, sold, alert_level, active, created_at
          from public.products where merchant_id = p_merchant) x), '[]'::jsonb),
    'customers', coalesce((select jsonb_agg(x order by x ->> 'created_at' desc) from (
        select jsonb_build_object('id', c.id, 'name', c.name, 'phone_masked', private.mask_phone(c.phone),
                 'has_phone', c.phone is not null and c.phone <> '', 'consent_at', c.consent_at, 'notes', c.notes,
                 'created_at', c.created_at, 'last_seen_at', c.last_seen_at) as x
          from public.customers c where c.merchant_id = p_merchant
         order by c.created_at desc limit 500) s), '[]'::jsonb),
    'orders', coalesce((select jsonb_agg(private.order_json(o, v_name) order by o.created_at desc)
        from (select x.id from public.orders x where x.merchant_id = p_merchant order by x.created_at desc limit 300) l
        join public.orders o on o.id = l.id), '[]'::jsonb),
    'orders_total', (select count(*) from public.orders where merchant_id = p_merchant),
    'orders_by_status', (select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb)
                           from (select status, count(*) as n from public.orders where merchant_id = p_merchant group by status) s),
    'paid_amount', (select coalesce(sum(amount), 0) from public.orders where merchant_id = p_merchant and status = 'paid'),
    'income_reports', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
        select r.id, r.created_at, r.months, r.consent_at, r.expires_at, r.revoked_at, r.open_count,
               r.snapshot -> 'score' ->> 'total' as score, r.snapshot ->> 'total' as total,
               r.snapshot ->> 'avg_month' as avg_month
          from public.income_reports r where r.merchant_id = p_merchant) x), '[]'::jsonb)
  ) into v;
  perform private.write_audit('view.merchant', p_merchant, jsonb_build_object('found', true));
  return v;
end;
$$;

drop function if exists private.admin_orders(text, date, date, uuid, text, integer, integer);
create function private.admin_orders(
  p_status   text    default null,   -- pending | paid | failed | canceled | expired | late
  p_from     date    default null,   -- creation date, Algiers time
  p_to       date    default null,
  p_merchant uuid    default null,
  p_search   text    default null,   -- reference, item, customer or shop name
  p_limit    integer default 100,
  p_offset   integer default 0)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  st  text    := nullif(lower(btrim(coalesce(p_status, ''))), '');
  q   text    := nullif(lower(btrim(coalesce(p_search, ''))), '');
  lim integer := least(greatest(coalesce(p_limit, 100), 1), 500);
  off integer := greatest(coalesce(p_offset, 0), 0);
  v   jsonb;
begin
  perform private.assert_admin();
  if st is not null and st not in ('pending', 'paid', 'failed', 'canceled', 'expired', 'late') then
    raise exception 'FILTRE_INVALIDE' using errcode = '22023';
  end if;
  with f as (
    select o, p.name as merchant_name
      from public.orders o
      left join public.profiles p on p.id = o.merchant_id
     where (p_merchant is null or o.merchant_id = p_merchant)
       and (p_from is null or (o.created_at at time zone 'Africa/Algiers')::date >= p_from)
       and (p_to   is null or (o.created_at at time zone 'Africa/Algiers')::date <= p_to)
       and (st is null
            or (st = 'late' and o.kind = 'invoice' and o.status = 'pending' and o.due_at < now())
            or (st <> 'late' and o.status = st))
       and (q is null or strpos(lower(concat_ws(' ', o.ref_no, o.product_name, o.customer_name, p.name)), q) > 0)
  )
  select jsonb_build_object(
    'total',  (select count(*) from f),
    'amount', (select coalesce(sum((f.o).amount), 0) from f),
    'paid_amount', (select coalesce(sum((f.o).amount), 0) from f where (f.o).status = 'paid'),
    'rows', coalesce((select jsonb_agg(private.order_json(page.o, page.merchant_name) order by (page.o).created_at desc)
                        from (select * from f order by (f.o).created_at desc limit lim offset off) page), '[]'::jsonb)
  ) into v;
  perform private.write_audit('view.orders', p_merchant, jsonb_build_object(
    'status', st, 'from', p_from, 'to', p_to, 'search', left(coalesce(p_search, ''), 100), 'offset', off));
  return v;
end;
$$;

drop function if exists private.admin_audit_log(text, uuid, integer, integer);
create function private.admin_audit_log(
  p_action   text    default null,   -- prefix: view | reveal | action | session
  p_merchant uuid    default null,
  p_limit    integer default 100,
  p_offset   integer default 0)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  a   text    := nullif(lower(btrim(coalesce(p_action, ''))), '');
  lim integer := least(greatest(coalesce(p_limit, 100), 1), 500);
  off integer := greatest(coalesce(p_offset, 0), 0);
  v   jsonb;
begin
  perform private.assert_admin();
  with f as (
    select l.*, p.name as merchant_name
      from private.admin_audit l
      left join public.profiles p on p.id = l.merchant_id
     where (a is null or l.action like a || '%')
       and (p_merchant is null or l.merchant_id = p_merchant)
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
               'id', page.id, 'at', page.at, 'admin_email', page.admin_email, 'action', page.action,
               'merchant_id', page.merchant_id, 'merchant_name', page.merchant_name, 'detail', page.detail)
             order by page.id desc)
        from (select * from f order by f.id desc limit lim offset off) page), '[]'::jsonb)
  ) into v;
  perform private.write_audit('view.audit', p_merchant, jsonb_build_object('action', a, 'offset', off));
  return v;
end;
$$;

-- Full phone number of one customer or one order, on purpose, and logged.
drop function if exists private.admin_reveal_phone(text, uuid);
create function private.admin_reveal_phone(p_source text, p_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_merchant uuid;
  v_phone    text;
begin
  perform private.assert_admin();
  if p_source = 'customer' then
    select c.merchant_id, c.phone into v_merchant, v_phone from public.customers c where c.id = p_id;
  elsif p_source = 'order' then
    select o.merchant_id, o.customer_phone into v_merchant, v_phone from public.orders o where o.id = p_id;
  else
    raise exception 'SOURCE_INVALIDE' using errcode = '22023';
  end if;
  perform private.write_audit('reveal.phone', v_merchant,
    jsonb_build_object('source', p_source, 'id', p_id, 'found', v_phone is not null));
  return jsonb_build_object('phone', v_phone);
end;
$$;

-- A6. Actions qui modifient des données (confirmation + motif + audit) ----------

-- Suspend: the merchant can no longer sign in, and every open session is revoked
-- (an access token already issued stays valid until it expires, 1 hour at most).
drop function if exists private.admin_suspend_merchant(uuid, text, text);
create function private.admin_suspend_merchant(p_merchant uuid, p_reason text, p_confirm text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_admin    uuid := private.assert_admin();
  v_until    timestamptz;
  n_sessions integer;
begin
  if p_confirm is distinct from 'SUSPENDRE' then
    raise exception 'CONFIRMATION_REQUISE' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'MOTIF_REQUIS' using errcode = '22023';
  end if;
  if p_merchant = v_admin or exists (select 1 from private.admins a where a.user_id = p_merchant) then
    raise exception 'CIBLE_ADMIN' using errcode = '42501';
  end if;
  update auth.users set banned_until = now() + interval '100 years', updated_at = now()
   where id = p_merchant
  returning banned_until into v_until;
  if not found then
    raise exception 'MARCHAND_INTROUVABLE' using errcode = 'P0002';
  end if;
  delete from auth.sessions where user_id = p_merchant;
  get diagnostics n_sessions = row_count;
  perform private.write_audit('action.suspend', p_merchant,
    jsonb_build_object('reason', left(btrim(p_reason), 500), 'sessions_revoked', n_sessions));
  return jsonb_build_object('ok', true, 'banned_until', v_until, 'sessions_revoked', n_sessions);
end;
$$;

drop function if exists private.admin_unsuspend_merchant(uuid, text, text);
create function private.admin_unsuspend_merchant(p_merchant uuid, p_reason text, p_confirm text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.assert_admin();
  if p_confirm is distinct from 'REACTIVER' then
    raise exception 'CONFIRMATION_REQUISE' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'MOTIF_REQUIS' using errcode = '22023';
  end if;
  update auth.users set banned_until = null, updated_at = now() where id = p_merchant;
  if not found then
    raise exception 'MARCHAND_INTROUVABLE' using errcode = 'P0002';
  end if;
  perform private.write_audit('action.unsuspend', p_merchant,
    jsonb_build_object('reason', left(btrim(p_reason), 500)));
  return jsonb_build_object('ok', true);
end;
$$;

-- Delete a merchant's business data (products, customers, orders, notifications,
-- income files). The account and the shop profile are kept.
drop function if exists private.admin_delete_merchant_data(uuid, text, text);
create function private.admin_delete_merchant_data(p_merchant uuid, p_reason text, p_confirm text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_admin     uuid := private.assert_admin();
  n_notifs    integer;
  n_reports   integer;
  n_orders    integer;
  n_customers integer;
  n_products  integer;
begin
  if p_confirm is distinct from 'SUPPRIMER' then
    raise exception 'CONFIRMATION_REQUISE' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'MOTIF_REQUIS' using errcode = '22023';
  end if;
  if p_merchant = v_admin or exists (select 1 from private.admins a where a.user_id = p_merchant) then
    raise exception 'CIBLE_ADMIN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_merchant) then
    raise exception 'MARCHAND_INTROUVABLE' using errcode = 'P0002';
  end if;
  delete from public.notifications  where merchant_id = p_merchant; get diagnostics n_notifs    = row_count;
  delete from public.income_reports where merchant_id = p_merchant; get diagnostics n_reports   = row_count;
  delete from public.orders         where merchant_id = p_merchant; get diagnostics n_orders    = row_count;
  delete from public.customers      where merchant_id = p_merchant; get diagnostics n_customers = row_count;
  delete from public.products       where merchant_id = p_merchant; get diagnostics n_products  = row_count;
  perform private.write_audit('action.delete_data', p_merchant, jsonb_build_object(
    'reason', left(btrim(p_reason), 500), 'orders', n_orders, 'customers', n_customers,
    'products', n_products, 'notifications', n_notifs, 'income_reports', n_reports));
  return jsonb_build_object('ok', true, 'orders', n_orders, 'customers', n_customers,
    'products', n_products, 'notifications', n_notifs, 'income_reports', n_reports);
end;
$$;

-- A7. Portes publiques (SECURITY INVOKER) : seules fonctions visibles par l'API --
create or replace function public.admin_whoami() returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select private.admin_whoami(); $$;
create or replace function public.admin_ping() returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select private.admin_ping(); $$;
create or replace function public.admin_end_session(p_reason text default 'manual') returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select private.admin_end_session(p_reason); $$;
create or replace function public.admin_overview() returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select private.admin_overview(); $$;
create or replace function public.admin_merchants(p_search text default null, p_limit integer default 50, p_offset integer default 0) returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select private.admin_merchants(p_search, p_limit, p_offset); $$;
create or replace function public.admin_merchant(p_merchant uuid) returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select private.admin_merchant(p_merchant); $$;
create or replace function public.admin_orders(p_status text default null, p_from date default null, p_to date default null,
    p_merchant uuid default null, p_search text default null, p_limit integer default 100, p_offset integer default 0) returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select private.admin_orders(p_status, p_from, p_to, p_merchant, p_search, p_limit, p_offset); $$;
create or replace function public.admin_audit_log(p_action text default null, p_merchant uuid default null,
    p_limit integer default 100, p_offset integer default 0) returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select private.admin_audit_log(p_action, p_merchant, p_limit, p_offset); $$;
create or replace function public.admin_reveal_phone(p_source text, p_id uuid) returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select private.admin_reveal_phone(p_source, p_id); $$;
create or replace function public.admin_suspend_merchant(p_merchant uuid, p_reason text, p_confirm text) returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select private.admin_suspend_merchant(p_merchant, p_reason, p_confirm); $$;
create or replace function public.admin_unsuspend_merchant(p_merchant uuid, p_reason text, p_confirm text) returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select private.admin_unsuspend_merchant(p_merchant, p_reason, p_confirm); $$;
create or replace function public.admin_delete_merchant_data(p_merchant uuid, p_reason text, p_confirm text) returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select private.admin_delete_merchant_data(p_merchant, p_reason, p_confirm); $$;

-- A8. Droits : personne d'autre que "authenticated" ; jamais "anon" -------------
do $$
declare
  f record;
begin
  -- internal helpers: nobody but their owner
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and p.proname not like 'admin\_%'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
  -- private.admin_* and public.admin_*: authenticated only (the checks are inside)
  for f in
    select p.oid::regprocedure as sig
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('private', 'public') and p.proname like 'admin\_%'
  loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end;
$$;


-- =============================================================================
-- PARTIE B · DURCISSEMENT DES FONCTIONS EXISTANTES (get_advisors)
--
-- get_advisors signalait les fonctions SECURITY DEFINER de "public" appelables
-- par anon / authenticated. Correction sans rien changer pour les pages :
--   1. fonctions déclencheur et anciennes fonctions inutilisées : EXECUTE retiré ;
--   2. fonctions utilisées par index.html et pay.html : leur code part dans le
--      schéma non exposé "nx_internal" ; une porte publique SECURITY INVOKER du
--      même nom, mêmes paramètres et même résultat appelle ce code. Les droits
--      d'appel restent exactement ceux d'avant.
-- =============================================================================

-- B1. Trigger functions: a trigger does not need EXECUTE for its caller.
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.set_ref_no()      from public, anon, authenticated;

-- B2. Legacy v1 functions (table payment_requests): no page calls them any more.
revoke all on function public.get_payment(text)                        from public, anon, authenticated;
revoke all on function public.simulate_payment(text, text, text, text) from public, anon, authenticated;

-- B3. Functions used by the pages: move the code out of the API schema.
create schema if not exists nx_internal;
comment on schema nx_internal is
  'NexaPay: code of the public RPCs. Never add this schema to Settings > Data API > Exposed schemas.';
revoke all on schema nx_internal from public;
grant usage on schema nx_internal to anon, authenticated, service_role;
alter default privileges in schema nx_internal revoke execute on functions from public;

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef
       and p.proname in ('get_order', 'submit_payment', 'get_income_report', 'create_income_report',
                         'expire_due_orders', 'income_preview', 'mark_order_paid', 'restock',
                         'revoke_income_report', 'wipe_my_data')
  loop
    if exists (select 1 from pg_proc p2 join pg_namespace n2 on n2.oid = p2.pronamespace
                where n2.nspname = 'nx_internal' and p2.proname = f.proname) then
      raise exception 'nx_internal.% already exists: check it before running this part again', f.proname;
    end if;
    -- moves the function with its code, owner, SECURITY DEFINER, search_path and grants
    execute format('alter function %s set schema nx_internal', f.sig);
  end loop;
end;
$$;

-- Public doors, same names / parameters / defaults / results as before.
create or replace function public.get_order(p_code text, p_track boolean default true) returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select nx_internal.get_order(p_code, p_track); $$;
create or replace function public.submit_payment(p_code text, p_action text, p_name text, p_phone text default null,
    p_consent boolean default false, p_reason text default null) returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select nx_internal.submit_payment(p_code, p_action, p_name, p_phone, p_consent, p_reason); $$;
create or replace function public.get_income_report(p_code text) returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select nx_internal.get_income_report(p_code); $$;
create or replace function public.create_income_report(p_months integer, p_consent boolean) returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select nx_internal.create_income_report(p_months, p_consent); $$;
create or replace function public.expire_due_orders() returns integer
  language sql volatile security invoker set search_path = ''
  as $$ select nx_internal.expire_due_orders(); $$;
create or replace function public.income_preview(p_months integer default 12) returns jsonb
  language sql stable security invoker set search_path = ''
  as $$ select nx_internal.income_preview(p_months); $$;
create or replace function public.mark_order_paid(p_order_id uuid, p_method text) returns public.orders
  language sql volatile security invoker set search_path = ''
  as $$ select * from nx_internal.mark_order_paid(p_order_id, p_method); $$;
create or replace function public.restock(p_product_id uuid, p_qty integer) returns public.products
  language sql volatile security invoker set search_path = ''
  as $$ select * from nx_internal.restock(p_product_id, p_qty); $$;
create or replace function public.revoke_income_report(p_id uuid) returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select nx_internal.revoke_income_report(p_id); $$;
create or replace function public.wipe_my_data() returns jsonb
  language sql volatile security invoker set search_path = ''
  as $$ select nx_internal.wipe_my_data(); $$;

-- Same callers as before: customers' page (anon) and merchants (authenticated).
do $$
declare
  f record;
  pub text[] := array['get_order', 'submit_payment', 'get_income_report'];
begin
  for f in
    select p.oid::regprocedure as sig, p.proname, n.nspname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'nx_internal')
       and p.proname in ('get_order', 'submit_payment', 'get_income_report', 'create_income_report',
                         'expire_due_orders', 'income_preview', 'mark_order_paid', 'restock',
                         'revoke_income_report', 'wipe_my_data')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
    if f.proname = any (pub) then
      execute format('grant execute on function %s to anon', f.sig);
    end if;
  end loop;
end;
$$;

notify pgrst, 'reload schema';

commit;


-- =============================================================================
-- PARTIE C · VÉRIFICATION (lecture seule) : chaque ligne doit afficher OK
-- =============================================================================
select check_name, case when ok then 'OK' else 'A CORRIGER / TO FIX' end as result
from (
  select 'anon ne peut appeler aucune fonction admin' as check_name,
         not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname in ('public', 'private') and p.proname like 'admin\_%'
                        and has_function_privilege('anon', p.oid, 'execute')) as ok
  union all
  select 'aucune table privée lisible par anon / authenticated',
         not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                      where n.nspname = 'private' and c.relkind = 'r'
                        and (has_table_privilege('anon', c.oid, 'select, insert, update, delete')
                          or has_table_privilege('authenticated', c.oid, 'select, insert, update, delete')))
  union all
  select 'aucune fonction SECURITY DEFINER de public appelable par anon / authenticated',
         not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname = 'public' and p.prosecdef
                        and (has_function_privilege('anon', p.oid, 'execute')
                          or has_function_privilege('authenticated', p.oid, 'execute')))
  union all
  select 'journal d''audit en ajout seul (déclencheurs présents)',
         (select count(*) = 2 from pg_trigger where tgrelid = 'private.admin_audit'::regclass and not tgisinternal)
) checks;

-- =============================================================================
-- ANNULER / UNDO (seulement si besoin, à exécuter séparément) :
--
-- Partie B, remettre les fonctions comme avant :
--   begin;
--   drop function public.get_order(text, boolean);            alter function nx_internal.get_order(text, boolean) set schema public;
--   drop function public.submit_payment(text, text, text, text, boolean, text);
--                                                             alter function nx_internal.submit_payment(text, text, text, text, boolean, text) set schema public;
--   drop function public.get_income_report(text);             alter function nx_internal.get_income_report(text) set schema public;
--   drop function public.create_income_report(integer, boolean); alter function nx_internal.create_income_report(integer, boolean) set schema public;
--   drop function public.expire_due_orders();                 alter function nx_internal.expire_due_orders() set schema public;
--   drop function public.income_preview(integer);             alter function nx_internal.income_preview(integer) set schema public;
--   drop function public.mark_order_paid(uuid, text);         alter function nx_internal.mark_order_paid(uuid, text) set schema public;
--   drop function public.restock(uuid, integer);              alter function nx_internal.restock(uuid, integer) set schema public;
--   drop function public.revoke_income_report(uuid);          alter function nx_internal.revoke_income_report(uuid) set schema public;
--   drop function public.wipe_my_data();                      alter function nx_internal.wipe_my_data() set schema public;
--   notify pgrst, 'reload schema';
--   commit;
--
-- Partie A, retirer la console admin (le journal d'audit est supprimé aussi) :
--   drop function if exists public.admin_whoami(), public.admin_ping(), public.admin_end_session(text),
--     public.admin_overview(), public.admin_merchants(text, integer, integer), public.admin_merchant(uuid),
--     public.admin_orders(text, date, date, uuid, text, integer, integer),
--     public.admin_audit_log(text, uuid, integer, integer), public.admin_reveal_phone(text, uuid),
--     public.admin_suspend_merchant(uuid, text, text), public.admin_unsuspend_merchant(uuid, text, text),
--     public.admin_delete_merchant_data(uuid, text, text);
--   drop schema private cascade;
-- =============================================================================
