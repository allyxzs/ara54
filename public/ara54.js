/* ARA 54 RUM — tiny, dependency-free real-user telemetry. */
(() => {
  const cfg = window.ARA54 || {};
  if (!cfg.projectId || !cfg.endpoint || cfg.enabled === false) return;
  const endpoint = cfg.endpoint.replace(/\/$/, '') + '/v1/collect';
  const start = performance.now(), metrics = {lcp:0, cls:0, inp:0, load:0};
  const sessionKey = `ara54:${cfg.projectId}`;
  let sessionId;
  try { sessionId = sessionStorage.getItem(sessionKey) || (crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`); sessionStorage.setItem(sessionKey,sessionId); }
  catch { sessionId = `${Date.now()}-${Math.random()}`; }
  let engaged = 0, lastActive = Date.now(), sent = false;
  const browser = /Edg\//.test(navigator.userAgent)?'Edge':/Firefox\//.test(navigator.userAgent)?'Firefox':/Chrome\//.test(navigator.userAgent)?'Chrome':/Safari\//.test(navigator.userAgent)?'Safari':'other';
  const width = window.innerWidth;
  const device = width < 600 ? 'mobile' : width < 1024 ? 'tablet' : 'desktop';
  const dimensions = {browser, device, connection:navigator.connection?.effectiveType||'unknown', viewport:`${width}x${window.innerHeight}`};
  const observe = (type, callback, options={}) => { try { const observer = new PerformanceObserver(list => list.getEntries().forEach(callback)); observer.observe({type, buffered:true,...options}); } catch {} };
  observe('largest-contentful-paint', e => metrics.lcp = Math.round(e.startTime));
  observe('layout-shift', e => { if (!e.hadRecentInput) metrics.cls += e.value; });
  observe('event', e => { if (e.interactionId) metrics.inp = Math.max(metrics.inp, Math.round(e.duration)); }, {durationThreshold:40});
  window.addEventListener('load', () => { metrics.load=Math.round(performance.now()); }, {once:true});
  const touch = () => { const now=Date.now(); if (now-lastActive<15000) engaged += Math.min(now-lastActive,1000); lastActive=now; };
  ['pointerdown','keydown','scroll','touchstart'].forEach(name=>window.addEventListener(name,touch,{passive:true}));
  const transmit = type => {
    if (sent && type!=='leave') return;
    if (type==='leave') sent=true;
    const nav=performance.getEntriesByType('navigation')[0];
    const event={eventId:crypto.randomUUID?.(), projectId:cfg.projectId, type, timestamp:Date.now(), path:location.pathname, sessionId, metrics:{...metrics,load:metrics.load||Math.round(nav?.loadEventEnd||performance.now())},engagedMs:Math.round(engaged+Math.min(Date.now()-lastActive,1000)),dimensions,referrerHost:safeHost(document.referrer)};
    const body=JSON.stringify(event);
    if (navigator.sendBeacon) { const ok=navigator.sendBeacon(endpoint,new Blob([body],{type:'text/plain'})); if(ok)return; }
    fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain'},body,keepalive:true,mode:'cors'}).catch(()=>{});
  };
  function safeHost(value) { try { return value ? new URL(value).host : ''; } catch { return ''; } }
  transmit('pageview');
  document.addEventListener('visibilitychange',()=>{ if(document.visibilityState==='hidden') transmit('leave'); else {sent=false;lastActive=Date.now();} });
  window.addEventListener('pagehide',()=>transmit('leave'),{once:true});
})();
