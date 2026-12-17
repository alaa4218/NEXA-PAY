-- =============================================================================
--  NexaPay · Console d'administration v2 : connexion simple
--  NexaPay · Admin console v2: simple sign-in
--
--  À exécuter APRÈS sql/nexapay_admin.sql (qui crée le schéma privé, les
--  admins, le journal et les fonctions). Ré-exécutable sans risque.
--  Run AFTER sql/nexapay_admin.sql. Safe to run more than once.
--    Supabase → SQL Editor → New query → coller ce fichier → Run.
--
--  Ce qui change (demande de l'équipe, 17/12/2026) :
--   * Plus d'application d'authentification (Google Authenticator) : un
--     e-mail et un code d'accès (le mot de passe du compte) suffisent.
--   * Plus de déconnexion automatique après 15 minutes sans activité.
--   * Numéros de téléphone affichés en entier dans la console.
--
--  Ce qui ne change pas :
--   * Seuls les comptes listés dans private.admins (schéma non exposé)
--     obtiennent des données ; un marchand ou un visiteur n'obtient rien.
--   * Une session fermée (« Se déconnecter ») ne donne plus accès, tout de suite.
--   * Aucune clé service_role dans le navigateur ; tout se contrôle ici.
--   * Chaque consultation et chaque action est écrite dans private.admin_audit,
--     que personne ne peut modifier ni effacer.
--   * Suspendre / supprimer demandent toujours un motif et un mot de confirmation.
-- =============================================================================

begin;

-- Gate called first by every admin function. Raises (= no data) unless:
--   1. signed in and listed in private.admins   (private.is_admin())
--   2. the session still exists                 (auth.sessions; a signed-out token stops at once)
create or replace function private.assert_admin()
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid  := auth.uid();
  v_jwt jsonb := auth.jwt();
  v_sid uuid;
begin
  if v_uid is null or not private.is_admin() then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if coalesce(v_jwt ->> 'session_id', '') !~ '^[0-9a-fA-F-]{36}$' then
    raise exception 'SESSION_INVALIDE' using errcode = '42501';
  end if;
  v_sid := (v_jwt ->> 'session_id')::uuid;
  if not exists (select 1 from auth.sessions s
                  where s.id = v_sid and s.user_id = v_uid
                    and (s.not_after is null or s.not_after > now())) then
    raise exception 'SESSION_INVALIDE' using errcode = '42501';
  end if;
  -- one "session.start" line in the audit log per session; no time limit any more
  update private.admin_sessions set last_seen_at = now() where session_id = v_sid and admin_id = v_uid;
  if not found then
    insert into private.admin_sessions (session_id, admin_id) values (v_sid, v_uid)
      on conflict (session_id) do nothing;
    if found then
      perform private.write_audit('session.start', null, '{}'::jsonb);
    end if;
  end if;
  return v_uid;
end;
$$;

-- "Se déconnecter": logged in the audit (no two-factor check any more).
create or replace function private.admin_end_session(p_reason text default 'manual')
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
  if coalesce(v_jwt ->> 'session_id', '') ~ '^[0-9a-fA-F-]{36}$' then
    v_sid := (v_jwt ->> 'session_id')::uuid;
    update private.admin_sessions set closed_at = now()
     where session_id = v_sid and admin_id = auth.uid() and closed_at is null;
    if found then
      perform private.write_audit('session.end', null,
        jsonb_build_object('reason', case when p_reason = 'manual' then p_reason else 'other' end));
    end if;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function private.admin_whoami()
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
    'idle_minutes', null,          -- no automatic sign-out
    'server_now', now());
end;
$$;

-- One order as JSON for the admin screens: the phone in full ("phone"), the masked one kept for older pages.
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
    'customer_name', o.customer_name, 'phone', o.customer_phone, 'phone_masked', private.mask_phone(o.customer_phone),
    'has_phone', o.customer_phone is not null and o.customer_phone <> '',
    'cancel_reason', o.cancel_reason, 'canceled_by', o.canceled_by, 'demo', o.demo);
$$;

-- One merchant in full: profile, products, customers (phone in full), orders, income files.
create or replace function private.admin_merchant(p_merchant uuid)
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
        select jsonb_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'phone_masked', private.mask_phone(c.phone),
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

notify pgrst, 'reload schema';

commit;

-- =============================================================================
-- Vérification (lecture seule) : chaque ligne doit afficher OK
-- =============================================================================
select check_name, case when ok then 'OK' else 'A CORRIGER / TO FIX' end as result
from (
  select 'plus de double authentification exigée' as check_name,
         position('aal2' in pg_get_functiondef('private.assert_admin()'::regprocedure)) = 0 as ok
  union all
  select 'plus de limite de 15 minutes',
         position('15 minutes' in pg_get_functiondef('private.assert_admin()'::regprocedure)) = 0
  union all
  select 'anon ne peut appeler aucune fonction admin',
         not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                      where n.nspname in ('public', 'private') and p.proname like 'admin\_%'
                        and has_function_privilege('anon', p.oid, 'execute'))
  union all
  select 'aucune table privée lisible par anon / authenticated',
         not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                      where n.nspname = 'private' and c.relkind = 'r'
                        and (has_table_privilege('anon', c.oid, 'select, insert, update, delete')
                          or has_table_privilege('authenticated', c.oid, 'select, insert, update, delete')))
  union all
  select 'journal d''audit en ajout seul (déclencheurs présents)',
         (select count(*) = 2 from pg_trigger where tgrelid = 'private.admin_audit'::regclass and not tgisinternal)
) checks;

-- =============================================================================
-- Donner l'accès à un membre de l'équipe / give a teammate access
--   1. La personne crée un compte dans l'application NexaPay (e-mail + mot de passe).
--   2. Ici, remplacez l'e-mail puis exécutez :
--        insert into private.admins (user_id, note)
--        select id, 'Équipe' from auth.users where email = 'votre-email@exemple.com'
--        on conflict do nothing;
--   3. Elle ouvre admin.html et se connecte avec son e-mail et son mot de passe.
--
-- Changer le code d'accès d'un compte / change an account's access code
--   (le nouveau code remplace l'ancien ; choisissez-en un long)
--        update auth.users set encrypted_password = extensions.crypt('NOUVEAU-CODE', extensions.gen_salt('bf')),
--               updated_at = now()
--         where email = 'votre-email@exemple.com';
--
-- Retirer l'accès / remove access
--        delete from private.admins where user_id = (select id from auth.users where email = 'votre-email@exemple.com');
--
-- Revenir à la double authentification : ré-exécuter sql/nexapay_admin.sql.
-- =============================================================================
