import {db} from './db.js';

let schemaReady;
export async function ensurePlatformSuperAdminSchema(){
 if(!schemaReady){
  schemaReady=(async()=>{
   const sql=db();
   await sql`create table if not exists platform_super_admins(
    user_id uuid primary key references users(id) on delete cascade,
    username text not null,
    active boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
   )`;
   await sql`create index if not exists platform_super_admins_active on platform_super_admins(active,user_id)`;
  })().catch(error=>{schemaReady=null;throw error});
 }
 await schemaReady;
 const configuredUsername=String(process.env.PLATFORM_SUPER_ADMIN_USERNAME||'').trim();
 if(configuredUsername){
  const sql=db();
  await sql`insert into platform_super_admins(user_id,username,active)
   select id,username,true from users where lower(username)=lower(${configuredUsername}) and active=true
   on conflict(user_id) do update set username=excluded.username,active=true,updated_at=now()`;
 }
}
export async function isPlatformSuperAdmin(user){
 const configuredUsername=String(process.env.PLATFORM_SUPER_ADMIN_USERNAME||'').trim();
 if(!configuredUsername||!user?.username)return false;
 // The authenticated database user is already verified by requireUser(). Matching the configured
 // platform username preserves the grant rule without running DDL or an extra query on every boot.
 return String(user.username).toLowerCase()===configuredUsername.toLowerCase();
}
export async function requirePlatformSuperAdmin(user){
 if(!await isPlatformSuperAdmin(user))throw Object.assign(new Error('Esta sección es exclusiva del súper administrador de la plataforma.'),{status:403});
}
