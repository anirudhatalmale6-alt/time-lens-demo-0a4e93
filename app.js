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
function show(frame, pano, h) { const f = $(frame); const u = embed(pano, h); if (f.dataset.pano === pano && f.dataset.h === String(Math.round(h))) return; f.dataset.pano = pano; f.dataset.h = String(Math.round(h)); f.src = u; }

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
    years = list;
    renderYears();
    $('#fNow').dataset.pano = '';
    pick(0);
    $('#tlCount').textContent = years.length > 1 ? `${years.length} years of history here` : 'Only one year here so far';
    toast(years.length > 1 ? `Oldest view: ${fmt(years[0].date)}. Tap a year to time-travel, drag to look around.` : 'Only one year here. Try a featured spot for more history.');
  });
}

function renderYears() {
  const locked = `<button class="yr lock" data-lock="ai"><b>1950s</b><small>AI re-creation</small></button><button class="yr lock" data-lock="photos"><b>1990s</b><small>Historic photos</small></button>`;
  $('#years').innerHTML = locked + years.map((y, i) => `<button class="yr" data-i="${i}"><b>${y.date.getFullYear()}</b><small>${y.date.toLocaleDateString('en-US', { month: 'short' })}${i === years.length - 1 ? ' · latest' : ''}</small></button>`).join('');
}

function pick(i) {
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
  if (b.dataset.lock === 'ai') return sheet('1950s · AI re-creation', 'In the full app, years before Google Street View existed are re-created with AI from historic records and photos of this exact spot, clearly labeled as a re-creation.');
  if (b.dataset.lock === 'photos') return sheet('1990s · Historic photos', 'In the full app, real old photos from archives, historical societies and users pop up as "windows to the past" when you aim your camera at the spot where they were taken.');
  pick(+b.dataset.i);
});

$('#back').addEventListener('click', () => {
  setCompare(false); setCamera(false);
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
$('#tCompass').addEventListener('click', faceMyWay);

/* ---------- compare (then vs now) ---------- */
function setCompare(on) {
  if (on && years.length < 2) return toast('Only one year here, nothing to compare yet.');
  if (on && camera) setCamera(false);
  compare = on;
  $('#viewer').classList.toggle('compare', on);
  $('#tCompare').classList.toggle('on', on);
  if (on) {
    if (cur === years.length - 1) pick(0); else pick(cur);
    toast(`${years[cur].date.getFullYear()} on top, today below. Drag each one to look around.`);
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
    faceMyWay();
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
