import {createHash} from 'node:crypto';
import {db} from '../_lib/db.js';
import {ensureSchema} from '../_lib/schema.js';
import {ensureRentalSchema} from '../_lib/rental-schema.js';
import {handler,only} from '../_lib/auth.js';
const clean=(v,max=160)=>typeof v==='string'?v.trim().slice(0,max):'';
export default handler(async(req,res)=>{
 await ensureSchema();await ensureRentalSchema();
 const sql=db();
 if(req.method==='GET'){
  const rows=await sql`select b.id as business_id,b.name as business_name,b.service_city as city,b.service_department as department,b.service_latitude as latitude,b.service_longitude as longitude,b.is_default
   from rental_businesses b where b.active=true and b.service_area_enabled=true and coalesce(b.service_city,'')<>'' and coalesce(b.service_department,'')<>'' order by b.is_default desc,b.name`;
  const cities=[...new Map(rows.map(x=>[(x.city+'|'+x.department).toLocaleLowerCase('es'),{city:x.city,department:x.department,latitude:x.latitude,longitude:x.longitude,business_id:x.business_id,business_name:x.business_name}])).values()];
  return res.status(200).json({cities,default_city:cities.find(x=>x.city.toLowerCase()==='aguachica'&&x.department.toLowerCase()==='cesar')||cities[0]||null});
 }
 if(!only(req,res,'POST'))return;
 const body=req.body||{},name=clean(body.name,100),phone=clean(body.whatsapp,32),address=clean(body.address,300),city=clean(body.city,100),department=clean(body.department,100);
 const whatsappOptIn=body.whatsapp_opt_in===true;
 const lat=body.latitude==null||body.latitude===''?null:Number(body.latitude),lng=body.longitude==null||body.longitude===''?null:Number(body.longitude);
 if(name.length<2||phone.replace(/\D/g,'').length<8||address.length<5||city.length<2||department.length<2)return res.status(400).json({error:'Completa nombre, dirección, WhatsApp y ciudad.'});
 if((lat===null)!==(lng===null)||(lat!==null&&(!Number.isFinite(lat)||lat < -90||lat>90||!Number.isFinite(lng)||lng < -180||lng>180)))return res.status(400).json({error:'La ubicación GPS no es válida.'});
 const [business]=await sql`select id,organization_id,name from rental_businesses where active=true and service_area_enabled=true and lower(service_city)=lower(${city}) and lower(service_department)=lower(${department}) order by is_default desc,created_at asc limit 1`;
 if(!business)return res.status(409).json({error:'Todavía no hay una empresa habilitada para prestar servicio en esa ciudad.'});
 const ip=String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'').split(',')[0].trim();
 const fingerprint=createHash('sha256').update(ip+'|r360-rental-public').digest('hex').slice(0,20),source='public_landing:'+fingerprint;
 const [rate]=await sql`select count(*)::int as total from rental_public_requests where source=${source} and created_at>now()-interval '15 minutes'`;
 if(Number(rate?.total||0)>=5)return res.status(429).json({error:'Recibimos varias solicitudes desde esta conexión. Espera unos minutos e inténtalo de nuevo.'});
 const [created]=await sql`insert into rental_public_requests(organization_id,rental_business_id,customer_name,phone,address,city,department,latitude,longitude,whatsapp_opt_in,source)
  values(${business.organization_id},${business.id},${name},${phone},${address},${city},${department},${lat},${lng},${whatsappOptIn},${source}) returning id,status,created_at`;
 return res.status(201).json({request:{id:created.id,status:created.status,created_at:created.created_at},business:{name:business.name},message:'Solicitud recibida. La empresa se comunicará contigo por WhatsApp.'});
});
