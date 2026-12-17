// Run:  CACHE_LAT=... CACHE_LON=... node backend/verify-claims.js
// Proves every math-based claim against the real coordinates and checks "exactly one lie per round".
const { START, ROUNDS, getCache } = require('./game-data');
const { haversineMeters } = require('./verify-guess');
const cache = getCache();
const miles = haversineMeters(START, cache) / 1609.344;
const truth = {
  north: cache.lat > START.lat, south: cache.lat < START.lat,
  east: cache.lon > START.lon, west: cache.lon < START.lon,
};
let bad = 0;
ROUNDS.forEach((r, i) => {
  const lies = r.claims.filter(c => c.lie).length;
  if (lies !== 1) { bad++; console.log(`Round ${i + 1}: has ${lies} lies, needs exactly 1`); }
  r.claims.forEach(c => {
    if (!c.check) { console.log(`Round ${i + 1}: NEEDS MANUAL MAP CHECK -> "${c.text}" (should be ${c.lie ? 'FALSE' : 'TRUE'})`); return; }
    const t = c.check.kind === 'dir' ? truth[c.check.dir]
      : c.check.op === 'lt' ? miles < c.check.miles : miles > c.check.miles;
    if (t === c.lie) { bad++; console.log(`Round ${i + 1}: MISMATCH "${c.text}" is actually ${t}`); }
  });
});
console.log(`\nStraight-line distance from start: ${miles.toFixed(2)} miles`);
console.log(bad ? `${bad} problem(s) found.` : 'All computable claims check out.');
process.exit(bad ? 1 : 0);
