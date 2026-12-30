// Serves the browser settings on Vercel: the public (website-restricted) Maps key and the AI endpoint.
module.exports = (req, res) => {
  const cfg = { mapsKey: process.env.MAPS_KEY || '', aiEndpoint: process.env.GEMINI_API_KEY ? '/api/recreate' : '' };
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.end(`window.TL_CONFIG = ${JSON.stringify(cfg)};`);
};
