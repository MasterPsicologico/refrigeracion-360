import { db } from "./db.js";

let schemaReady;

export async function ensureSchema() {
  if (schemaReady) return schemaReady;

  schemaReady = (async () => {
    const sql = db();
    await sql.begin(async (tx) => {
      const [schemaLock] = await tx`select pg_try_advisory_xact_lock(36020261123) as acquired`;
      if (!schemaLock?.acquired) { console.warn('ensureSchema: another instance is applying schema; skipping duplicate DDL for this request'); return; }





      await tx`
        create table if not exists organizations (
          id uuid primary key default gen_random_uuid(),
          name text not null,
          created_at timestamptz not null default now()
        )
      `;

      await tx`
        create table if not exists demand_forecast_buckets (
          id bigserial primary key,
          organization_id uuid not null references organizations(id) on delete cascade,
          forecast_date date not null,
          hour smallint not null check(hour between 0 and 23),
          predicted_count numeric(10,2) not null check(predicted_count>=0),
          actual_count integer check(actual_count>=0),
          model_version text not null default 'seasonal-adaptive-v1',
          created_at timestamptz not null default now(),
          evaluated_at timestamptz,
          unique(organization_id,forecast_date,hour)
        )
      `;

      await tx`create index if not exists demand_forecast_org_date on demand_forecast_buckets(organization_id,forecast_date desc)`;

      await tx`
        create table if not exists service_catalog (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations(id) on delete cascade,
          slug text not null,
          name text not null,
          short_name text not null,
          description text not null default '',
          equipment text not null default 'Equipo',
          service_type text not null default 'Reparación',
          icon text not null default 'wrench',
          color text not null default '#0f766e',
          active boolean not null default true,
          landing_enabled boolean not null default true,
          whatsapp_enabled boolean not null default true,
          archived boolean not null default false,
          sort_order integer not null default 100,
          created_at timestamptz not null default now(),
          updated_at timestamptz not null default now(),
          unique (organization_id, slug)
        )
      `;

      await tx`
        create table if not exists users (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations(id) on delete cascade,
          username text not null unique,
          password_hash text not null,
          full_name text not null,
          role text not null check (role in ('owner','admin','technician','customer')),
          active boolean not null default true,
          created_at timestamptz not null default now()
        )
      `;

      await tx`
        create unique index if not exists one_owner_per_organization
        on users(organization_id) where role = 'owner'
      `;

      await tx`
        alter table users add column if not exists date_of_birth date
      `;
      await tx`
        alter table users add column if not exists employment_start_date date
      `;
      await tx`
        alter table users add column if not exists deleted_at timestamptz
      `;
      await tx`alter table users add column if not exists profile_image_data bytea`;
      await tx`alter table users add column if not exists profile_image_type text`;
      await tx`alter table users add column if not exists profile_image_updated_at timestamptz`;
      await tx`
        create table if not exists user_activity (
          id bigserial primary key,
          organization_id uuid not null references organizations(id) on delete cascade,
          user_id uuid not null references users(id) on delete cascade,
          actor_id uuid references users(id) on delete set null,
          event_type text not null,
          details jsonb not null default '{}'::jsonb,
          created_at timestamptz not null default now()
        )
      `;
      await tx`
        create index if not exists user_activity_user_created
        on user_activity(user_id, created_at desc)
      `;

      await tx`
        create table if not exists service_orders (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations(id) on delete cascade,
          customer_name text not null,
          phone text not null,
          address text not null,
          equipment text not null,
          service_type text not null default 'Reparación',
          description text not null,
          scheduled_at timestamptz,
          quoted_amount numeric(14,2) not null default 0,
          status text not null default 'Pendiente',
          created_by uuid references users(id),
          created_at timestamptz not null default now(),
          updated_at timestamptz not null default now()
        )
      `;

      await tx`alter table service_orders add column if not exists archived_at timestamptz`;
      await tx`alter table service_orders add column if not exists service_id uuid references service_catalog(id) on delete set null`;
      await tx`alter table service_orders add column if not exists service_slug text`;
      await tx`alter table service_orders add column if not exists source_page text`;
      await tx`alter table service_orders add column if not exists city text`;

      await tx`
        create table if not exists order_history (
          id bigserial primary key,
          order_id uuid not null references service_orders(id) on delete cascade,
          changed_by uuid references users(id),
          status text not null,
          event_type text not null default 'status',
          details jsonb not null default '{}'::jsonb,
          created_at timestamptz not null default now()
        )
      `;

      await tx`
        alter table service_orders
        add column if not exists tracking_token_hash text
      `;

      await tx`
        alter table service_orders
        add column if not exists service_type text not null default 'Reparación'
      `;

      await tx`
        alter table service_orders
        add column if not exists assigned_to uuid references users(id) on delete set null
      `;

      await tx`
        alter table service_orders
        add column if not exists assigned_at timestamptz
      `;

      await tx`
        alter table order_history
        add column if not exists event_type text not null default 'status'
      `;

      await tx`
        alter table order_history
        add column if not exists details jsonb not null default '{}'::jsonb
      `;

      await tx`
        create table if not exists order_attachments (
          id uuid primary key default gen_random_uuid(),
          order_id uuid not null references service_orders(id) on delete cascade,
          uploaded_by uuid references users(id) on delete set null,
          source text not null default 'staff' check (source in ('customer','staff')),
          file_name text not null,
          content_type text not null check (content_type in ('image/jpeg','image/png','image/webp')),
          file_size integer not null,
          file_data bytea not null,
          created_at timestamptz not null default now()
        )
      `;

      await tx`
        create index if not exists attachments_order_created
        on order_attachments(order_id, created_at desc)
      `;

      await tx`
        create index if not exists orders_assigned_to
        on service_orders(assigned_to, status)
      `;

      await tx`
        create index if not exists orders_org_created
        on service_orders(organization_id, created_at desc)
      `;

      await tx`
        create table if not exists whatsapp_conversations (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations(id) on delete cascade,
          wa_id text not null,
          customer_name text,
          phone_e164 text not null,
          status text not null default 'open' check (status in ('open','pending','closed')),
          assigned_to uuid references users(id) on delete set null,
          handoff_required boolean not null default false,
          last_message_at timestamptz,
          last_inbound_at timestamptz,
          created_at timestamptz not null default now(),
          updated_at timestamptz not null default now(),
          unique (organization_id, wa_id)
        )
      `;

      await tx`
        create table if not exists ai_knowledge_entries (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations(id) on delete cascade,
          service_slug text,
          category text not null default 'general',
          title text not null,
          content text not null,
          approval_status text not null default 'pending' check (approval_status in ('pending','approved','rejected')),
          active boolean not null default true,
          created_by uuid references users(id) on delete set null,
          approved_by uuid references users(id) on delete set null,
          approved_at timestamptz,
          created_at timestamptz not null default now(),
          updated_at timestamptz not null default now()
        )
      `;
      await tx`
        create index if not exists ai_knowledge_org_status
        on ai_knowledge_entries(organization_id,approval_status,active,service_slug)
      `;
      await tx`
        create table if not exists ai_assistant_events (
          id bigserial primary key,
          organization_id uuid not null references organizations(id) on delete cascade,
          conversation_id uuid references whatsapp_conversations(id) on delete set null,
          provider text not null,
          model text not null,
          event_type text not null,
          latency_ms integer,
          success boolean not null default false,
          error_code text,
          metadata jsonb not null default '{}'::jsonb,
          created_at timestamptz not null default now()
        )
      `;
      await tx`
        create index if not exists ai_assistant_events_org_recent
        on ai_assistant_events(organization_id,created_at desc)
      `;

      await tx`
        alter table whatsapp_conversations add column if not exists last_inbound_at timestamptz
      `;
      await tx`alter table whatsapp_conversations add column if not exists service_id uuid references service_catalog(id) on delete set null`;
      await tx`alter table whatsapp_conversations add column if not exists service_slug text`;
      await tx`alter table whatsapp_conversations add column if not exists service_menu_sent_at timestamptz`;
      await tx`alter table whatsapp_conversations add column if not exists intake_data jsonb not null default '{}'::jsonb`;
      await tx`alter table whatsapp_conversations add column if not exists intake_field text`;


      await tx`
        create table if not exists whatsapp_messages (
          id uuid primary key default gen_random_uuid(),
          conversation_id uuid not null references whatsapp_conversations(id) on delete cascade,
          external_message_id text unique,
          direction text not null check (direction in ('inbound','outbound')),
          message_type text not null default 'text',
          body text,
          delivery_status text not null default 'received',
          is_read boolean not null default false,
          read_by_admin_at timestamptz,
          payload jsonb not null default '{}'::jsonb,
          created_at timestamptz not null default now(),
          sent_at timestamptz,
          delivered_at timestamptz,
          read_at timestamptz
        )
      `;

      await tx`
        alter table whatsapp_messages add column if not exists is_read boolean not null default false
      `;

      await tx`
        alter table whatsapp_messages add column if not exists read_by_admin_at timestamptz
      `;

      await tx`
        create index if not exists whatsapp_conversations_org_recent
        on whatsapp_conversations(organization_id, last_message_at desc)
      `;

      await tx`
        create index if not exists whatsapp_messages_conversation_recent
        on whatsapp_messages(conversation_id, created_at desc)
      `;

      await tx`
        create table if not exists customers (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations(id) on delete cascade,
          full_name text not null,
          phone_e164 text not null,
          email text,
          address text,
          notes text,
          source text not null default 'manual',
          created_at timestamptz not null default now(),
          updated_at timestamptz not null default now(),
          unique (organization_id, phone_e164)
        )
      `;

      await tx`alter table customers add column if not exists city text not null default ''`;

      await tx`
        create index if not exists customers_org_name
        on customers(organization_id, full_name)
      `;

      await tx`
        create table if not exists whatsapp_business_accounts (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations(id) on delete cascade,
          waba_id text not null,
          phone_number_id text not null unique,
          display_phone_number text,
          verified_name text,
          active boolean not null default true,
          created_at timestamptz not null default now(),
          unique (organization_id, waba_id, phone_number_id)
        )
      `;

      await tx`
        alter table service_orders
        add column if not exists customer_id uuid references customers(id) on delete set null
      `;

      await tx`
        alter table whatsapp_conversations
        add column if not exists customer_id uuid references customers(id) on delete set null
      `;
      await tx`
        alter table whatsapp_conversations
        add column if not exists related_order_id uuid references service_orders(id) on delete set null
      `;
      await tx`
        alter table whatsapp_conversations
        add column if not exists last_assigned_at timestamptz
      `;
      await tx`
        create index if not exists whatsapp_conversations_customer
        on whatsapp_conversations(customer_id)
      `;

      await tx`
        create table if not exists appointment_proposals (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations(id) on delete cascade,
          order_id uuid not null references service_orders(id) on delete cascade,
          proposed_by text not null check (proposed_by in ('technician','customer','admin')),
          proposed_date date not null,
          time_window text not null,
          state text not null check (state in ('waiting_customer','waiting_technician','confirmed','needs_admin','expired','superseded')),
          customer_accepted_at timestamptz,
          technician_accepted_at timestamptz,
          expires_at timestamptz not null,
          responded_at timestamptz,
          created_by uuid references users(id) on delete set null,
          created_at timestamptz not null default now(),
          updated_at timestamptz not null default now()
        )
      `;
      await tx`create index if not exists appointment_proposals_order_recent on appointment_proposals(organization_id,order_id,created_at desc)`;
      await tx`
        create table if not exists notification_outbox (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations(id) on delete cascade,
          order_id uuid references service_orders(id) on delete cascade,
          conversation_id uuid references whatsapp_conversations(id) on delete cascade,
          event_key text not null,
          recipient_phone text not null,
          payload jsonb not null default '{}'::jsonb,
          status text not null default 'pending' check(status in ('pending','sending','sent','skipped','failed')),
          attempts integer not null default 0,
          available_at timestamptz not null default now(),
          sent_at timestamptz,
          last_error text,
          created_at timestamptz not null default now(),
          unique(organization_id,event_key,recipient_phone)
        )
      `;
      await tx`create index if not exists notification_outbox_pending on notification_outbox(status,available_at) where status in ('pending','failed')`;
      await tx`alter table customers add column if not exists whatsapp_service_consent boolean not null default false`;
      await tx`
        create table if not exists technician_profiles (
          user_id uuid primary key references users(id) on delete cascade,
          organization_id uuid not null references organizations(id) on delete cascade,
          relationship_type text not null default 'ally' check (relationship_type in ('ally','employee')),
          public_bio text,
          city text,
          department text,
          service_radius_km integer not null default 25 check (service_radius_km between 1 and 500),
          onboarding_status text not null default 'incomplete' check (onboarding_status in ('incomplete','pending_review','approved','suspended')),
          profile_visible boolean not null default false,
          created_at timestamptz not null default now(),
          updated_at timestamptz not null default now()
        )
      `;
      await tx`
        alter table technician_profiles add column if not exists availability_status text not null default 'available'
          check (availability_status in ('available','busy','unavailable'))
      `;
      await tx`
        alter table technician_profiles add column if not exists max_active_orders integer not null default 3
          check (max_active_orders between 1 and 20)
      `;
      await tx`
        create table if not exists technician_coverage_zones (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations(id) on delete cascade,
          user_id uuid not null references users(id) on delete cascade,
          city text not null,
          department text not null default '',
          active boolean not null default true,
          created_at timestamptz not null default now(),
          unique(organization_id,user_id,city,department)
        )
      `;
      await tx`
        create index if not exists technician_coverage_lookup
        on technician_coverage_zones(organization_id,department,city,active)
      `;

      await tx`
        create table if not exists technician_skill_catalog (
          id uuid primary key default gen_random_uuid(),
          code text not null unique,
          category text not null,
          name text not null,
          description text not null default '',
          min_level text not null default 'basic' check (min_level in ('basic','intermediate','advanced','expert')),
          active boolean not null default true,
          created_at timestamptz not null default now()
        )
      `;
      await tx`
        create table if not exists technician_skills (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations(id) on delete cascade,
          user_id uuid not null references users(id) on delete cascade,
          skill_id uuid not null references technician_skill_catalog(id),
          declared_level text not null default 'basic' check (declared_level in ('basic','intermediate','advanced','expert')),
          years_experience numeric(4,1) not null default 0 check (years_experience between 0 and 60),
          verification_status text not null default 'declared' check (verification_status in ('declared','pending','verified','rejected')),
          evidence_url text,
          verification_notes text,
          verified_by uuid references users(id) on delete set null,
          verified_at timestamptz,
          created_at timestamptz not null default now(),
          updated_at timestamptz not null default now(),
          unique (organization_id,user_id,skill_id)
        )
      `;
      await tx`
        create table if not exists technician_certifications (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations(id) on delete cascade,
          user_id uuid not null references users(id) on delete cascade,
          name text not null,
          issuer text,
          issued_on date,
          expires_on date,
          evidence_url text,
          verification_status text not null default 'declared' check (verification_status in ('declared','pending','verified','rejected')),
          verified_by uuid references users(id) on delete set null,
          verified_at timestamptz,
          created_at timestamptz not null default now()
        )
      `;
      await tx`
        create table if not exists technician_service_reviews (
          id uuid primary key default gen_random_uuid(),
          organization_id uuid not null references organizations(id) on delete cascade,
          order_id uuid not null unique references service_orders(id) on delete cascade,
          technician_id uuid not null references users(id) on delete cascade,
          rating integer not null check (rating between 1 and 5),
          quality integer check (quality between 1 and 5),
          punctuality integer check (punctuality between 1 and 5),
          communication integer check (communication between 1 and 5),
          comment text,
          created_at timestamptz not null default now()
        )
      `;
      await tx`
        create index if not exists technician_skills_user_status
        on technician_skills(organization_id,user_id,verification_status)
      `;
      await tx`
        create index if not exists technician_profiles_org_location
        on technician_profiles(organization_id,department,city)
      `;
      await tx`
        create index if not exists technician_reviews_user
        on technician_service_reviews(organization_id,technician_id,created_at desc)
      `;
      await tx`
        insert into technician_skill_catalog(code,category,name,description,min_level) values
        ('washer_diagnostics','Lavadoras','Diagnóstico de lavadoras','Identificación de fallas mecánicas y eléctricas.','basic'),
        ('washer_mechanical','Lavadoras','Mecánica y transmisión de lavadoras','Motores, rodamientos, suspensión y transmisión.','intermediate'),
        ('washer_electronics','Lavadoras','Tarjetas electrónicas de lavadoras','Diagnóstico y reparación de tarjetas, sensores y controles.','advanced'),
        ('refrigeration_diagnostics','Neveras y congeladores','Diagnóstico de refrigeración doméstica','Diagnóstico de ciclos, temperaturas y componentes.','basic'),
        ('compressor_replacement','Neveras y congeladores','Cambio de compresores','Selección, instalación y puesta en marcha de compresores.','advanced'),
        ('no_frost_systems','Neveras y congeladores','Sistemas No Frost','Diagnóstico de deshielo, ventilación y sensores.','intermediate'),
        ('refrigerant_handling','Refrigeración','Manejo de refrigerantes','Recuperación, vacío, carga y buenas prácticas aplicables.','advanced'),
        ('brazing_and_leak_repair','Refrigeración','Soldadura y reparación de fugas','Uniones, pruebas y reparación de fugas.','advanced'),
        ('ac_diagnostics','Aires acondicionados','Diagnóstico de aire acondicionado','Diagnóstico eléctrico y frigorífico de equipos de climatización.','basic'),
        ('ac_installation','Aires acondicionados','Instalación de aire acondicionado','Montaje, puesta en marcha y pruebas.','intermediate'),
        ('ac_maintenance','Aires acondicionados','Mantenimiento de aire acondicionado','Limpieza, revisión y mantenimiento preventivo.','basic'),
        ('inverter_electronics','Aires acondicionados','Electrónica inverter','Diagnóstico de variadores, tarjetas y comunicación.','advanced'),
        ('electrical_safety','Electricidad','Seguridad y diagnóstico eléctrico','Medición, protecciones, circuitos y procedimientos seguros.','intermediate'),
        ('commercial_refrigeration','Refrigeración comercial','Refrigeración comercial','Vitrinas, exhibidores y congeladores comerciales.','advanced'),
        ('cold_rooms','Refrigeración comercial','Cuartos fríos','Instalación, mantenimiento y diagnóstico de cuartos fríos.','expert'),
        ('ice_machines','Refrigeración comercial','Máquinas de hielo','Diagnóstico y mantenimiento de máquinas de hielo.','advanced'),
        ('preventive_maintenance','Mantenimiento','Mantenimiento preventivo','Rutinas de inspección, limpieza y prevención.','basic'),
        ('diagnostic_electronics','Electrónica','Diagnóstico electrónico','Lectura de circuitos, componentes y tarjetas electrónicas.','advanced')
        on conflict(code) do nothing
      `;

      await tx`
        create table if not exists technician_payment_profiles (
          user_id uuid primary key references users(id) on delete cascade,
          organization_id uuid not null references organizations(id) on delete cascade,
          holder_name text not null, nequi_phone text not null,
          qr_image_data bytea not null, qr_image_type text not null check(qr_image_type in ('image/png','image/jpeg','image/webp')),
          active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
        )
      `;
      await tx`
        create table if not exists service_payment_records (
          id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
          order_id uuid not null unique references service_orders(id) on delete restrict,
          technician_id uuid not null references users(id) on delete restrict,
          labor_amount numeric(14,2) not null check(labor_amount>=0), parts_amount numeric(14,2) not null default 0 check(parts_amount>=0),
          total_amount numeric(14,2) not null check(total_amount>0), reference text,
          status text not null default 'reported' check(status in ('reported','verified','rejected','refunded')),
          reported_by uuid references users(id) on delete set null, verified_by uuid references users(id) on delete set null,
          verification_note text, created_at timestamptz not null default now(), verified_at timestamptz, updated_at timestamptz not null default now(),
          check(total_amount=labor_amount+parts_amount)
        )
      `;
      await tx`
        create table if not exists platform_commission_entries (
          id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
          order_id uuid not null unique references service_orders(id) on delete restrict,
          payment_id uuid not null unique references service_payment_records(id) on delete restrict,
          technician_id uuid not null references users(id) on delete restrict,
          basis_amount numeric(14,2) not null check(basis_amount>=0), rate_bps integer not null default 500 check(rate_bps between 0 and 10000),
          commission_amount numeric(14,2) not null check(commission_amount>=0),
          status text not null default 'pending' check(status in ('pending','settled','reversed')),
          settlement_id uuid, created_at timestamptz not null default now(), settled_at timestamptz
        )
      `;
      await tx`
        create table if not exists technician_commission_settlements (
          id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
          technician_id uuid not null references users(id) on delete restrict, period_start date not null, period_end date not null,
          amount numeric(14,2) not null check(amount>0), payment_reference text not null,
          recorded_by uuid references users(id) on delete set null, paid_at timestamptz not null default now(), created_at timestamptz not null default now(),
          check(period_end>=period_start)
        )
      `;
      await tx`create index if not exists service_payments_org_status on service_payment_records(organization_id,status,created_at desc)`;
      await tx`create index if not exists commissions_technician_status on platform_commission_entries(organization_id,technician_id,status,created_at desc)`;
      await tx`create index if not exists settlements_technician_period on technician_commission_settlements(organization_id,technician_id,period_end desc)`;
      await tx`
        create table if not exists role_permissions (
          id bigserial primary key,
          organization_id uuid not null references organizations(id) on delete cascade,
          role text not null check(role in ('admin','technician','customer')),
          permission_key text not null,
          allowed boolean not null default false,
          updated_by uuid references users(id) on delete set null,
          updated_at timestamptz not null default now(),
          unique(organization_id,role,permission_key)
        )
      `;
      await tx`
        create table if not exists user_permission_overrides (
          id bigserial primary key,
          organization_id uuid not null references organizations(id) on delete cascade,
          user_id uuid not null references users(id) on delete cascade,
          permission_key text not null,
          allowed boolean not null,
          updated_by uuid references users(id) on delete set null,
          updated_at timestamptz not null default now(),
          unique(organization_id,user_id,permission_key)
        )
      `;
      await tx`create index if not exists role_permissions_lookup on role_permissions(organization_id,role,permission_key)`;
      await tx`create index if not exists user_permission_overrides_lookup on user_permission_overrides(organization_id,user_id,permission_key)`;
      const defaultServices = [
        {slug:"alquiler-lavadoras",name:"Alquiler de lavadoras",short_name:"Alquiler",description:"Lavadoras listas para usar, con opciones de duración, entrega y recogida.",equipment:"Lavadora",service_type:"Alquiler",icon:"washing-machine",color:"#0ea5e9",sort_order:10},
        {slug:"reparacion-lavadoras",name:"Reparación de lavadoras",short_name:"Lavadoras",description:"Diagnóstico y reparación de lavadoras domésticas de diferentes marcas y capacidades.",equipment:"Lavadora",service_type:"Reparación",icon:"washing-machine",color:"#f59e0b",sort_order:20},
        {slug:"reparacion-neveras",name:"Reparación de neveras y congeladores",short_name:"Neveras",description:"Atención para neveras, nevecones y congeladores domésticos y comerciales.",equipment:"Nevera o congelador",service_type:"Reparación",icon:"refrigerator",color:"#22c55e",sort_order:30},
        {slug:"aires-acondicionados",name:"Aires acondicionados",short_name:"Aires acondicionados",description:"Instalación, reparación, limpieza y mantenimiento de sistemas de aire acondicionado.",equipment:"Aire acondicionado",service_type:"Mantenimiento",icon:"wind",color:"#06b6d4",sort_order:40},
        {slug:"refrigeracion-comercial",name:"Refrigeración comercial e industrial",short_name:"Refrigeración comercial",description:"Cuartos fríos, vitrinas, congeladores comerciales, máquinas de hielo y equipos industriales.",equipment:"Equipo de refrigeración comercial o industrial",service_type:"Mantenimiento",icon:"factory",color:"#8b5cf6",sort_order:50},
        {slug:"mantenimiento-empresarial",name:"Mantenimiento y contratos empresariales",short_name:"Planes empresariales",description:"Planes preventivos, visitas programadas y mantenimiento recurrente para empresas.",equipment:"Sistemas de refrigeración y climatización",service_type:"Mantenimiento",icon:"clipboard-check",color:"#ec4899",sort_order:60}
      ];
      for (const org of await tx`select id from organizations`) {
        for (const service of defaultServices) {
          await tx`
            insert into service_catalog
              (organization_id,slug,name,short_name,description,equipment,service_type,icon,color,sort_order)
            values
              (${org.id},${service.slug},${service.name},${service.short_name},${service.description},${service.equipment},${service.service_type},${service.icon},${service.color},${service.sort_order})
            on conflict (organization_id,slug) do nothing
          `;
        }
      }

      const defaults = {
        admin: ['orders.view','orders.create','orders.update','orders.assign','team.view','team.manage','whatsapp.view','whatsapp.reply','whatsapp.manage','allies.view','allies.manage','payments.view','payments.manage'],
        technician: ['orders.view','orders.update','payments.view'],
        customer: []
      };
      const permissionKeys = ['orders.view','orders.create','orders.update','orders.assign','team.view','team.manage','whatsapp.view','whatsapp.reply','whatsapp.manage','allies.view','allies.manage','payments.view','payments.manage'];
      const organizations = await tx`select id from organizations`;
      for (const org of organizations) {
        for (const role of ['admin','technician','customer']) {
          for (const key of permissionKeys) {
            await tx`
              insert into role_permissions(organization_id,role,permission_key,allowed)
              values(${org.id},${role},${key},${defaults[role].includes(key)})
              on conflict(organization_id,role,permission_key) do nothing
            `;
          }
        }
      }

      await tx`create table if not exists notification_incidents (
        id bigserial primary key, organization_id uuid not null references organizations(id) on delete cascade,
        outbox_id uuid references notification_outbox(id) on delete set null, event_key text not null,
        severity text not null default 'warning' check(severity in ('info','warning','critical')),
        error_code text, message text not null, details jsonb not null default '{}'::jsonb,
        resolved_at timestamptz, created_at timestamptz not null default now()
      )`;
      await tx`create index if not exists notification_incidents_open on notification_incidents(organization_id,created_at desc) where resolved_at is null`;
      await tx`alter table notification_outbox add column if not exists locked_at timestamptz`;
      await tx`alter table notification_outbox add column if not exists provider_message_id text`;
      await tx`alter table notification_outbox add column if not exists delivered_at timestamptz`;
      await tx`alter table notification_outbox add column if not exists read_at timestamptz`;
      await tx`create table if not exists technician_working_hours (
        id bigserial primary key, organization_id uuid not null references organizations(id) on delete cascade,
        user_id uuid not null references users(id) on delete cascade, weekday smallint not null check(weekday between 0 and 6),
        start_time time not null, end_time time not null, active boolean not null default true,
        check(end_time>start_time), unique(organization_id,user_id,weekday,start_time)
      )`;
      await tx`create table if not exists technician_schedule_blocks (
        id uuid primary key default gen_random_uuid(), organization_id uuid not null references organizations(id) on delete cascade,
        user_id uuid not null references users(id) on delete cascade, starts_at timestamptz not null,
        ends_at timestamptz not null, reason text not null default 'No disponible',
        created_by uuid references users(id) on delete set null, created_at timestamptz not null default now(),
        check(ends_at>starts_at)
      )`;
      await tx`create index if not exists technician_schedule_blocks_range on technician_schedule_blocks(organization_id,user_id,starts_at,ends_at)`;
      await tx`alter table appointment_proposals add column if not exists proposed_start_at timestamptz`;
      await tx`alter table appointment_proposals add column if not exists proposed_end_at timestamptz`;
      await tx`alter table appointment_proposals add column if not exists timezone text not null default 'America/Bogota'`;

      await tx`create or replace function r360_notify_changes() returns trigger language plpgsql as $$
       declare org text;
       begin
        org:=coalesce(to_jsonb(NEW)->>'organization_id',to_jsonb(OLD)->>'organization_id');
        if org is not null then
         perform pg_notify('r360_events',json_build_object('organization_id',org,'table',TG_TABLE_NAME,'operation',TG_OP)::text);
        end if;
        if TG_OP='DELETE' then return OLD; end if;
        return NEW;
       end;
      $$`;
      for (const table of ['service_orders','appointment_proposals','notification_outbox','whatsapp_messages','customers','service_payment_records','platform_commission_entries']) {
       await tx.unsafe('drop trigger if exists r360_'+table+'_notify on '+table);
       await tx.unsafe('create trigger r360_'+table+'_notify after insert or update or delete on '+table+' for each row execute function r360_notify_changes()');
      }
    });
  })().catch((error) => {
    schemaReady = null;
    throw error;
  });

  return schemaReady;
}
