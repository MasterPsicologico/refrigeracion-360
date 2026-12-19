import {db} from './db.js';
let ready;
export async function ensureRentalSchema(){
 if(ready)return ready;
 ready=(async()=>{
  const sql=db();
  await sql.begin(async tx=>{
   await tx`select pg_advisory_xact_lock(36020261215)`;
   await tx`create table if not exists rental_businesses(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    name text not null,
    access_code text not null unique default lpad((floor(random()*1000000))::int::text,6,'0'),
    is_default boolean not null default false,
    active boolean not null default true,
    created_by uuid references users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check(access_code ~ '^[0-9]{6}$')
   )`;
   await tx`alter table rental_businesses add column if not exists owner_delivery_enabled boolean not null default false`;
   await tx`alter table rental_business_members add column if not exists delivery_available boolean not null default true`;
   await tx`create index if not exists rental_businesses_org on rental_businesses(organization_id,active,is_default)`;
   await tx`alter table users add column if not exists whatsapp_phone_e164 text`;
   await tx`alter table users add column if not exists whatsapp_notifications_enabled boolean not null default false`;
   await tx`alter table users add column if not exists whatsapp_consent_at timestamptz`;
   await tx`create table if not exists rental_business_members(
    id uuid primary key default gen_random_uuid(),
    rental_business_id uuid not null references rental_businesses(id) on delete cascade,
    organization_id uuid not null references organizations(id) on delete cascade,
    user_id uuid not null references users(id) on delete cascade,
    role text not null check(role in ('admin','worker')),
    active boolean not null default true,
    joined_at timestamptz not null default now(),
    unique(rental_business_id,user_id)
   )`;
   await tx`create index if not exists rental_business_members_user on rental_business_members(user_id,active)`;
   await tx`create table if not exists rental_business_join_attempts(
    id bigserial primary key,user_id uuid not null references users(id) on delete cascade,
    attempted_at timestamptz not null default now()
   )`;
   await tx`create index if not exists rental_business_join_attempts_user_time on rental_business_join_attempts(user_id,attempted_at desc)`;
   await tx`create table if not exists rental_machines(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    asset_code text not null,brand text not null default '',model text not null default '',serial_number text,
    status text not null default 'available' check(status in ('available','assigned','rented','maintenance','inactive')),
    location text not null default '',cumulative_rental_hours integer not null default 0 check(cumulative_rental_hours>=0),
    last_maintenance_at date,notes text not null default '',created_at timestamptz not null default now(),updated_at timestamptz not null default now()
   )`;
   await tx`alter table rental_machines add column if not exists rental_business_id uuid references rental_businesses(id) on delete cascade`;
   await tx`alter table rental_machines add column if not exists archived_at timestamptz`;
   await tx`alter table rental_machines add column if not exists next_maintenance_at date`;
   await tx`create index if not exists rental_machines_active_inventory on rental_machines(rental_business_id,asset_code) where archived_at is null`;
   await tx`create table if not exists rental_settings(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    rental_business_id uuid references rental_businesses(id) on delete cascade,
    hourly_rate numeric(14,2) not null default 3000 check(hourly_rate>=0),
    minimum_hours integer not null default 4 check(minimum_hours between 1 and 720),
    delivery_fee numeric(14,2) not null default 0 check(delivery_fee>=0),
    currency text not null default 'COP',updated_at timestamptz not null default now()
   )`;
   await tx`alter table rental_settings add column if not exists id uuid default gen_random_uuid()`;
   await tx`alter table rental_settings add column if not exists rental_business_id uuid references rental_businesses(id) on delete cascade`;
   await tx`alter table rental_settings alter column id set not null`;
   await tx`alter table rental_settings drop constraint if exists rental_settings_pkey`;
   await tx`alter table rental_settings add constraint rental_settings_pkey primary key(id)`;
   await tx`create table if not exists rental_orders(
    id uuid primary key default gen_random_uuid(),organization_id uuid not null references organizations(id) on delete cascade,
    customer_name text not null,phone text not null,address text not null,city text not null default '',
    hours integer not null check(hours between 1 and 720),amount numeric(14,2) not null check(amount>0),
    delivery_fee numeric(14,2) not null default 0,payment_status text not null default 'pending' check(payment_status in ('pending','paid','refunded')),
    status text not null default 'received' check(status in ('received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived','delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived','collected','inspected','available','cancelled')),
    machine_id uuid references rental_machines(id) on delete set null,
    delivery_worker_id uuid references users(id) on delete set null,pickup_worker_id uuid references users(id) on delete set null,
    start_at timestamptz,delivered_at timestamptz,pickup_at timestamptz,collected_at timestamptz,
    notes text not null default '',created_by uuid references users(id) on delete set null,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
   )`;
   await tx`alter table rental_orders add column if not exists rental_business_id uuid references rental_businesses(id) on delete cascade`;
   await tx`alter table rental_orders add column if not exists duration_mode text not null default 'fixed'`;
   await tx`alter table rental_orders add column if not exists payment_method text`;
   await tx`alter table rental_orders add column if not exists paid_at timestamptz`;
   await tx`alter table rental_orders add column if not exists payment_confirmed_by uuid references users(id) on delete set null`;
    await tx`alter table rental_orders drop constraint if exists rental_orders_status_check`
    await tx`alter table rental_orders add constraint rental_orders_status_check check(status in ('received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived','delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived','collected','inspected','available','cancelled'))`
    await tx`alter table rental_orders add column if not exists manager_acknowledged_at timestamptz`
    await tx`alter table rental_orders add column if not exists pickup_reminder_15m_sent_at timestamptz`
    await tx`alter table rental_orders add column if not exists pickup_reminder_due_sent_at timestamptz`
    await tx`alter table rental_orders add column if not exists pickup_reminder_15m_acknowledged_at timestamptz`
    await tx`alter table rental_orders add column if not exists pickup_reminder_due_acknowledged_at timestamptz`
   await tx`alter table rental_orders drop constraint if exists rental_orders_duration_mode_check`;
   await tx`alter table rental_orders add constraint rental_orders_duration_mode_check check(duration_mode in ('fixed','open_ended'))`;
   await tx`create table if not exists rental_customers(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    rental_business_id uuid not null references rental_businesses(id) on delete cascade,
    full_name text not null,
    phone text not null,
    address text not null default '',
    city text not null default '',
    first_rental_at timestamptz,
    last_rental_at timestamptz,
    rental_count integer not null default 0 check(rental_count>=0),
    frequency text not null default 'unknown' check(frequency in ('daily','weekly','monthly','occasional','unknown')),
    followup_at timestamptz,
    notes text not null default '',
    balance numeric(14,2) not null default 0,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique(rental_business_id,phone)
   )`;

   await tx`alter table rental_customers add column if not exists whatsapp_opt_in boolean not null default false`;
   await tx`alter table rental_customers add column if not exists whatsapp_consent_at timestamptz`;
   await tx`alter table rental_orders add column if not exists customer_id uuid references rental_customers(id) on delete set null`;
   await tx`insert into rental_customers(organization_id,rental_business_id,full_name,phone,address,city,first_rental_at,last_rental_at,rental_count)
    select r.organization_id,r.rental_business_id,max(r.customer_name),r.phone,max(r.address),max(r.city),min(r.created_at),max(r.created_at),count(*)::int
    from rental_orders r where r.rental_business_id is not null and coalesce(r.phone,'')<>''
    group by r.organization_id,r.rental_business_id,r.phone
    on conflict(rental_business_id,phone) do nothing`;
   await tx`update rental_orders r set customer_id=c.id from rental_customers c
    where r.customer_id is null and c.rental_business_id=r.rental_business_id and c.phone=r.phone`;
   await tx`alter table rental_orders add column if not exists worker_assignment_status text not null default 'pending'`;
   await tx`alter table rental_orders drop constraint if exists rental_orders_worker_assignment_status_check`;
   await tx`alter table rental_orders add constraint rental_orders_worker_assignment_status_check check(worker_assignment_status in ('pending','assigned'))`;
   await tx`alter table rental_orders add column if not exists worker_assignment_pending_at timestamptz`;
   await tx`alter table rental_orders add column if not exists estimated_delivery_at timestamptz`;
   await tx`update rental_orders set worker_assignment_status=case when delivery_worker_id is null then 'pending' else 'assigned' end where worker_assignment_status is distinct from case when delivery_worker_id is null then 'pending' else 'assigned' end`;
   await tx`create index if not exists rental_orders_worker_queue on rental_orders(rental_business_id,worker_assignment_pending_at,created_at) where delivery_worker_id is null and status in ('confirmed','washer_assigned','preparing')`;
   await tx`alter table rental_orders add column if not exists order_source text not null default 'private'`;
   await tx`alter table rental_orders drop constraint if exists rental_orders_order_source_check`;
   await tx`alter table rental_orders add constraint rental_orders_order_source_check check(order_source in ('private','network'))`;
   await tx`alter table rental_businesses add column if not exists network_enabled boolean not null default false`;
   await tx`alter table rental_businesses add column if not exists network_zones text[] not null default '{}'::text[]`;
   await tx`alter table rental_businesses add column if not exists network_capacity integer not null default 0 check(network_capacity>=0)`;
   await tx`alter table rental_machines add column if not exists network_enabled boolean not null default false`;
   await tx`create index if not exists rental_customers_business_name on rental_customers(rental_business_id,full_name)`;
   await tx`create index if not exists rental_customers_followup on rental_customers(rental_business_id,followup_at) where followup_at is not null`;
   await tx`create index if not exists rental_orders_customer on rental_orders(rental_business_id,customer_id,created_at desc)`;
   await tx`create table if not exists rental_order_events(
    id bigserial primary key,organization_id uuid not null references organizations(id) on delete cascade,
    rental_order_id uuid not null references rental_orders(id) on delete cascade,actor_id uuid references users(id) on delete set null,
    event_type text not null,from_status text,to_status text,details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now()
   )`;
   await tx`alter table rental_order_events add column if not exists rental_business_id uuid references rental_businesses(id) on delete cascade`;
   await tx`insert into rental_businesses(organization_id,name,is_default)
    select o.id,'LavaExpress',true from organizations o
    where not exists(select 1 from rental_businesses b where b.organization_id=o.id)`;
   await tx`update rental_machines m set rental_business_id=b.id from rental_businesses b where m.organization_id=b.organization_id and m.rental_business_id is null and b.is_default=true`;
   await tx`update rental_orders r set rental_business_id=b.id from rental_businesses b where r.organization_id=b.organization_id and r.rental_business_id is null and b.is_default=true`;
   await tx`update rental_order_events e set rental_business_id=r.rental_business_id from rental_orders r where e.rental_order_id=r.id and e.rental_business_id is null`;
   await tx`update rental_settings s set rental_business_id=b.id from rental_businesses b where s.organization_id=b.organization_id and s.rental_business_id is null and b.is_default=true`;
   await tx`insert into rental_settings(organization_id,rental_business_id)
    select b.organization_id,b.id from rental_businesses b
    where not exists(select 1 from rental_settings s where s.rental_business_id=b.id)`;
   await tx`create unique index if not exists rental_settings_business_unique on rental_settings(rental_business_id)`;
   await tx`alter table rental_machines drop constraint if exists rental_machines_organization_id_asset_code_key`;
   await tx`alter table rental_machines alter column rental_business_id set not null`;
   await tx`alter table rental_orders alter column rental_business_id set not null`;
   await tx`alter table rental_order_events alter column rental_business_id set not null`;
   await tx`alter table rental_settings alter column rental_business_id set not null`;
   await tx`create unique index if not exists rental_machines_business_asset_unique on rental_machines(rental_business_id,asset_code)`;
   await tx`create index if not exists rental_machines_org_status on rental_machines(organization_id,rental_business_id,status,asset_code)`;
   await tx`create index if not exists rental_orders_org_recent on rental_orders(organization_id,rental_business_id,created_at desc)`;
   await tx`create index if not exists rental_orders_org_status on rental_orders(organization_id,rental_business_id,status,created_at desc)`;
    await tx`create table if not exists rental_order_reminder_acknowledgements(organization_id uuid not null references organizations(id) on delete cascade,rental_business_id uuid not null references rental_businesses(id) on delete cascade,rental_order_id uuid not null references rental_orders(id) on delete cascade,user_id uuid not null references users(id) on delete cascade,reminder_type text not null check(reminder_type in ('15m','due')),acknowledged_at timestamptz not null default now(),primary key(rental_order_id,user_id,reminder_type))`;
    await tx`create index if not exists rental_reminder_ack_user on rental_order_reminder_acknowledgements(rental_business_id,user_id,rental_order_id)`;
    await tx`alter table rental_order_reminder_acknowledgements drop constraint if exists rental_order_reminder_acknowledgements_reminder_type_check`;
    await tx`alter table rental_order_reminder_acknowledgements add constraint rental_order_reminder_acknowledgements_reminder_type_check check(reminder_type in ('15m','due'))`;
   await tx`create index if not exists rental_order_events_business on rental_order_events(rental_business_id,rental_order_id,created_at)`;
   await tx`create table if not exists rental_notification_preferences(
    user_id uuid not null references users(id) on delete cascade,
    rental_business_id uuid not null references rental_businesses(id) on delete cascade,
    preferences jsonb not null default '{"in_app":true,"push":true,"whatsapp":false,"events":{"order_created":true,"worker_accepted":true,"worker_assigned":true,"pickup_worker_assigned":true,"pickup_scheduled":true,"pickup_rescheduled":true,"worker_en_route":true,"worker_arrived":true,"delivered":true,"pickup_reminder_15m":true,"pickup_due":true,"pickup_overdue_15m":true,"pickup_en_route":true,"pickup_arrived":true,"collected":true,"payment_received":true}}'::jsonb,
    updated_at timestamptz not null default now(),
    primary key(user_id,rental_business_id)
   )`;
   await tx`create table if not exists rental_push_subscriptions(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    rental_business_id uuid not null references rental_businesses(id) on delete cascade,
    user_id uuid not null references users(id) on delete cascade,
    endpoint text not null unique,
    p256dh text not null,
    auth text not null,
    user_agent text not null default '',
    expiration_time bigint,
    active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
   )`;
   await tx`create index if not exists rental_push_user_active on rental_push_subscriptions(user_id,rental_business_id,active)`;
   await tx`create table if not exists rental_notification_outbox(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    rental_business_id uuid not null references rental_businesses(id) on delete cascade,
    rental_order_id uuid references rental_orders(id) on delete cascade,
    event_id bigint references rental_order_events(id) on delete cascade,
    recipient_user_id uuid references users(id) on delete cascade,
    recipient_phone text,
    channel text not null check(channel in ('push','whatsapp')),
    event_key text not null,
    payload jsonb not null default '{}'::jsonb,
    status text not null default 'pending' check(status in ('pending','sending','sent','skipped','failed')),
    attempts integer not null default 0,
    available_at timestamptz not null default now(),
    locked_at timestamptz,
    sent_at timestamptz,
    last_error text,
    provider_message_id text,
    created_at timestamptz not null default now(),
    unique(rental_business_id,event_key,recipient_user_id,channel)
   )`;
   await tx`create index if not exists rental_notification_outbox_pending on rental_notification_outbox(status,available_at) where status in ('pending','failed')`;
   await tx`create table if not exists rental_notification_jobs(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    rental_business_id uuid not null references rental_businesses(id) on delete cascade,
    rental_order_id uuid not null references rental_orders(id) on delete cascade,
    job_type text not null check(job_type in ('pickup_reminder_15m','pickup_due')),
    run_at timestamptz not null,
    dedupe_key text not null unique,
    payload jsonb not null default '{}'::jsonb,
    status text not null default 'scheduled' check(status in ('scheduled','processing','sent','cancelled','failed')),
    provider_schedule_id text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
   )`;
   await tx`create index if not exists rental_notification_jobs_due on rental_notification_jobs(run_at) where status='scheduled'`;
   await tx`alter table rental_notification_jobs drop constraint if exists rental_notification_jobs_job_type_check`;
   await tx`alter table rental_notification_jobs add constraint rental_notification_jobs_job_type_check check(job_type in ('pickup_reminder_15m','pickup_due','pickup_overdue_15m'))`;
   await tx`alter table rental_notification_jobs add column if not exists last_error text`;
   await tx`create unique index if not exists rental_notification_customer_dedupe on rental_notification_outbox(rental_business_id,rental_order_id,event_key,channel) where recipient_user_id is null`;
   // Evita que preferencias antiguas guardadas como texto inválido rompan la transacción
   // al registrar un evento del alquiler. Los valores inválidos usan preferencias predeterminadas.
   await tx`create or replace function r360_safe_jsonb(value text) returns jsonb
    language plpgsql immutable as $safe$
    begin
     if value is null or btrim(value)='' then return '{}'::jsonb; end if;
     return value::jsonb;
    exception when invalid_text_representation then
     return '{}'::jsonb;
    end;
   $safeimport {db} from './db.js';
let ready;
export async function ensureRentalSchema(){
 if(ready)return ready;
 ready=(async()=>{
  const sql=db();
  await sql.begin(async tx=>{
   await tx`select pg_advisory_xact_lock(36020261215)`;
   await tx`create table if not exists rental_businesses(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    name text not null,
    access_code text not null unique default lpad((floor(random()*1000000))::int::text,6,'0'),
    is_default boolean not null default false,
    active boolean not null default true,
    created_by uuid references users(id) on delete set null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check(access_code ~ '^[0-9]{6}$')
   )`;
   await tx`alter table rental_businesses add column if not exists owner_delivery_enabled boolean not null default false`;
   await tx`alter table rental_business_members add column if not exists delivery_available boolean not null default true`;
   await tx`create index if not exists rental_businesses_org on rental_businesses(organization_id,active,is_default)`;
   await tx`alter table users add column if not exists whatsapp_phone_e164 text`;
   await tx`alter table users add column if not exists whatsapp_notifications_enabled boolean not null default false`;
   await tx`alter table users add column if not exists whatsapp_consent_at timestamptz`;
   await tx`create table if not exists rental_business_members(
    id uuid primary key default gen_random_uuid(),
    rental_business_id uuid not null references rental_businesses(id) on delete cascade,
    organization_id uuid not null references organizations(id) on delete cascade,
    user_id uuid not null references users(id) on delete cascade,
    role text not null check(role in ('admin','worker')),
    active boolean not null default true,
    joined_at timestamptz not null default now(),
    unique(rental_business_id,user_id)
   )`;
   await tx`create index if not exists rental_business_members_user on rental_business_members(user_id,active)`;
   await tx`create table if not exists rental_business_join_attempts(
    id bigserial primary key,user_id uuid not null references users(id) on delete cascade,
    attempted_at timestamptz not null default now()
   )`;
   await tx`create index if not exists rental_business_join_attempts_user_time on rental_business_join_attempts(user_id,attempted_at desc)`;
   await tx`create table if not exists rental_machines(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    asset_code text not null,brand text not null default '',model text not null default '',serial_number text,
    status text not null default 'available' check(status in ('available','assigned','rented','maintenance','inactive')),
    location text not null default '',cumulative_rental_hours integer not null default 0 check(cumulative_rental_hours>=0),
    last_maintenance_at date,notes text not null default '',created_at timestamptz not null default now(),updated_at timestamptz not null default now()
   )`;
   await tx`alter table rental_machines add column if not exists rental_business_id uuid references rental_businesses(id) on delete cascade`;
   await tx`alter table rental_machines add column if not exists archived_at timestamptz`;
   await tx`alter table rental_machines add column if not exists next_maintenance_at date`;
   await tx`create index if not exists rental_machines_active_inventory on rental_machines(rental_business_id,asset_code) where archived_at is null`;
   await tx`create table if not exists rental_settings(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    rental_business_id uuid references rental_businesses(id) on delete cascade,
    hourly_rate numeric(14,2) not null default 3000 check(hourly_rate>=0),
    minimum_hours integer not null default 4 check(minimum_hours between 1 and 720),
    delivery_fee numeric(14,2) not null default 0 check(delivery_fee>=0),
    currency text not null default 'COP',updated_at timestamptz not null default now()
   )`;
   await tx`alter table rental_settings add column if not exists id uuid default gen_random_uuid()`;
   await tx`alter table rental_settings add column if not exists rental_business_id uuid references rental_businesses(id) on delete cascade`;
   await tx`alter table rental_settings alter column id set not null`;
   await tx`alter table rental_settings drop constraint if exists rental_settings_pkey`;
   await tx`alter table rental_settings add constraint rental_settings_pkey primary key(id)`;
   await tx`create table if not exists rental_orders(
    id uuid primary key default gen_random_uuid(),organization_id uuid not null references organizations(id) on delete cascade,
    customer_name text not null,phone text not null,address text not null,city text not null default '',
    hours integer not null check(hours between 1 and 720),amount numeric(14,2) not null check(amount>0),
    delivery_fee numeric(14,2) not null default 0,payment_status text not null default 'pending' check(payment_status in ('pending','paid','refunded')),
    status text not null default 'received' check(status in ('received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived','delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived','collected','inspected','available','cancelled')),
    machine_id uuid references rental_machines(id) on delete set null,
    delivery_worker_id uuid references users(id) on delete set null,pickup_worker_id uuid references users(id) on delete set null,
    start_at timestamptz,delivered_at timestamptz,pickup_at timestamptz,collected_at timestamptz,
    notes text not null default '',created_by uuid references users(id) on delete set null,created_at timestamptz not null default now(),updated_at timestamptz not null default now()
   )`;
   await tx`alter table rental_orders add column if not exists rental_business_id uuid references rental_businesses(id) on delete cascade`;
   await tx`alter table rental_orders add column if not exists duration_mode text not null default 'fixed'`;
   await tx`alter table rental_orders add column if not exists payment_method text`;
   await tx`alter table rental_orders add column if not exists paid_at timestamptz`;
   await tx`alter table rental_orders add column if not exists payment_confirmed_by uuid references users(id) on delete set null`;
    await tx`alter table rental_orders drop constraint if exists rental_orders_status_check`
    await tx`alter table rental_orders add constraint rental_orders_status_check check(status in ('received','confirmed','washer_assigned','preparing','worker_en_route','worker_arrived','delivered','pickup_scheduled','pickup_worker_assigned','pickup_en_route','pickup_arrived','collected','inspected','available','cancelled'))`
    await tx`alter table rental_orders add column if not exists manager_acknowledged_at timestamptz`
    await tx`alter table rental_orders add column if not exists pickup_reminder_15m_sent_at timestamptz`
    await tx`alter table rental_orders add column if not exists pickup_reminder_due_sent_at timestamptz`
    await tx`alter table rental_orders add column if not exists pickup_reminder_15m_acknowledged_at timestamptz`
    await tx`alter table rental_orders add column if not exists pickup_reminder_due_acknowledged_at timestamptz`
   await tx`alter table rental_orders drop constraint if exists rental_orders_duration_mode_check`;
   await tx`alter table rental_orders add constraint rental_orders_duration_mode_check check(duration_mode in ('fixed','open_ended'))`;
   await tx`create table if not exists rental_customers(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    rental_business_id uuid not null references rental_businesses(id) on delete cascade,
    full_name text not null,
    phone text not null,
    address text not null default '',
    city text not null default '',
    first_rental_at timestamptz,
    last_rental_at timestamptz,
    rental_count integer not null default 0 check(rental_count>=0),
    frequency text not null default 'unknown' check(frequency in ('daily','weekly','monthly','occasional','unknown')),
    followup_at timestamptz,
    notes text not null default '',
    balance numeric(14,2) not null default 0,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique(rental_business_id,phone)
   )`;

   await tx`alter table rental_customers add column if not exists whatsapp_opt_in boolean not null default false`;
   await tx`alter table rental_customers add column if not exists whatsapp_consent_at timestamptz`;
   await tx`alter table rental_orders add column if not exists customer_id uuid references rental_customers(id) on delete set null`;
   await tx`insert into rental_customers(organization_id,rental_business_id,full_name,phone,address,city,first_rental_at,last_rental_at,rental_count)
    select r.organization_id,r.rental_business_id,max(r.customer_name),r.phone,max(r.address),max(r.city),min(r.created_at),max(r.created_at),count(*)::int
    from rental_orders r where r.rental_business_id is not null and coalesce(r.phone,'')<>''
    group by r.organization_id,r.rental_business_id,r.phone
    on conflict(rental_business_id,phone) do nothing`;
   await tx`update rental_orders r set customer_id=c.id from rental_customers c
    where r.customer_id is null and c.rental_business_id=r.rental_business_id and c.phone=r.phone`;
   await tx`alter table rental_orders add column if not exists worker_assignment_status text not null default 'pending'`;
   await tx`alter table rental_orders drop constraint if exists rental_orders_worker_assignment_status_check`;
   await tx`alter table rental_orders add constraint rental_orders_worker_assignment_status_check check(worker_assignment_status in ('pending','assigned'))`;
   await tx`alter table rental_orders add column if not exists worker_assignment_pending_at timestamptz`;
   await tx`alter table rental_orders add column if not exists estimated_delivery_at timestamptz`;
   await tx`update rental_orders set worker_assignment_status=case when delivery_worker_id is null then 'pending' else 'assigned' end where worker_assignment_status is distinct from case when delivery_worker_id is null then 'pending' else 'assigned' end`;
   await tx`create index if not exists rental_orders_worker_queue on rental_orders(rental_business_id,worker_assignment_pending_at,created_at) where delivery_worker_id is null and status in ('confirmed','washer_assigned','preparing')`;
   await tx`alter table rental_orders add column if not exists order_source text not null default 'private'`;
   await tx`alter table rental_orders drop constraint if exists rental_orders_order_source_check`;
   await tx`alter table rental_orders add constraint rental_orders_order_source_check check(order_source in ('private','network'))`;
   await tx`alter table rental_businesses add column if not exists network_enabled boolean not null default false`;
   await tx`alter table rental_businesses add column if not exists network_zones text[] not null default '{}'::text[]`;
   await tx`alter table rental_businesses add column if not exists network_capacity integer not null default 0 check(network_capacity>=0)`;
   await tx`alter table rental_machines add column if not exists network_enabled boolean not null default false`;
   await tx`create index if not exists rental_customers_business_name on rental_customers(rental_business_id,full_name)`;
   await tx`create index if not exists rental_customers_followup on rental_customers(rental_business_id,followup_at) where followup_at is not null`;
   await tx`create index if not exists rental_orders_customer on rental_orders(rental_business_id,customer_id,created_at desc)`;
   await tx`create table if not exists rental_order_events(
    id bigserial primary key,organization_id uuid not null references organizations(id) on delete cascade,
    rental_order_id uuid not null references rental_orders(id) on delete cascade,actor_id uuid references users(id) on delete set null,
    event_type text not null,from_status text,to_status text,details jsonb not null default '{}'::jsonb,created_at timestamptz not null default now()
   )`;
   await tx`alter table rental_order_events add column if not exists rental_business_id uuid references rental_businesses(id) on delete cascade`;
   await tx`insert into rental_businesses(organization_id,name,is_default)
    select o.id,'LavaExpress',true from organizations o
    where not exists(select 1 from rental_businesses b where b.organization_id=o.id)`;
   await tx`update rental_machines m set rental_business_id=b.id from rental_businesses b where m.organization_id=b.organization_id and m.rental_business_id is null and b.is_default=true`;
   await tx`update rental_orders r set rental_business_id=b.id from rental_businesses b where r.organization_id=b.organization_id and r.rental_business_id is null and b.is_default=true`;
   await tx`update rental_order_events e set rental_business_id=r.rental_business_id from rental_orders r where e.rental_order_id=r.id and e.rental_business_id is null`;
   await tx`update rental_settings s set rental_business_id=b.id from rental_businesses b where s.organization_id=b.organization_id and s.rental_business_id is null and b.is_default=true`;
   await tx`insert into rental_settings(organization_id,rental_business_id)
    select b.organization_id,b.id from rental_businesses b
    where not exists(select 1 from rental_settings s where s.rental_business_id=b.id)`;
   await tx`create unique index if not exists rental_settings_business_unique on rental_settings(rental_business_id)`;
   await tx`alter table rental_machines drop constraint if exists rental_machines_organization_id_asset_code_key`;
   await tx`alter table rental_machines alter column rental_business_id set not null`;
   await tx`alter table rental_orders alter column rental_business_id set not null`;
   await tx`alter table rental_order_events alter column rental_business_id set not null`;
   await tx`alter table rental_settings alter column rental_business_id set not null`;
   await tx`create unique index if not exists rental_machines_business_asset_unique on rental_machines(rental_business_id,asset_code)`;
   await tx`create index if not exists rental_machines_org_status on rental_machines(organization_id,rental_business_id,status,asset_code)`;
   await tx`create index if not exists rental_orders_org_recent on rental_orders(organization_id,rental_business_id,created_at desc)`;
   await tx`create index if not exists rental_orders_org_status on rental_orders(organization_id,rental_business_id,status,created_at desc)`;
    await tx`create table if not exists rental_order_reminder_acknowledgements(organization_id uuid not null references organizations(id) on delete cascade,rental_business_id uuid not null references rental_businesses(id) on delete cascade,rental_order_id uuid not null references rental_orders(id) on delete cascade,user_id uuid not null references users(id) on delete cascade,reminder_type text not null check(reminder_type in ('15m','due')),acknowledged_at timestamptz not null default now(),primary key(rental_order_id,user_id,reminder_type))`;
    await tx`create index if not exists rental_reminder_ack_user on rental_order_reminder_acknowledgements(rental_business_id,user_id,rental_order_id)`;
    await tx`alter table rental_order_reminder_acknowledgements drop constraint if exists rental_order_reminder_acknowledgements_reminder_type_check`;
    await tx`alter table rental_order_reminder_acknowledgements add constraint rental_order_reminder_acknowledgements_reminder_type_check check(reminder_type in ('15m','due'))`;
   await tx`create index if not exists rental_order_events_business on rental_order_events(rental_business_id,rental_order_id,created_at)`;
   await tx`create table if not exists rental_notification_preferences(
    user_id uuid not null references users(id) on delete cascade,
    rental_business_id uuid not null references rental_businesses(id) on delete cascade,
    preferences jsonb not null default '{"in_app":true,"push":true,"whatsapp":false,"events":{"order_created":true,"worker_accepted":true,"worker_assigned":true,"pickup_worker_assigned":true,"pickup_scheduled":true,"pickup_rescheduled":true,"worker_en_route":true,"worker_arrived":true,"delivered":true,"pickup_reminder_15m":true,"pickup_due":true,"pickup_overdue_15m":true,"pickup_en_route":true,"pickup_arrived":true,"collected":true,"payment_received":true}}'::jsonb,
    updated_at timestamptz not null default now(),
    primary key(user_id,rental_business_id)
   )`;
   await tx`create table if not exists rental_push_subscriptions(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    rental_business_id uuid not null references rental_businesses(id) on delete cascade,
    user_id uuid not null references users(id) on delete cascade,
    endpoint text not null unique,
    p256dh text not null,
    auth text not null,
    user_agent text not null default '',
    expiration_time bigint,
    active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
   )`;
   await tx`create index if not exists rental_push_user_active on rental_push_subscriptions(user_id,rental_business_id,active)`;
   await tx`create table if not exists rental_notification_outbox(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    rental_business_id uuid not null references rental_businesses(id) on delete cascade,
    rental_order_id uuid references rental_orders(id) on delete cascade,
    event_id bigint references rental_order_events(id) on delete cascade,
    recipient_user_id uuid references users(id) on delete cascade,
    recipient_phone text,
    channel text not null check(channel in ('push','whatsapp')),
    event_key text not null,
    payload jsonb not null default '{}'::jsonb,
    status text not null default 'pending' check(status in ('pending','sending','sent','skipped','failed')),
    attempts integer not null default 0,
    available_at timestamptz not null default now(),
    locked_at timestamptz,
    sent_at timestamptz,
    last_error text,
    provider_message_id text,
    created_at timestamptz not null default now(),
    unique(rental_business_id,event_key,recipient_user_id,channel)
   )`;
   await tx`create index if not exists rental_notification_outbox_pending on rental_notification_outbox(status,available_at) where status in ('pending','failed')`;
   await tx`create table if not exists rental_notification_jobs(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    rental_business_id uuid not null references rental_businesses(id) on delete cascade,
    rental_order_id uuid not null references rental_orders(id) on delete cascade,
    job_type text not null check(job_type in ('pickup_reminder_15m','pickup_due')),
    run_at timestamptz not null,
    dedupe_key text not null unique,
    payload jsonb not null default '{}'::jsonb,
    status text not null default 'scheduled' check(status in ('scheduled','processing','sent','cancelled','failed')),
    provider_schedule_id text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
   )`;
   await tx`create index if not exists rental_notification_jobs_due on rental_notification_jobs(run_at) where status='scheduled'`;
   await tx`alter table rental_notification_jobs drop constraint if exists rental_notification_jobs_job_type_check`;
   await tx`alter table rental_notification_jobs add constraint rental_notification_jobs_job_type_check check(job_type in ('pickup_reminder_15m','pickup_due','pickup_overdue_15m'))`;
   await tx`alter table rental_notification_jobs add column if not exists last_error text`;
   await tx`create unique index if not exists rental_notification_customer_dedupe on rental_notification_outbox(rental_business_id,rental_order_id,event_key,channel) where recipient_user_id is null`;
;
   await tx`create or replace function r360_queue_rental_event_notices() returns trigger language plpgsql as $r360$
    declare r record; k text; headline text; summary text;
    begin
     k:=case new.event_type
      when 'worker_auto_assigned' then 'order_created'
      when 'assign_worker' then 'worker_assigned'
      when 'worker_assignment_pending' then 'worker_assignment_pending'
      when 'assign_pickup_worker' then 'pickup_worker_assigned'
      when 'schedule_pickup' then 'pickup_scheduled'
      when 'reschedule_pickup' then 'pickup_rescheduled'
      when 'delivery_time_adjusted' then 'pickup_rescheduled'
      when 'adjust_hours' then 'pickup_rescheduled'
      when 'confirm' then 'worker_accepted'
      when 'dispatch' then 'worker_en_route'
      when 'arrive' then 'worker_arrived'
      when 'deliver' then 'delivered'
      when 'dispatch_pickup' then 'pickup_en_route'
      when 'arrive_pickup' then 'pickup_arrived'
      when 'collect' then 'collected'
      when 'payment_received' then 'payment_received'
      when 'pickup_reminder_15m' then 'pickup_reminder_15m'
      when 'pickup_reminder_due' then 'pickup_due'
      when 'pickup_reminder_overdue_15m' then 'pickup_overdue_15m'
      else null end;
     if k is null then return new; end if;
     select o.*,b.name as business_name into r from rental_orders o join rental_businesses b on b.id=o.rental_business_id where o.id=new.rental_order_id;
     if not found then return new; end if;
     headline:=case k
      when 'order_created' then 'Nuevo alquiler registrado'
      when 'worker_accepted' then 'Pedido aceptado'
      when 'worker_assigned' then 'Trabajador asignado'
      when 'worker_assignment_pending' then 'Asignación pendiente'
      when 'pickup_worker_assigned' then 'Trabajador de recogida asignado'
      when 'pickup_scheduled' then 'Recogida programada'
      when 'pickup_rescheduled' then 'Recogida reprogramada'
      when 'worker_en_route' then 'Lavadora en camino'
      when 'worker_arrived' then 'Trabajador llegó al domicilio'
      when 'delivered' then 'Lavadora entregada'
      when 'pickup_en_route' then 'Recogida en camino'
      when 'pickup_arrived' then 'Llegada para recoger'
      when 'collected' then 'Lavadora recogida'
      when 'pickup_reminder_15m' then 'Faltan 15 minutos para recoger'
      when 'pickup_reminder_due' then 'Llegó la hora de recogida'
      when 'pickup_reminder_overdue_15m' then 'Recogida pendiente · aviso cada 15 minutos'
      else 'Pago recibido' end;
     summary:=case k
      when 'order_created' then 'Se registró el alquiler de '||r.customer_name||'.'
      when 'worker_accepted' then 'Tu pedido de alquiler fue aceptado.'||case when r.estimated_delivery_at is not null then ' Tiempo estimado de entrega, calculado con entregas recientes en tu ciudad: '||to_char(r.estimated_delivery_at at time zone 'America/Bogota','HH24:MI')||'.' else ' Estamos coordinando la entrega y te confirmaremos el horario en cuanto el equipo esté asignado.' end
      when 'worker_assigned' then 'Se asignó un trabajador para entregar la lavadora a '||r.customer_name||'.'
      when 'worker_assignment_pending' then 'El pedido de '||r.customer_name||' fue aceptado y quedó pendiente de asignación; se asignará automáticamente cuando un trabajador quede disponible.'
      when 'pickup_worker_assigned' then 'Se asignó un trabajador para recoger la lavadora de '||r.customer_name||'.'
      when 'pickup_scheduled' then 'La recogida de la lavadora de '||r.customer_name||' quedó programada.'
      when 'pickup_rescheduled' then 'Se actualizó la hora prevista de recogida de la lavadora de '||r.customer_name||' para el '||to_char(r.pickup_at at time zone 'America/Bogota','DD/MM/YYYY HH24:MI')||'.'
      when 'delivery_time_adjusted' then 'Se corrigió la hora de entrega del alquiler de '||r.customer_name||' y se recalculó su recogida.'
      when 'worker_en_route' then 'La lavadora va en camino a '||r.customer_name||'.'
      when 'worker_arrived' then 'El trabajador llegó al domicilio de '||r.customer_name||'.'
      when 'delivered' then 'La lavadora fue entregada a '||r.customer_name||'.'
      when 'pickup_en_route' then 'El trabajador va a recoger la lavadora de '||r.customer_name||'.'||case when coalesce((new.details->>'eta_minutes')::int,0)>0 then ' Tiempo estimado de llegada: '||new.details->>'eta_minutes'||' minutos.' else '' end
      when 'pickup_arrived' then 'El trabajador llegó para recoger la lavadora de '||r.customer_name||'.'
      when 'collected' then 'La lavadora de '||r.customer_name||' ya fue recogida.'
      when 'pickup_reminder_15m' then 'Faltan 15 minutos para recoger la lavadora de '||r.customer_name||'.'
      when 'pickup_reminder_due' then 'Llegó la hora de recoger la lavadora de '||r.customer_name||'.'
      when 'pickup_reminder_overdue_15m' then 'La recogida de la lavadora de '||r.customer_name||' sigue pendiente. Confirma la recogida para detener estos avisos.'
      else 'Se registró un pago para el alquiler de '||r.customer_name||'.' end;
     insert into rental_notification_outbox(organization_id,rental_business_id,rental_order_id,event_id,recipient_user_id,recipient_phone,channel,event_key,payload)
     select new.organization_id,new.rental_business_id,new.rental_order_id,new.id,u.id,u.whatsapp_phone_e164,'push',new.id::text||':push:'||u.id::text,jsonb_build_object('title',headline,'body',summary,'url','/','event_key',k,'customer_name',r.customer_name,'status',r.status,'business_name',r.business_name)
     from users u left join rental_business_members bm on bm.user_id=u.id and bm.rental_business_id=new.rental_business_id and bm.active=true left join rental_notification_preferences pref on pref.user_id=u.id and pref.rental_business_id=new.rental_business_id
     where u.organization_id=new.organization_id and u.active=true and (u.id in (r.delivery_worker_id,r.pickup_worker_id) or u.role='owner' or bm.role='admin') and coalesce(r360_safe_jsonb(pref.preferences::text)->>'push','true')<>'false' and coalesce(r360_safe_jsonb(pref.preferences::text)->'events'->>k,'true')<>'false' on conflict do nothing;
     insert into rental_notification_outbox(organization_id,rental_business_id,rental_order_id,event_id,recipient_user_id,recipient_phone,channel,event_key,payload)
     select new.organization_id,new.rental_business_id,new.rental_order_id,new.id,u.id,u.whatsapp_phone_e164,'whatsapp',new.id::text||':whatsapp:'||u.id::text,jsonb_build_object('kind','rental_update','event_key',k,'title',headline,'body',summary,'customer_name',r.customer_name,'status',r.status,'business_name',r.business_name)
     from users u left join rental_business_members bm on bm.user_id=u.id and bm.rental_business_id=new.rental_business_id and bm.active=true left join rental_notification_preferences pref on pref.user_id=u.id and pref.rental_business_id=new.rental_business_id
     where u.organization_id=new.organization_id and u.active=true and u.whatsapp_notifications_enabled=true and coalesce(u.whatsapp_phone_e164,'')<>'' and (u.id in (r.delivery_worker_id,r.pickup_worker_id) or u.role='owner' or bm.role='admin') and coalesce(r360_safe_jsonb(pref.preferences::text)->>'whatsapp','false')='true' and coalesce(r360_safe_jsonb(pref.preferences::text)->'events'->>k,'true')<>'false' on conflict do nothing;
     if r.customer_id is not null then
      insert into rental_notification_outbox(organization_id,rental_business_id,rental_order_id,event_id,recipient_user_id,recipient_phone,channel,event_key,payload)
      select new.organization_id,new.rental_business_id,new.rental_order_id,new.id,null,c.phone,'whatsapp',new.id::text||':customer:whatsapp',jsonb_build_object('kind','rental_update','event_key',k,'title',headline,'body',summary,'customer_name',r.customer_name,'status',r.status,'business_name',r.business_name)
      from rental_customers c where c.id=r.customer_id and c.whatsapp_opt_in=true and coalesce(c.phone,'')<>'' on conflict do nothing;
     end if;
     perform pg_notify('r360_events',json_build_object('organization_id',new.organization_id,'table','rental_notification_outbox','operation','INSERT')::text);
     return new;
    end;
   $r360$`;
   await tx`drop trigger if exists r360_rental_event_notices on rental_order_events`;
   await tx`create trigger r360_rental_event_notices after insert on rental_order_events for each row execute function r360_queue_rental_event_notices()`;



   await tx`create table if not exists rental_machine_events(
    id bigserial primary key,
    organization_id uuid not null references organizations(id) on delete cascade,
    rental_business_id uuid not null references rental_businesses(id) on delete cascade,
    machine_id uuid not null references rental_machines(id) on delete cascade,
    rental_order_id uuid references rental_orders(id) on delete set null,
    actor_id uuid references users(id) on delete set null,
    event_type text not null,
    from_status text,
    to_status text,
    details jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
   )`;
   await tx`create index if not exists rental_machine_events_history on rental_machine_events(rental_business_id,machine_id,created_at desc)`;

   await tx`alter table rental_businesses add column if not exists service_city text`;
   await tx`alter table rental_businesses add column if not exists service_department text`;
   await tx`alter table rental_businesses add column if not exists service_address text not null default ''`;
   await tx`alter table rental_businesses add column if not exists service_latitude numeric(10,7)`;
   await tx`alter table rental_businesses add column if not exists service_longitude numeric(10,7)`;
   await tx`alter table rental_businesses add column if not exists service_area_enabled boolean not null default false`;
   await tx`update rental_businesses set service_city='Aguachica',service_department='Cesar',service_area_enabled=true,updated_at=now() where is_default=true and (service_city is null or service_city='')`;
   await tx`create index if not exists rental_businesses_service_city on rental_businesses(lower(service_city),lower(service_department)) where active=true and service_area_enabled=true`;
   await tx`create table if not exists rental_public_requests(
    id uuid primary key default gen_random_uuid(),
    organization_id uuid not null references organizations(id) on delete cascade,
    rental_business_id uuid not null references rental_businesses(id) on delete cascade,
    customer_name text not null,phone text not null,address text not null,city text not null,department text not null,
    latitude numeric(10,7),longitude numeric(10,7),
    status text not null default 'pending' check(status in ('pending','contacted','accepted','declined','converted')),
    source text not null default 'public_landing',created_at timestamptz not null default now(),updated_at timestamptz not null default now()
   )`;
   await tx`alter table rental_public_requests add column if not exists whatsapp_opt_in boolean not null default false`;
   await tx`alter table rental_public_requests add column if not exists converted_order_id uuid references rental_orders(id) on delete set null`;
   await tx`create index if not exists rental_public_requests_business_recent on rental_public_requests(rental_business_id,status,created_at desc)`;
   await tx`alter table rental_public_requests enable row level security`;
   // RLS queda habilitado sin políticas para clientes directos. La API del servidor valida
   // usuario, empresa y permisos; no ejecutar REVOKE/GRANT desde este rol restringido.

   for (const table of ['rental_orders','rental_machines','rental_customers','rental_order_events','rental_machine_events','rental_public_requests']) {
    await tx.unsafe('drop trigger if exists r360_'+table+'_notify on '+table);
    await tx.unsafe('create trigger r360_'+table+'_notify after insert or update or delete on '+table+' for each row execute function r360_notify_changes()');
   }

   await tx`insert into rental_business_members(rental_business_id,organization_id,user_id,role)
    select b.id,u.organization_id,u.id,case when u.role='admin' then 'admin' else 'worker' end
    from rental_businesses b join users u on u.organization_id=b.organization_id
    where b.is_default=true and u.role in ('admin','technician')
    on conflict(rental_business_id,user_id) do nothing`;
  });
  return true;
 })().catch(e=>{ready=null;throw e});
 return ready;
}
