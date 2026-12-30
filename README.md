# Time Lens (demo)

Pick a year and look around any street the way it looked then.

- `index.html`, `app.js`, `app.css`: the app (works on any static host).
- `config.js`: browser settings for static hosting (GitHub Pages). `mapsKey` = website-restricted Google Maps key turns on Live look.
- `api/config.js`, `api/recreate.js`, `vercel.json`: the Vercel version. Environment variables:
  - `MAPS_KEY` – Google Maps key (Maps JavaScript API + Street View Static API), restricted to your site.
  - `GEMINI_API_KEY` – Google AI key for the AI years (kept private on the server).
  - Optional: `SITE_URL`, `GEMINI_IMAGE_MODEL` (default gemini-2.5-flash-image), `DAILY_LIMIT` (default 300).
