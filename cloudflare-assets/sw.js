// FIT-CONNECT: do not cache medical/body records, authenticated pages, or API traffic.
// This service worker exists only for installability and always uses the network.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
// Keep notification contents generic: no member name, workout, or feedback text on lock screens.
self.addEventListener('push', event => {
  let data={};try{data=event.data?.json()||{}}catch{}
  const body={pt:'오늘의 PT 기록이 업데이트됐어요.',homework:'오늘의 운동 일지가 업데이트됐어요.',feedback:'코치 피드백이 도착했어요.'}[data.kind]||'새로운 업데이트가 있어요.';
  const tag=/^fit-(pt|homework|feedback)-\d{4}-\d{2}-\d{2}$/.test(data.tag||'')?data.tag:'fit-update';
  event.waitUntil(self.registration.showNotification('FIT-CONNECT',{body,tag,icon:'/fit-icon-192.png?v=20261222',badge:'/fit-icon-192.png?v=20261222',data:{url:'/'},renotify:false,requireInteraction:false}));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  // Do not focus arbitrary member tabs or put credentials in notification links.
  event.waitUntil(self.clients.openWindow(event.notification.data?.url||'/'));
});
