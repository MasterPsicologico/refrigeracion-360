import { db } from "./db.js";

let schemaReady;

export async function ensureSchema() {
  if (schemaReady) return schemaReady;

  schemaReady = (async () => {
    const sql = db();
    await sql.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(36020261123)`;

      await tx`
        create table if not exists organizations (
          id uuid primary key default gen_random_uuid(),
          name text not null,
          created_at timestamptz not null default now()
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
        alter table whatsapp_conversations add column if not exists last_inbound_at timestamptz
      `;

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
    });
  })().catch((error) => {
    schemaReady = null;
    throw error;
  });

  return schemaReady;
}
