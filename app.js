/* Time Lens demo - pick a year, look around (Google Street View history) */
const $ = (s) => document.querySelector(s);
const FEATURED = [
  { name: 'Mexico Beach, FL', sub: 'Before & after Hurricane Michael (2018)', tag: '12 years', lat: 29.951995, lng: -85.424608, heading: 120, wide: true, bg: 'linear-gradient(135deg,#3b6d8f,#1a2f45 60%,#0d0a07)' },
  { name: 'Destin Harbor, FL', sub: 'The HarborWalk through the years', tag: '8 years', lat: 30.393438, lng: -86.495655, heading: 200, bg: 'linear-gradient(135deg,#1f7a7a,#123a46)' },
  { name: 'Front Beach Rd, PCB', sub: 'Panama City Beach strip since 2007', tag: '10 years', lat: 30.176576, lng: -85.805321, heading: 90, bg: 'linear-gradient(135deg,#c4664a,#4a2216)' },
  { name: 'Downtown Panama City', sub: 'Harrison Ave, before & after Michael', tag: '9 years', lat: 30.15779, lng: -85.660347, heading: 0, bg: 'linear-gradient(135deg,#7a5a2f,#2c1d0e)' },
  { name: 'Seaside, 30A', sub: 'The famous town square', tag: '5 years', lat: 30.323175, lng: -86.139338, heading: 140, bg: 'linear-gradient(135deg,#e4a96b,#6b3d1c)' },
  { name: 'Times Square, NYC', sub: 'Billboards change every year', tag: '13 years', lat: 40.758047, lng: -73.985501, heading: 20, bg: 'linear-gradient(135deg,#7a2fa0,#1d0d2c)' },
  { name: 'Las Vegas Strip', sub: 'Watch the Strip transform since 2007', tag: '16 years', lat: 36.112609, lng: -115.172811, heading: 0, bg: 'linear-gradient(135deg,#c43a6b,#2c0d1b)' },
  { name: 'Broadway, Nashville', sub: 'Honky-tonk row since 2007', tag: '13 years', lat: 36.161254, lng: -86.777354, heading: 240, bg: 'linear-gradient(135deg,#3a7ac4,#0d1b2c)' }
];

let gmReady = false, sv, years = [], cur = -1, place = { name: '', sub: '' };
let compare = false, camera = false, camStream = null;

/* ---------- settings: live mode turns on when a Google Maps key is present ---------- */
const CFG = window.TL_CONFIG || {};
const qsKey = new URLSearchParams(location.search).get('key');
const store = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} } };
if (qsKey) store.set('tl_key', qsKey);
const KEY = CFG.mapsKey || qsKey || store.get('tl_key');
let LIVE = !!KEY;
document.documentElement.classList.toggle('live', LIVE);
window.gm_authFailure = () => {
  // bad/blocked key: fall back to the free viewer so the app keeps working
  LIVE = false; document.documentElement.classList.remove('live'); store.set('tl_key', '');
  updateCompassLabel();
  if (years.length && cur >= 0) pick(cur);
};
(() => {
  const sc = document.createElement('script');
  sc.async = true;
  sc.src = `https://maps.googleapis.com/maps/api/js?callback=onMapsReady&v=weekly&loading=async${KEY ? '&key=' + encodeURIComponent(KEY) : ''}`;
  document.head.appendChild(sc);
})();
window.onMapsReady = () => { gmReady = true; sv = new google.maps.StreetViewService(); };

