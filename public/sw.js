const CACHE_VERSION='r360-static-v2';
const STATIC_CACHE=CACHE_VERSION+'-assets';
const SHELL_CACHE=CACHE_VERSION+'-shell';
const APP_SHELL=['/','/index.html','/manifest.webmanifest'];
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(SHELL_CACHE);
  await cache.addAll(APP_SHELL);
  await self.skipWaiting();
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith('r360-')&&!key.startsWith(CACHE_VERSION)).map(key=>caches.delete(key)));
  await self.clients.claim();
 })());
});
self.addEventListener('fetch',event=>{
 const request=event.request;
 const url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin)return;
 if(url.pathname.startsWith('/api/'))return;
 if(url.pathname.startsWith('/assets/')){
  event.respondWith((async()=>{
   const cache=await caches.open(STATIC_CACHE);
   const cached=await cache.match(request);
   if(cached)return cached;
   const response=await fetch(request);
   if(response.ok)cache.put(request,response.clone());
   return response;
  })());
  return;
 }
 if(request.mode==='navigate'){
  event.respondWith((async()=>{
   try{
    const response=await fetch(request);
    if(response.ok){const cache=await caches.open(SHELL_CACHE);cache.put('/index.html',response.clone());}
    return response;
   }catch{
    return (await caches.match('/index.html'))||Response.error();
   }
  })());
  return;
 }
 if(url.pathname==='/manifest.webmanifest'||url.pathname.startsWith('/icons/')){
  event.respondWith((async()=>{
   const cache=await caches.open(SHELL_CACHE);
   const cached=await cache.match(request);
   const update=fetch(request).then(response=>{if(response.ok)cache.put(request,response.clone());return response}).catch(()=>cached);
   return cached||update;
  })());
 }
});
self.addEventListener('push',event=>{
 let data={};
 try{data=event.data?event.data.json():{}}catch{data={body:event.data?.text?.()||''}}
 const title=data.title||'Refrigeración 360';
 const options={body:data.body||'Tienes una actualización de tu alquiler.',icon:'/icons/icon-192.png',badge:'/icons/icon-192.png',tag:data.tag||'r360-rental-update',renotify:true,vibrate:[200,100,200],data:{url:data.url||'/'}};
 event.waitUntil(self.registration.showNotification(title,options));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const target=event.notification.data?.url||'/';
 event.waitUntil((async()=>{
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of windows){if('focus'in client){await client.focus();if('navigate'in client)await client.navigate(target);return}}
  if(self.clients.openWindow)await self.clients.openWindow(target)
 })())
});
