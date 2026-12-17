// SERVER-SIDE ONLY. Never ship this file to the browser or to a public repo.
// Holds the answer key (which claim is the lie) and the secret cache location.

const START = { lat: 37.4275, lon: -122.1697, name: 'Stanford Main Quad' }; // public reference point (also in the frontend)

// Secret coordinates come from environment variables only.
function getCache() {
  const lat = parseFloat(process.env.CACHE_LAT);
  const lon = parseFloat(process.env.CACHE_LON);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error('CACHE_LAT and CACHE_LON environment variables are not set.');
  }
  return { lat, lon };
}

const UNLOCK_RADIUS_FEET = 300;

// `lie: true` marks the one false claim per round.
// `check` lets verify-claims.js prove math-based claims against the real coordinates.
// Claims without `check` (road, creek, park) are taken from the cache brief and MUST be
// confirmed by a human against map data before launch (see README).
const ROUNDS = [
  {
    title: 'Orientation', level: 'Easy',
    intro: 'Directions are measured from the starting point on the map, in a straight line.',
    hint: 'Place a flag on the starting point and look at where each claim would send you. One direction does not fit.',
    claims: [
      { text: 'The target is north of the starting point.', lie: true, check: { kind: 'dir', dir: 'north' } },
      { text: 'The target is on Ramona.', lie: false },
      { text: 'The target is east of the starting point.', lie: false, check: { kind: 'dir', dir: 'east' } },
    ],
  },
  {
    title: 'Landmarks', level: 'Easy to medium',
    intro: 'Distances are straight-line miles from the starting point unless a claim names something else.',
    hint: 'Draw a mile-wide circle around the starting point in your head. Does a claim contradict another one?',
    claims: [
      { text: 'The target is within 0.6 miles of a park.', lie: false },
      { text: 'The target is within 1 mile of the starting point.', lie: true, check: { kind: 'dist', op: 'lt', miles: 1 } },
      { text: 'The target is more than 2 miles from the starting point.', lie: false, check: { kind: 'dist', op: 'gt', miles: 2 } },
    ],
  },
  {
    title: 'Natural features', level: 'Medium',
    intro: 'Water leaves clues on the map. So does the compass.',
    hint: 'You already eliminated a direction in Round 1. Alex does not remember being corrected.',
    claims: [
      { text: 'The target is beside a creek.', lie: false },
      { text: 'The target is west of the starting point.', lie: true, check: { kind: 'dir', dir: 'west' } },
      { text: 'The target is south of the starting point.', lie: false, check: { kind: 'dir', dir: 'south' } },
    ],
  },
  {
    title: 'Distance', level: 'Medium to hard',
    intro: 'Combine what you measured earlier. Every distance is in a straight line.',
    hint: 'Measure the gap between the starting point and the area you have not eliminated yet.',
    claims: [
      { text: 'The target is within 3 miles of the starting point.', lie: false, check: { kind: 'dist', op: 'lt', miles: 3 } },
      { text: 'The target is more than 4 miles from the starting point.', lie: true, check: { kind: 'dist', op: 'gt', miles: 4 } },
      { text: 'The target is within 0.6 miles of a park.', lie: false },
    ],
  },
  {
    title: 'The final analysis', level: 'Hard',
    intro: 'Everything you have learned applies. Alex has run out of subtle lies.',
    hint: 'Two of these claims have been confirmed by earlier rounds in some form. Which one contradicts them?',
    claims: [
      { text: 'The target is on Ramona.', lie: false },
      { text: 'The target is beside a creek.', lie: false },
      { text: 'The target is more than 0.6 miles from every park.', lie: true },
    ],
  },
];

module.exports = { START, ROUNDS, UNLOCK_RADIUS_FEET, getCache };