/* ---------- home ---------- */
$('#featured').innerHTML = FEATURED.map((f, i) => `<button class="fcard ${f.wide ? 'wide' : ''}" data-i="${i}" style="background:${f.bg}"><span class="tag">${f.tag}</span><span class="tx"><b>${f.name}</b><small>${f.sub}</small></span></button>`).join('');
$('#featured').addEventListener('click', (e) => {
  const c = e.target.closest('.fcard'); if (!c) return;
  const f = FEATURED[+c.dataset.i];
  open({ lat: f.lat, lng: f.lng }, f.name, f.sub, f.heading);
});
$('#useLoc').addEventListener('click', () => {
  if (!navigator.geolocation) return sheet('Location not available', 'Your browser does not share location. Try searching a place instead.');
  loading('Finding you…');
  navigator.geolocation.getCurrentPosition(
    (p) => { closeSheet(); open({ lat: p.coords.latitude, lng: p.coords.longitude }, 'Where you are now', 'Nearest street view', null, true); },
    () => sheet('Location is off', 'Allow location for this site in your phone settings, or search a place instead.'),
    { enableHighAccuracy: true, timeout: 12000 });
});
$('#searchForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = $('#searchIn').value.trim(); if (!q) return;
  $('#results').innerHTML = '<div class="spin"></div>';
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`, { headers: { 'Accept-Language': 'en' } });
    const list = await r.json();
    $('#results').innerHTML = list.length ? list.map((x) => {
      const [name, ...rest] = x.display_name.split(', ');
      return `<button data-lat="${x.lat}" data-lng="${x.lon}" data-name="${name.replace(/"/g, '')}" data-sub="${rest.slice(0, 3).join(', ').replace(/"/g, '')}">${name}<small>${rest.slice(0, 3).join(', ')}</small></button>`;
    }).join('') : '<p class="note">No places found. Try a full address or a town name.</p>';
  } catch { $('#results').innerHTML = '<p class="note">Search is busy right now. Try again in a moment.</p>'; }
});
$('#results').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-lat]'); if (!b) return;
  open({ lat: +b.dataset.lat, lng: +b.dataset.lng }, b.dataset.name, b.dataset.sub);
});

/* ---------- viewer (Google's free Street View embed, one per year) ---------- */
function dateOf(t) { return Object.values(t).find((v) => v instanceof Date); }
function fmt(d) { return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }); }
let spot = null, heading = 0;
const embed = (pano, h, p = 0) => `https://www.google.com/maps/embed?pb=!4v${Date.now()}!6m8!1m7!1s${encodeURIComponent(pano)}!2m2!1d${spot.lat}!2d${spot.lng}!3f${Math.round(h)}!4f${p}!5f0.78`;
let gThen = null, gNow = null, syncing = false;
function ensureLive() {
  if (gThen || !LIVE) return;
  const o = { addressControl: false, fullscreenControl: false, motionTracking: false, motionTrackingControl: false, zoomControl: false, panControl: false, showRoadLabels: false, enableCloseButton: false, linksControl: true, clickToGo: true };
  gThen = new google.maps.StreetViewPanorama($('#gThen'), o);
  gNow = new google.maps.StreetViewPanorama($('#gNow'), { ...o, linksControl: false, clickToGo: false });
  const sync = (a, b) => a.addListener('pov_changed', () => { if (syncing || !compare) return; syncing = true; b.setPov(a.getPov()); syncing = false; });
  sync(gThen, gNow); sync(gNow, gThen);
}
function show(frame, pano, h) {
  if (LIVE) {
    ensureLive();
    const p = frame === '#fThen' ? gThen : gNow;
    if (p.getPano() !== pano) { const pov = p.getPano() ? p.getPov() : { heading: h, pitch: 0 }; p.setPano(pano); p.setPov(pov); }
    if (frame === '#fNow' && gThen.getPov()) p.setPov(gThen.getPov());
    return;
  }
  const f = $(frame); const u = embed(pano, h); if (f.dataset.pano === pano && f.dataset.h === String(Math.round(h))) return; f.dataset.pano = pano; f.dataset.h = String(Math.round(h)); f.src = u;
}
function currentHeading() { return LIVE && gThen && gThen.getPov() ? gThen.getPov().heading : heading; }
function currentPitch() { return LIVE && gThen && gThen.getPov() ? gThen.getPov().pitch : 0; }

function open(loc, name, sub, hd = null, fromGps = false) {
  if (!gmReady) { loading('Loading maps…'); return setTimeout(() => open(loc, name, sub, hd, fromGps), 500); }
  loading('Opening the time machine…');
  sv.getPanorama({ location: loc, radius: fromGps ? 150 : 100, source: google.maps.StreetViewSource.GOOGLE, preference: google.maps.StreetViewPreference.NEAREST }, (d, s) => {
    if (s !== 'OK') return sheet('No street views here yet', 'Google hasn\'t driven this exact spot. Try a nearby street, a town center, or one of the featured time trips.');
    closeSheet();
    place = { name, sub };
    spot = { lat: d.location.latLng.lat(), lng: d.location.latLng.lng() };
    heading = hd != null ? hd : (d.links && d.links[0] ? d.links[0].heading : 0);
    $('#home').hidden = true; $('#viewer').hidden = false;
    $('#placeName').textContent = name; $('#placeSub').textContent = d.location.description || sub || '';
    const list = (d.time || []).map((t) => ({ pano: t.pano, date: dateOf(t) })).filter((y) => y.date).sort((a, b) => a.date - b.date);
    if (!list.length) list.push({ pano: d.location.pano, date: new Date((d.imageDate || '2020-01') + '-02') });
    years = list; cur = -1;
    renderYears();
    $('#fNow').dataset.pano = '';
    if (LIVE) { ensureLive(); gThen.setPano(years[0].pano); gThen.setPov({ heading, pitch: 0 }); }
    pick(0);
    loadPhotos();
    $('#tlCount').textContent = years.length > 1 ? `${years.length} years of history here` : 'Only one year here so far';
    toast(years.length > 1 ? `Oldest view: ${fmt(years[0].date)}. Tap a year to time-travel, drag to look around.` : 'Only one year here. Try a featured spot for more history.');
  });
}

function renderYears() {
  const locked = `<button class="yr era ph" data-era="photos"><b>📷 Old</b><small id="phCount">photos</small></button>${ERAS.map((e) => `<button class="yr era ai" data-era="${e.id}"><b>${e.label}</b><small>✨ AI</small></button>`).join('')}`;
  $('#years').innerHTML = locked + years.map((y, i) => `<button class="yr" data-i="${i}"><b>${y.date.getFullYear()}</b><small>${y.date.toLocaleDateString('en-US', { month: 'short' })}${i === years.length - 1 ? ' · latest' : ''}</small></button>`).join('');
}

let warpT = null, warpRaf = null;
function warp(fromY, toY) {
  if (fromY === toY) return;
  const w = $('#warp'), v = $('#viewer');
  w.classList.remove('on'); void w.offsetWidth; w.classList.add('on'); v.classList.add('warping');
  $('#warpSub').textContent = toY < fromY ? 'Traveling back in time…' : 'Traveling forward in time…';
  const t0 = performance.now(), dur = 900;
  cancelAnimationFrame(warpRaf);
  const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); $('#warpYear').textContent = Math.round(fromY + (toY - fromY) * e); if (k < 1) warpRaf = requestAnimationFrame(step); };
  warpRaf = requestAnimationFrame(step);
  try { navigator.vibrate && navigator.vibrate([12, 40, 12]); } catch {}
  clearTimeout(warpT); warpT = setTimeout(() => { v.classList.remove('warping'); w.classList.remove('on'); }, 1600);
}
function pick(i) {
  const prevY = cur >= 0 && years[cur] ? years[cur].date.getFullYear() : null;
  if (prevY != null && years[i] && i !== cur) warp(prevY, years[i].date.getFullYear());
  cur = i;
  const y = years[i], last = years[years.length - 1];
  show('#fThen', y.pano, heading);
  if (compare) show('#fNow', last.pano, heading);
  $('#yearBig').textContent = y.date.getFullYear();
  const ago = new Date().getFullYear() - y.date.getFullYear();
  $('#yearSmall').textContent = fmt(y.date) + (i === years.length - 1 ? ' · latest' : ago > 0 ? ` · ${ago} years ago` : '');
  $('#tagThen').textContent = 'THEN · ' + fmt(y.date);
  $('#tagNow').textContent = 'NOW · ' + fmt(last.date);
  $('#blendYear').textContent = y.date.getFullYear();
  document.querySelectorAll('.yr[data-i]').forEach((b) => b.classList.toggle('on', +b.dataset.i === i));
  const on = document.querySelector('.yr.on'); if (on) on.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
}

