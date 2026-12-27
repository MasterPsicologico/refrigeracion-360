import {apiUrl} from './api-url.js';
export const rentalApi=async(path,options={})=>{const r=await fetch(apiUrl('/api'+path),{credentials:'include',headers:{'Content-Type':'application/json',...(options.headers||{})},...options});const d=await r.json().catch(()=>({}));if(!r.ok){const error=new Error(d.error||'No fue posible completar la operación.');error.status=r.status;throw error}return d};
