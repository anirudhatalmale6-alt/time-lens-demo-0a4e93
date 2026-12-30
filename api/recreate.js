// AI re-creation: takes today's Street View of the exact spot and direction, asks Gemini to re-create it in another era.
// Env: GEMINI_API_KEY (private), MAPS_KEY (website-restricted browser key), SITE_URL (allowed site, sent as Referer to Google),
//      GEMINI_IMAGE_MODEL (optional), DAILY_LIMIT (optional, default 300 per instance per day).
const ERAS = {
  '1920s': 'the 1920s: Ford Model T era vehicles, early 20th century buildings, brick or dirt road where plausible, people in 1920s clothing. Render as a black and white silver gelatin photograph with grain and light scratches.',
  '1950s': 'the 1950s: 1950s cars, era-appropriate storefronts, painted signs and neon, people in 1950s clothing. Render as a 1950s Kodachrome color photograph with soft grain.',
  '1970s': 'the 1970s: 1970s cars, period signs, storefronts and fashion. Render as a faded warm 1970s 35mm film photograph.'
};
const hits = new Map(); let day = '', count = 0;

module.exports = async (req, res) => {
  const site = process.env.SITE_URL || '';
  const origin = req.headers.origin || '';
  res.setHeader('Access-Control-Allow-Origin', origin && (!site || origin.startsWith(new URL(site).origin)) ? origin : (site ? new URL(site).origin : '*'));
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const key = process.env.GEMINI_API_KEY, maps = process.env.MAPS_KEY;
  if (!key || !maps) return res.status(503).json({ error: 'AI not configured' });

  // light abuse protection: 6 per minute per visitor, daily cap per instance
  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'x';
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  if (list.length >= 6) return res.status(429).json({ error: 'Slow down a little' });
  list.push(now); hits.set(ip, list);
  const today = new Date().toISOString().slice(0, 10); if (today !== day) { day = today; count = 0; }
  if (++count > (+process.env.DAILY_LIMIT || 300)) return res.status(429).json({ error: 'Daily limit reached' });

  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const era = ERAS[b.era] ? b.era : '1950s';
    const pano = String(b.pano || '').slice(0, 200);
    const heading = Math.round(+b.heading || 0), pitch = Math.max(-30, Math.min(30, Math.round(+b.pitch || 0)));
    if (!pano) return res.status(400).json({ error: 'Missing view' });

    const sv = `https://maps.googleapis.com/maps/api/streetview?size=640x640&pano=${encodeURIComponent(pano)}&heading=${heading}&pitch=${pitch}&fov=90&key=${encodeURIComponent(maps)}`;
    const ref = site || `https://${req.headers['x-forwarded-host'] || req.headers.host}/`;
    const img = await fetch(sv, { headers: { Referer: ref } });
    if (!img.ok) return res.status(502).json({ error: 'Could not load the street view' });
    const base = Buffer.from(await img.arrayBuffer()).toString('base64');

    const prompt = `This is a street-level photo of a real place${b.place ? ` (${String(b.place).slice(0, 80)})` : ''} as it looks today. Re-create this exact same view, same camera position, angle, road layout and landscape, as it most likely looked in ${ERAS[era]} Remove anything modern that would not have existed then (modern cars, phones, LED signs, modern chain stores). Keep it realistic and believable. Do not add any text, labels or watermarks.`;
    const model = process.env.GEMINI_IMAGE_MODEL || 'gemini-2.5-flash-image';
    const g = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data: base } }] }], generationConfig: { responseModalities: ['IMAGE'] } })
    });
    const j = await g.json();
    if (!g.ok) { console.error('gemini', g.status, JSON.stringify(j).slice(0, 500)); return res.status(502).json({ error: 'AI is busy, try again' }); }
    const parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
    const out = parts.map((p) => p.inlineData || p.inline_data).find(Boolean);
    if (!out) return res.status(502).json({ error: 'AI returned no image, try again' });
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ image: `data:${out.mimeType || out.mime_type || 'image/png'};base64,${out.data}`, era });
  } catch (e) {
    console.error('recreate', e);
    return res.status(500).json({ error: 'Something went wrong, try again' });
  }
};