$('#years').addEventListener('click', (e) => {
  const b = e.target.closest('.yr'); if (!b) return;
  if (b.dataset.era === 'photos') return openPhotos();
  if (b.dataset.era) return recreate(ERAS.find((e) => e.id === b.dataset.era));
  pick(+b.dataset.i);
});

$('#back').addEventListener('click', () => {
  setCompare(false); setCamera(false); setLiveLook(false);
  $('#viewer').hidden = true; $('#home').hidden = false;
  $('#fThen').src = 'about:blank'; $('#fThen').dataset.pano = ''; $('#fNow').src = 'about:blank'; $('#fNow').dataset.pano = '';
});
$('#shareBtn').addEventListener('click', async () => {
  const text = `Look at ${place.name} in ${years[cur] ? years[cur].date.getFullYear() : ''} on Time Lens`;
  try { if (navigator.share) await navigator.share({ title: 'Time Lens', text, url: location.href }); else { await navigator.clipboard.writeText(location.href); toast('Link copied'); } } catch {}
});

/* ---------- face my way (point the view where the phone faces) ---------- */
function readHeading(timeoutMs = 2500) {
  return new Promise((resolve) => {
    let done = false;
    const fin = (v) => { if (done) return; done = true; removeEventListener('deviceorientationabsolute', h); removeEventListener('deviceorientation', h); resolve(v); };
    const h = (e) => {
      const v = e.webkitCompassHeading != null ? e.webkitCompassHeading : (e.absolute || e.type === 'deviceorientationabsolute') && e.alpha != null ? 360 - e.alpha : null;
      if (v != null) fin((v + (screen.orientation ? screen.orientation.angle || 0 : 0) + 360) % 360);
    };
    addEventListener('deviceorientationabsolute', h); addEventListener('deviceorientation', h);
    setTimeout(() => fin(null), timeoutMs);
  });
}
async function faceMyWay() {
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    try { const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') return sheet('Motion access needed', 'Allow motion & orientation access so the view can face the same way as your phone.'); } catch { return; }
  }
  $('#tCompass').classList.add('on');
  const h = await readHeading();
  $('#tCompass').classList.remove('on');
  if (h == null) return toast('Face-my-way uses your phone\'s compass. On a computer, drag the picture to look around.');
  heading = h;
  const dirs = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  pick(cur);
  toast(`Now facing ${dirs[Math.round(h / 45) % 8]}, same as your phone`);
}
/* ---------- live look (keyed mode): the street turns with your phone in real time ---------- */
let liveLook = false, lastH = null, lastP = 0;
function onLiveOrient(e) {
  let h = e.webkitCompassHeading != null ? e.webkitCompassHeading : (e.absolute || e.type === 'deviceorientationabsolute') && e.alpha != null ? 360 - e.alpha : null;
  if (h == null) return;
  h = (h + (screen.orientation ? screen.orientation.angle || 0 : 0) + 360) % 360;
  const p = e.beta != null ? Math.max(-50, Math.min(50, e.beta - 90)) : 0;
  if (lastH != null) { const d = ((h - lastH + 540) % 360) - 180; h = (lastH + d * .3 + 360) % 360; }
  lastH = h; lastP = lastP + (p - lastP) * .3;
  heading = h;
  if (gThen) gThen.setPov({ heading: h, pitch: lastP });
  if (gNow && compare) gNow.setPov({ heading: h, pitch: lastP });
  updateArrow(h);
}
async function setLiveLook(on) {
  if (on) {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      try { const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') return sheet('Motion access needed', 'Allow motion & orientation access so the street turns with your phone.'); } catch { return; }
    }
    lastH = null;
    addEventListener('deviceorientationabsolute', onLiveOrient); addEventListener('deviceorientation', onLiveOrient);
    toast('Turn your phone to look around');
  } else {
    removeEventListener('deviceorientationabsolute', onLiveOrient); removeEventListener('deviceorientation', onLiveOrient);
  }
  liveLook = on; $('#tCompass').classList.toggle('on', on);
}
function updateCompassLabel() {
  $('#tCompassLbl').textContent = LIVE ? 'Live look' : 'Face my way';
  $('#tCompassSub').textContent = LIVE ? 'turn your phone' : 'match where you face';
}
updateCompassLabel();
$('#tCompass').addEventListener('click', () => (LIVE ? setLiveLook(!liveLook) : faceMyWay()));

