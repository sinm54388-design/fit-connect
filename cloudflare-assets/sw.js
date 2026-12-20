// FIT-CONNECT: do not cache medical/body records, authenticated pages, or API traffic.
// This service worker exists only for installability and always uses the network.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
// Keep notification contents generic: no member name, workout, or feedback text on lock screens.
self.addEventListener('push', event => {
  let data={};try{data=event.data?.json()||{}}catch{}
  const body={pt:'새 PT 일지를 확인해 보세요.',homework:'개인운동 일지를 확인해 보세요.',feedback:'새 코치 피드백을 확인해 보세요.'}[data.kind]||'FIT-CONNECT에 새로운 소식이 있어요.';
  const tag=/^fit-(pt|homework|feedback)-\d{4}-\d{2}-\d{2}$/.test(data.tag||'')?data.tag:'fit-update';
  event.waitUntil(self.registration.showNotification('FIT-CONNECT',{body,tag,icon:'/fit-icon-192.png',badge:'/fit-icon-192.png'}));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  // Do not focus arbitrary member tabs or put credentials in notification links.
  event.waitUntil(self.clients.openWindow('/'));
});
