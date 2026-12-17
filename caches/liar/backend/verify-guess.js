// Serverless handler (Vercel / Netlify-style signature). POST JSON { action, ... }.
//   action "round"  { round }          -> statements only (no answer key)
//   action "answer" { round, choice }  -> { correct }
//   action "hint"   { round }          -> { hint }
//   action "guess"  { lat, lon }       -> { win, category } and, on a win only, { coords }
const { ROUNDS, UNLOCK_RADIUS_FEET, getCache } = require('./game-data');

const FEET_PER_METER = 3.28084;
const MILES_PER_METER = 1 / 1609.344;

function haversineMeters(a, b) {
  const R = 6371008.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function category(meters) {
  const miles = meters * MILES_PER_METER;
  if (miles <= 0.25) return 'Very close';
  if (miles <= 1.0) return 'Getting warmer';
  return 'Still quite far away';
}

function cors(req, res) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOWED_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');
}

function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(obj));
}

function roundIndex(v) {
  const i = Number(v);
  return Number.isInteger(i) && i >= 0 && i < ROUNDS.length ? i : -1;
}

module.exports = async function handler(req, res) {
  cors(req, res);
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.method !== 'POST') return send(res, 405, { error: 'Use POST.' });

  let body = req.body;
  try { if (typeof body === 'string') body = JSON.parse(body); } catch { return send(res, 400, { error: 'Bad JSON.' }); }
  body = body || {};

  try {
    if (body.action === 'round') {
      const i = roundIndex(body.round);
      if (i < 0) return send(res, 400, { error: 'Unknown round.' });
      const r = ROUNDS[i];
      return send(res, 200, {
        number: i + 1, total: ROUNDS.length, title: r.title, level: r.level, intro: r.intro,
        statements: r.claims.map(c => c.text),
      });
    }
    if (body.action === 'answer') {
      const i = roundIndex(body.round), c = Number(body.choice);
      if (i < 0 || !Number.isInteger(c) || c < 0 || c >= ROUNDS[i].claims.length) return send(res, 400, { error: 'Bad request.' });
      return send(res, 200, { correct: ROUNDS[i].claims[c].lie === true });
    }
    if (body.action === 'hint') {
      const i = roundIndex(body.round);
      if (i < 0) return send(res, 400, { error: 'Unknown round.' });
      return send(res, 200, { hint: ROUNDS[i].hint });
    }
    if (body.action === 'guess') {
      const lat = Number(body.lat), lon = Number(body.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        return send(res, 400, { error: 'Invalid coordinates.' });
      }
      const cache = getCache();
      const meters = haversineMeters({ lat, lon }, cache);
      if (meters * FEET_PER_METER <= UNLOCK_RADIUS_FEET) {
        return send(res, 200, { win: true, coords: `${cache.lat}, ${cache.lon}` });
      }
      return send(res, 200, { win: false, category: category(meters) }); // never the direction or exact distance
    }
    return send(res, 400, { error: 'Unknown action.' });
  } catch (e) {
    console.error(e);
    return send(res, 500, { error: 'Server error.' });
  }
};

module.exports.haversineMeters = haversineMeters;