/* ---------- compare (then vs now) ---------- */
function setCompare(on) {
  if (on && years.length < 2) return toast('Only one year here, nothing to compare yet.');
  if (on && camera) setCamera(false);
  compare = on;
  $('#viewer').classList.toggle('compare', on);
  $('#tCompare').classList.toggle('on', on);
  if (on) {
    if (cur === years.length - 1) pick(0); else pick(cur);
    if (LIVE) setTimeout(() => { google.maps.event.trigger(gThen, 'resize'); google.maps.event.trigger(gNow, 'resize'); gNow.setPov(gThen.getPov()); }, 80);
    toast(LIVE ? `${years[cur].date.getFullYear()} on top, today below. Both turn together.` : `${years[cur].date.getFullYear()} on top, today below. Drag each one to look around.`);
  }
}
$('#tCompare').addEventListener('click', () => setCompare(!compare));

/* ---------- camera blend (past over the live camera) ---------- */
async function setCamera(on) {
  if (on) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return toast('Camera not available in this browser.');
    try { camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); }
    catch { return sheet('Camera access needed', 'Allow camera access so the past can be blended over your live view.'); }
    $('#cam').srcObject = camStream;
    if (compare) setCompare(false);
    $('#blendBox').hidden = false;
    applyBlend();
    LIVE ? setLiveLook(true) : faceMyWay();
    toast('Slide to blend the past over your live camera');
  } else {
    if (camStream) camStream.getTracks().forEach((t) => t.stop());
    camStream = null; $('#cam').srcObject = null; $('#blendBox').hidden = true;
  }
  camera = on; $('#viewer').classList.toggle('camera', on); $('#tCamera').classList.toggle('on', on);
}
function applyBlend() { $('#viewer').style.setProperty('--blend', ($('#blend').value / 100).toFixed(2)); }
$('#blend').addEventListener('input', applyBlend);
$('#tCamera').addEventListener('click', () => setCamera(!camera));

