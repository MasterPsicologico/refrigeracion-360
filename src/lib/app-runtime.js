import { apiUrl } from './api-url.js';
export async function showSafeNotification(title,body){try{if(!('Notification'in window)||Notification.permission!=='granted')return false;if(!('serviceWorker'in navigator))return false;let registration=await navigator.serviceWorker.getRegistration();if(!registration){try{registration=await navigator.serviceWorker.register('/sw.js')}catch{return false}}if(!registration)return false;await registration.showNotification(title,{body,icon:'/favicon.ico',badge:'/favicon.ico',tag:'r360-order-update',renotify:true});return true}catch{return false}}
export async function imageToDataUrl(file){
 return new Promise((resolve,reject)=>{
  const objectUrl=URL.createObjectURL(file),img=new Image();
  img.onload=()=>{
   URL.revokeObjectURL(objectUrl);
   try{
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    if(!ctx)throw new Error('El navegador no pudo preparar la fotografía.');
    let edge=Math.min(512,Math.max(img.naturalWidth,img.naturalHeight)),quality=.82,data='';
    for(let attempt=0;attempt<8;attempt++){
     const scale=Math.min(1,edge/Math.max(img.naturalWidth,img.naturalHeight));
     canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
     canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
     ctx.clearRect(0,0,canvas.width,canvas.height);
     ctx.drawImage(img,0,0,canvas.width,canvas.height);
     data=canvas.toDataURL('image/jpeg',quality);
     if(data.length<=480000)break;
     if(quality>.68)quality-=.06;else edge=Math.max(320,Math.round(edge*.88));
    }
    if(!data||data.length>600000)throw new Error('No fue posible comprimir la foto al tamaño permitido. Intenta con otra imagen.');
    resolve(data);
   }catch(error){reject(error)}
  };
  img.onerror=()=>{URL.revokeObjectURL(objectUrl);reject(new Error('No se pudo abrir la imagen. Selecciona una foto JPG, PNG o WebP válida.'))};
  img.src=objectUrl;
 });
}
export const todayInBogota=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const dateOnly=value=>{if(!value)return '';if(value instanceof Date&&!Number.isNaN(value.getTime()))return value.toISOString().slice(0,10);if(typeof value==='string'){const match=value.match(/^(\d{4}-\d{2}-\d{2})/);return match?match[1]:''}return ''};
export const timeInBogota=value=>new Intl.DateTimeFormat('en-GB',{timeZone:'America/Bogota',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value));
export const formatDateOnly=value=>{const date=dateOnly(value);if(!date)return 'No registrada';const parsed=new Date(date+'T12:00:00');return Number.isNaN(parsed.getTime())?'No registrada':parsed.toLocaleDateString('es-CO')};
export const money=n=>new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:0}).format(Number(n)||0);
export async function api(path,options={}){let r;try{r=await fetch(apiUrl('/api'+path),{...options,credentials:'include',headers:{'Content-Type':'application/json',...(options.headers||{})}})}catch(e){throw new Error('No se pudo conectar con /api'+path+' ('+(e?.message||'fallo de red')+'). La comprobación de PostgreSQL puede estar correcta y aun así fallar esta ruta. Comprueba la sesión y el despliegue de la API.')}const raw=await r.text();let d;try{d=raw?JSON.parse(raw):{}}catch{const type=r.headers.get('content-type')||'respuesta no JSON';throw new Error('La API respondió HTTP '+r.status+' en '+path+' ('+type+'). Revisa las rutas de Vercel y el despliegue.')}if(!r.ok)throw new Error(d.error||('Error HTTP '+r.status+' en '+path));return d}
