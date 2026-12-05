/* Retire the pre-Launcher root worker. Never intercept Launcher requests. */
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith("sysone-public-"))await caches.delete(name);
 await self.clients.claim();
 await self.registration.unregister();
})()));