/* ---------- historic photos (public archives via Wikimedia Commons) ---------- */
const ERAS = [
  { id: '1920s', label: '1920s', prompt: 'the 1920s: Ford Model T era vehicles, dirt or brick road where plausible, early 20th century buildings, black and white silver gelatin photograph with scratches and grain' },
  { id: '1950s', label: '1950s', prompt: 'the 1950s: period cars from the 1950s, era-appropriate storefronts, signage and clothing, no modern buildings, phones or LED signs, shot like a 1950s Kodachrome color photograph with soft grain' },
  { id: '1970s', label: '1970s', prompt: 'the 1970s: 1970s cars, faded warm film colors, period signs and fashion, no modern technology, shot on 1970s 35mm film' }
];
let photos = [], photosFor = '';
const toRad = (d) => d * Math.PI / 180;
function distBear(a, b) {
  const R = 6371e3, f1 = toRad(a.lat), f2 = toRad(b.lat), dl = toRad(b.lng - a.lng), df = toRad(b.lat - a.lat);
  const x = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
  const d = 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  const y = Math.sin(dl) * Math.cos(f2), z = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return { d, b: (Math.atan2(y, z) * 180 / Math.PI + 360) % 360 };
}
const strip = (h) => { const d = document.createElement('div'); d.innerHTML = h || ''; return d.textContent.trim(); };
async function commons(params) {
  const p = new URLSearchParams({ action: 'query', format: 'json', origin: '*', prop: 'imageinfo|coordinates', iiprop: 'url|extmetadata|mime', iiurlwidth: '900', iiextmetadatafilter: 'DateTimeOriginal|ObjectName|LicenseShortName|Artist|ImageDescription', ...params });
  const r = await fetch('https://commons.wikimedia.org/w/api.php?' + p); const j = await r.json();
  return Object.values((j.query && j.query.pages) || {});
}
let photosPromise = null;
function loadPhotos() {
  const key = spot.lat.toFixed(3) + ',' + spot.lng.toFixed(3);
  if (photosFor === key && photosPromise) return photosPromise;
  photosFor = key; photos = [];
  photosPromise = fetchPhotos();
  return photosPromise;
}
async function fetchPhotos() {
  const set = $('#phCount'); if (set) set.textContent = 'searching…';
  try {
    let town = '';
    try { const rv = await (await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&zoom=10&lat=${spot.lat}&lon=${spot.lng}`)).json(); const a = rv.address || {}; town = [a.city || a.town || a.village || a.county, a.state].filter(Boolean).join(' '); } catch {}
    const lists = await Promise.all([
      commons({ generator: 'geosearch', ggscoord: `${spot.lat}|${spot.lng}`, ggsradius: '10000', ggslimit: '400', ggsnamespace: '6' }),
      town ? commons({ generator: 'search', gsrsearch: `${town} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '200' }) : []
    ]);
    const seen = new Set();
    for (const pg of lists.flat()) {
      if (seen.has(pg.pageid)) continue; seen.add(pg.pageid);
      const ii = (pg.imageinfo || [])[0]; if (!ii || !/^image\/(jpeg|png|tiff|webp|gif)/.test(ii.mime || '') || !ii.thumburl) continue;
      const md = ii.extmetadata || {};
      const m = strip(md.DateTimeOriginal && md.DateTimeOriginal.value).match(/(1[89]\d\d)/);
      if (!m || +m[1] >= 2000) continue;
      const c = (pg.coordinates || [])[0];
      const db = c ? distBear(spot, { lat: c.lat, lng: c.lon }) : null;
      if (db && db.d > 15000) continue;
      photos.push({ year: +m[1], title: strip(md.ObjectName && md.ObjectName.value) || pg.title.replace(/^File:|\.\w+$/g, ''), desc: strip(md.ImageDescription && md.ImageDescription.value).slice(0, 220), credit: [strip(md.Artist && md.Artist.value), strip(md.LicenseShortName && md.LicenseShortName.value)].filter(Boolean).join(' · '), thumb: ii.thumburl || ii.url, url: ii.descriptionurl, lat: c && c.lat, lng: c && c.lon, dist: db ? db.d : null, bear: db ? db.b : null });
    }
    photos.sort((a, b) => (a.dist == null) - (b.dist == null) || (a.dist || 0) - (b.dist || 0) || a.year - b.year);
    photos = photos.slice(0, 40);
  } catch { photos = []; }
  const c = $('#phCount'); if (c) c.textContent = photos.length ? `${photos.length} found` : 'none yet';
}
async function openPhotos() {
  $('#photos').hidden = false;
  $('#phList').innerHTML = '<div class="ph-empty"><div class="spin"></div></div>'; await loadPhotos();
  const km = (m) => m == null ? 'in this area' : m < 1000 ? `${Math.round(m)} m away` : `${(m / 1000).toFixed(1)} km away`;
  $('#phList').innerHTML = photos.length ? photos.map((p, i) => `<button class="ph-card" data-i="${i}"><img src="${p.thumb}" alt="" loading="lazy" onerror="this.closest('.ph-card').remove()"><div><b>${p.year}</b><small>${p.title}</small><small>${km(p.dist)}</small></div></button>`).join('')
    : '<p class="ph-empty">No public archive photos are tagged at this exact spot yet. In the full app, local historical societies and users can add old photos here, and the AI years fill the gaps. Try Pensacola, Apalachicola or Times Square to see old photos.</p>';
}
$('#phClose').addEventListener('click', () => { $('#photos').hidden = true; });
$('#phList').addEventListener('click', (e) => { const b = e.target.closest('.ph-card'); if (b) openPhoto(photos[+b.dataset.i]); });
let pvPhoto = null, pvStream = null;
function openPhoto(p) {
  pvPhoto = p;
  $('#pvImg').src = p.thumb; $('#pvTitle').textContent = `${p.year} · ${p.title}`;
  $('#pvMeta').innerHTML = `${p.desc ? p.desc + '<br>' : ''}${p.credit} · <a href="${p.url}" target="_blank" rel="noopener" style="color:var(--amber)">source</a>`;
  $('#pvArrow').hidden = p.bear == null; $('#pvBlendY').textContent = p.year;
  $('#photoView').hidden = false;
  if (p.bear != null && !liveLook) startArrowCompass();
  updateArrow(heading);
}
let arrowListening = false;
function startArrowCompass() {
  if (arrowListening) return; arrowListening = true;
  const f = (e) => { const v = e.webkitCompassHeading != null ? e.webkitCompassHeading : (e.absolute || e.type === 'deviceorientationabsolute') && e.alpha != null ? 360 - e.alpha : null; if (v != null) updateArrow((v + 360) % 360); };
  addEventListener('deviceorientationabsolute', f); addEventListener('deviceorientation', f);
}
function updateArrow(h) {
  if (!pvPhoto || pvPhoto.bear == null || $('#photoView').hidden) return;
  const rel = ((pvPhoto.bear - h + 540) % 360) - 180;
  $('#pvArrow i').style.transform = `rotate(${rel}deg)`;
  $('#pvArrowTxt').textContent = Math.abs(rel) < 20 ? 'It was taken right ahead of you' : `Turn ${rel > 0 ? 'right' : 'left'} ${Math.round(Math.abs(rel))}°`;
}
$('#pvClose').addEventListener('click', closePhoto);
function closePhoto() { $('#photoView').hidden = true; $('#photoView').classList.remove('blend-on'); $('#viewer').classList.remove('photo-blend'); $('#pvBlendBox').hidden = true; if (!camera && camStream) { camStream.getTracks().forEach((t) => t.stop()); camStream = null; $('#cam').srcObject = null; } }
$('#pvBlend').addEventListener('click', async () => {
  if (!camStream) {
    try { camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); $('#cam').srcObject = camStream; } catch { return sheet('Camera access needed', 'Allow camera access to hold the old photo up over your live view.'); }
  }
  $('#viewer').classList.add('photo-blend');
  $('#photoView').classList.add('blend-on'); $('#pvBlendBox').hidden = false; pvBlend();
  toast('Line up the old photo with the real street');
});
function pvBlend() { $('#photoView').style.setProperty('--pvb', ($('#pvBlendR').value / 100).toFixed(2)); }
$('#pvBlendR').addEventListener('input', pvBlend);

