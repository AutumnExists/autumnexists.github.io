# The AI Is Lying

Browser geo-deduction game. Frontend: static HTML/CSS/JS + Leaflet. Backend: one serverless function.

## Run locally
```
CACHE_LAT=37.421292 CACHE_LON=-122.125288 npm run dev     # http://localhost:3000
CACHE_LAT=37.421292 CACHE_LON=-122.125288 npm run verify  # checks every math-based claim
```

## Deploy
1. **Backend (private repo or private deployment):** deploy `api/`, `backend/`, `package.json` to Vercel.
   Set env vars `CACHE_LAT`, `CACHE_LON`, and `ALLOWED_ORIGIN` (your site's origin).
   `backend/game-data.js` contains the answer key for which claim is the lie, so keep it out of any public repo.
2. **Frontend (GitHub Pages):** publish `index.html`, `style.css`, `script.js`, `assets/`, `data/` only.
   Before `script.js` in `index.html`, add: `<script>window.AI_LYING_API="https://YOUR-APP.vercel.app/api/game"</script>`
3. Add rate limiting on the endpoint (e.g. Vercel firewall) so the 300 ft check can't be brute-forced.

## Before launch: verify these against map data (cannot be proven by code)
- The cache is actually on Ramona, and the road name matches (several cities have a Ramona Road/Street).
- A creek is beside the cache, and the placement is legal, accessible and safe from creek edges.
- A park is within 0.6 miles, and none is hidden closer or farther in a way that makes "park" ambiguous.
- Rounds 1, 2, 4 and 5 reuse these three facts, so a mistake here breaks the one-lie-per-round rule.
`npm run verify` lists each unverified claim and whether it must be TRUE or FALSE.

## Notes
- Reference point is Stanford Main Quad (editable in `backend/game-data.js`, `script.js`, `data/public-game-data.json`).
- Tiles: CARTO dark (OpenStreetMap data) with street labels. Keep the attribution.
- Progress and map markings live in localStorage. No GPS is requested or stored.