/* ---------- AI re-creation of the exact view you're looking at ---------- */
async function recreate(era) {
  if (!CFG.aiEndpoint || !KEY) {
    return sheet(`${era.label} · AI re-creation`, `This turns on as soon as the Google AI key is connected. The app will take the exact view you're facing right now and re-create how this spot likely looked in the ${era.label}: period cars, storefronts and film look, clearly labeled as an AI re-creation.`);
  }
  const y = years[cur];
  $('#aiImg').removeAttribute('src'); $('#aiTitle').textContent = `${place.name} · ${era.label}`; $('#aiMeta').textContent = 'Re-creating this view… this takes about 10-20 seconds';
  $('#aiView').hidden = false; $('#aiView').insertAdjacentHTML('beforeend', '<div class="spin" id="aiSpin"></div>');
  try {
    const r = await fetch(CFG.aiEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pano: years[years.length - 1].pano, heading: currentHeading(), pitch: currentPitch(), era: era.id, place: place.name }) });
    const j = await r.json();
    if (!r.ok || !j.image) throw new Error(j.error || 'failed');
    $('#aiImg').src = j.image;
    $('#aiMeta').textContent = `Based on today's view of this spot, facing ${Math.round(currentHeading())}°. AI re-creation, not a real photo.`;
  } catch (err) {
    $('#aiMeta').textContent = 'The AI is busy right now. Tap "Try again" in a moment.';
  } finally { const sp = $('#aiSpin'); if (sp) sp.remove(); }
  lastEra = era;
}
let lastEra = null;
$('#aiAgain').addEventListener('click', () => lastEra && recreate(lastEra));
$('#aiClose').addEventListener('click', () => { $('#aiView').hidden = true; });

/* ---------- ui helpers ---------- */
let tt;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 3200); }
function sheet(title, text, spinner) {
  $('#sheetTitle').textContent = title; $('#sheetText').innerHTML = spinner ? '<div class="spin"></div>' : text;
  $('#sheetOk').hidden = !!spinner; $('#sheet').hidden = false;
}
function loading(msg) { sheet(msg, '', true); }
function closeSheet() { $('#sheet').hidden = true; }
$('#sheetOk').addEventListener('click', closeSheet);
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet' && !$('#sheetOk').hidden) closeSheet(); });

/* keep the picture area just above the year timeline */
function fitTimeline() { const t = document.querySelector('.timeline'); if (t) $('#viewer').style.setProperty('--tlh', t.offsetHeight + 'px'); }
addEventListener('resize', fitTimeline); new ResizeObserver(fitTimeline).observe(document.querySelector('.timeline'));


/* ---------- guided investor demo ---------- */
const PCOLA = { lat: 30.4088182, lng: -87.2139477 };
const MB = FEATURED[0];
const byYM = (ym) => years.findIndex((y) => y.date.toISOString().slice(0, 7) === ym);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function whenOpen(name, ms = 15000) { return new Promise(async (res) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (!$('#viewer').hidden && $('#placeName').textContent === name && years.length) return res(true); await wait(200); } res(false); }); }
async function goSpot(loc, name, sub, hd) {
  if (!$('#viewer').hidden && $('#placeName').textContent === name) return;
  $('#photos').hidden = true; $('#photoView').hidden = true;
  open(loc, name, sub, hd); await whenOpen(name);
}
const TOUR = [
  { t: 'See any street, in any year', p: 'Time Lens lets you stand on a real street and travel back through the years. Pick a year and look around like you are standing there. Let me show you.', run: async () => { if (!$('#viewer').hidden) $('#back').click(); } },
  { t: 'Mexico Beach, Florida · June 2015', p: 'A quiet Gulf Coast beach town. This is the real street view from 2015. Drag (or turn your phone) to look around.', run: async () => { await goSpot({ lat: MB.lat, lng: MB.lng }, MB.name, MB.sub, 120); const i = byYM('2015-06'); pick(i >= 0 ? i : 0); } },
  { t: 'November 2018 · weeks after Hurricane Michael', p: 'The same street, one tap later. Hurricane Michael made landfall here as a Category 5 in October 2018. Sand, empty lots, moving trucks.', run: async () => { await goSpot({ lat: MB.lat, lng: MB.lng }, MB.name, MB.sub, 120); const i = byYM('2018-11'); pick(i >= 0 ? i : Math.floor(years.length / 2)); } },
  { t: '2026 · rebuilt', p: 'And today. Every year Google has captured is one tap away, back to 2007 on busy streets.', run: async () => { await goSpot({ lat: MB.lat, lng: MB.lng }, MB.name, MB.sub, 120); pick(years.length - 1); } },
  { t: 'Then vs now, side by side', p: 'Compare any year with today. Perfect for storm recovery, real estate and "how much has changed" moments people love to share.', run: async () => { await goSpot({ lat: MB.lat, lng: MB.lng }, MB.name, MB.sub, 120); const i = byYM('2018-11'); pick(i >= 0 ? i : 0); setCompare(true); } },
  { t: 'Live look: turn your phone, the past turns with you', p: () => LIVE ? 'Tap "Live look" and the street follows your phone in real time, in any year. Hold it up and turn around: you are standing in 2015.' : 'In live mode the street follows your phone in real time, in any year: hold it up, turn around, and you are standing in the past. (Switches on with the Google Maps key.)', run: async () => { setCompare(false); } },
  { t: 'Camera blend: the past over your live camera', p: 'Open the camera and slide between today\'s live view and the year you picked, right where you are standing.', run: async () => { setCompare(false); } },
  { t: 'Real historic photos, around you', p: 'Before Street View existed, there were photographs. Time Lens finds real archive photos taken near you, here in downtown Pensacola back to the 1880s.', run: async () => { await goSpot(PCOLA, 'Plaza Ferdinand VII', 'Downtown Pensacola, Florida', 0); await loadPhotos(); openPhotos(); } },
  { t: 'Turn toward history', p: 'Tap a photo and an arrow shows which way to turn to face where it was taken. Hold it up over your camera to line up then and now.', run: async () => { await goSpot(PCOLA, 'Plaza Ferdinand VII', 'Downtown Pensacola, Florida', 0); if (!photos.length) await loadPhotos(); if (photos.length) { $('#photos').hidden = true; openPhoto(photos[0]); } } },
  { t: 'AI years: the 1920s, 1950s and 1970s', p: () => (CFG.aiEndpoint && KEY) ? 'For years before any camera captured a street, AI re-creates the exact view you are facing in that era, clearly labeled as a re-creation. Here is Mexico Beach in the 1950s.' : 'For years before any camera captured a street, AI re-creates the exact view you are facing in that era: period cars, storefronts and film look, clearly labeled as an AI re-creation. (Switches on with the Google AI key.)', run: async () => { closePhoto(); $('#photos').hidden = true; if (CFG.aiEndpoint && KEY) { await goSpot({ lat: MB.lat, lng: MB.lng }, MB.name, MB.sub, 120); pick(years.length - 1); recreate(ERAS[1]); } } },
  { t: 'Who it is for', html: '<div class="biz"><div><b>🏖</b>Tourists & tour operators: historic walking tours, "then and now" spots</div><div><b>🏠</b>Real estate: a property\'s history in one tap</div><div><b>🌀</b>Insurance & disaster recovery: before and after storms</div><div><b>🏛</b>Museums, schools & historical societies</div><div><b>💰</b>Revenue: premium AI years, sponsored tours, ads, business licensing</div></div>', run: async () => { $('#aiView').hidden = true; } },
  { t: 'Try it yourself', p: 'Tap "Use my location" to see your own street through the years, or search any address.', run: async () => { $('#aiView').hidden = true; closePhoto(); setCompare(false); if (!$('#viewer').hidden) $('#back').click(); } }
];
let ti = 0, tourBusy = false;
async function tourShow(i) {
  ti = Math.max(0, Math.min(TOUR.length - 1, i));
  const s = TOUR[ti];
  $('#tourStep').textContent = `Demo · ${ti + 1} of ${TOUR.length}`;
  $('#tourTitle').textContent = s.t;
  $('#tourText').innerHTML = s.html || (typeof s.p === 'function' ? s.p() : s.p);
  $('#tourDots').innerHTML = TOUR.map((_, k) => `<i class="${k <= ti ? 'on' : ''}"></i>`).join('');
  $('#tourBack').disabled = ti === 0; $('#tourNext').textContent = ti === TOUR.length - 1 ? 'Finish' : 'Next ›';
  tourBusy = true; $('#tourNext').style.opacity = .6;
  try { await s.run(); } catch (e) { console.warn(e); }
  tourBusy = false; $('#tourNext').style.opacity = 1;
}
function tourStart() { document.body.classList.add('touring'); $('#tour').hidden = false; tourShow(0); }
function tourEnd() { document.body.classList.remove('touring'); $('#tour').hidden = true; }
$('#tourBtn').addEventListener('click', tourStart);
$('#tourNext').addEventListener('click', () => { if (tourBusy) return; ti === TOUR.length - 1 ? tourEnd() : tourShow(ti + 1); });
$('#tourBack').addEventListener('click', () => { if (!tourBusy) tourShow(ti - 1); });
$('#tourExit').addEventListener('click', tourEnd);
if (new URLSearchParams(location.search).has('demo')) addEventListener('load', () => setTimeout(tourStart, 400));
