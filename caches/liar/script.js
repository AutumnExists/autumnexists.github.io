/* THE AI IS LYING — frontend. Contains NO answer key and NO cache coordinates. */
(() => {
'use strict';

// Point this at your deployed serverless endpoint (see README). Same-origin works with the local dev server.
const API = window.AI_LYING_API || '/api/game';
const START = { lat: 37.4275, lon: -122.1697 }; // public reference point
const TOTAL = 5;
const SAVE_KEY = 'ai-is-lying-v1';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];

/* ---------- Alex's script ---------- */
const ALEX = {
  wrong: ["Incorrect. I'm beginning to suspect you're not taking this investigation seriously.", "No. Look again. I'll wait.", "That statement is perfectly accurate. I checked. Twice.", "Interesting choice. Wrong, but interesting."],
  right: ["That is... technically correct. I will be reviewing my geographical analysis.", "Fine. One minor discrepancy. It happens to the best of us.", "Noted. I'm sure it was a rounding error."],
  nextRound: ["Round %n. I have double-checked everything. Naturally.", "Round %n. Try not to get lucky again.", "Round %n. I've improved my methodology. Slightly."],
  beforeFinal: "You've eliminated a considerable portion of the search area. Surely you haven't managed to outsmart me.",
  finalMiss: [
    "Incorrect. I'm beginning to suspect you're not taking this investigation seriously.",
    "Wrong again. I admire the confidence, not the result.",
    "Is this a strategy, or are you simply pressing buttons?",
    "At this point I'm collecting your guesses as a hobby.",
    "I have 99.97% confidence you will not find it this way. The remaining 0.03% is sympathy."
  ],
  win: "Coordinates unlocked. I see no reason to discuss how you achieved that."
};
const pick = (arr, i) => arr[(i ?? Math.floor(Math.random() * arr.length)) % arr.length];

/* ---------- State ---------- */
const blank = () => ({
  screen: 'welcome', round: 0, score: 0, lies: 0, hintsUsed: 0, solved: [], misses: 0,
  regionsMade: 0, flagsMade: 0, achievements: [], notes: [], finalUnlocked: false, finalMisses: 0,
  won: false, coords: null,
  map: { regions: [], flags: [], pin: null }          // regions: [[[lat,lon],...]], flags: [[lat,lon]], pin: [lat,lon]
});
let S = blank();
try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.map) S = Object.assign(blank(), s); } catch {}
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch {} };

let current = null;        // current round payload from server
let selected = -1;
let answered = false;
let mode = 'pan';
let draft = [];            // in-progress polygon vertices
let editing = -1;          // region index being edited
let history = [];
const clone = o => JSON.parse(JSON.stringify(o));

/* ---------- API ---------- */
async function api(body) {
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('Server returned ' + r.status);
  return r.json();
}

/* ---------- Sound (optional, off by default, never required) ---------- */
let soundOn = localStorage.getItem('ai-is-lying-sound') === '1';
let actx;
function tone(freq, dur = .12, type = 'sine', vol = .05, delay = 0) {
  if (!soundOn) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + delay;
    o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + dur);
  } catch {}
}
const sfx = {
  click: () => tone(620, .05, 'triangle', .03),
  right: () => { tone(220, .25, 'sine', .06); tone(330, .3, 'sine', .05, .08); },
  wrong: () => tone(130, .22, 'sawtooth', .04),
  unlock: () => [330, 440, 660, 880].forEach((f, i) => tone(f, .35, 'sine', .06, i * .12))
};
function renderSound() { const b = $('#sound-btn'); b.textContent = soundOn ? 'Sound on' : 'Sound off'; b.setAttribute('aria-pressed', soundOn); }
$('#sound-btn').onclick = () => { soundOn = !soundOn; localStorage.setItem('ai-is-lying-sound', soundOn ? '1' : '0'); renderSound(); sfx.click(); };

/* ---------- UI helpers ---------- */
function show(name) {
  S.screen = name; save();
  $$('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + name));
  $('#score-box').classList.toggle('hide', name === 'welcome' || name === 'setup');
  if (name === 'game') setTimeout(() => { initMap(); map.invalidateSize(); renderMap(); }, 30);
}
function say(text) { const el = $('#alex-line'); el.textContent = text; }
function toast(html) {
  const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = html;
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), 4200);
}
function note(text) { S.notes.push(text); save(); renderNotes(); }
function renderNotes() {
  const ul = $('#clue-log');
  ul.innerHTML = S.notes.length ? '' : '<li class="muted">Nothing yet.</li>';
  S.notes.forEach(n => { const li = document.createElement('li'); li.textContent = n; ul.appendChild(li); });
}
function renderScore() { $('#score').textContent = S.score; }
function renderProgress() {
  const p = $('#progress'); p.innerHTML = '';
  for (let i = 0; i < TOTAL; i++) {
    const e = document.createElement('i');
    if (S.solved.includes(i)) e.className = 'done'; else if (i === S.round && !S.finalUnlocked) e.className = 'cur';
    p.appendChild(e);
  }
}
const ACH = {
  FIRST_IMPRESSION: ['First impression', 'Complete Round 1.'],
  SKEPTIC: ['Skeptic', 'Identify three lies.'],
  CARTOGRAPHER: ['Cartographer', 'Eliminate at least five regions.'],
  FLAG_PLANTER: ['Flag planter', 'Place five flags.'],
  AI_DETECTOR: ['AI detector', 'Complete all five rounds.'],
  OUTSMARTED: ['Outsmarted', 'Successfully locate the cache.']
};
function award(id) {
  if (S.achievements.includes(id)) return;
  S.achievements.push(id); save(); sfx.right();
  toast(`<b>Achievement: ${ACH[id][0]}</b><br>${ACH[id][1]}`);
}
function checkAch() {
  if (S.solved.includes(0)) award('FIRST_IMPRESSION');
  if (S.lies >= 3) award('SKEPTIC');
  if (S.regionsMade >= 5) award('CARTOGRAPHER');
  if (S.flagsMade >= 5) award('FLAG_PLANTER');
  if (S.solved.length >= TOTAL) award('AI_DETECTOR');
}

/* ---------- Rounds ---------- */
async function loadRound() {
  answered = false; selected = -1;
  $('#round-box').classList.remove('hide'); $('#final-box').classList.add('hide');
  $('#next-wrap').classList.add('hide'); $('#accuse-btn').classList.remove('hide'); $('#hint-btn').classList.remove('hide');
  $('#accuse-btn').disabled = true;
  $('#round-title').textContent = 'Loading…'; $('#statements').innerHTML = '';
  renderProgress();
  try {
    current = await api({ action: 'round', round: S.round });
  } catch (e) {
    $('#round-title').textContent = 'Can’t reach the game server';
    $('#round-intro').textContent = 'Check that the backend is running and the API address in script.js or index.html is correct, then reload.';
    return;
  }
  $('#round-title').textContent = `Round ${current.number} of ${current.total}: ${current.title} (${current.level})`;
  $('#round-intro').textContent = current.intro;
  const box = $('#statements');
  current.statements.forEach((t, i) => {
    const b = document.createElement('button');
    b.className = 'stmt'; b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
    b.textContent = t;
    b.onclick = () => { if (answered || b.classList.contains('wrong')) return; selected = i; sfx.click();
      $$('.stmt').forEach((x, j) => { x.classList.toggle('sel', j === i); x.setAttribute('aria-checked', j === i); });
      $('#accuse-btn').disabled = false; };
    box.appendChild(b);
  });
  if (S.round === 0 && S.solved.length === 0 && S.notes.length === 0) say(ALEX_INTRO());
  else say(pick(ALEX.nextRound, S.round).replace('%n', S.round + 1));
}
const ALEX_INTRO = () => "I've analysed the area. Three statements follow. All of them are true, obviously. Take your time disproving that.";

$('#accuse-btn').onclick = async () => {
  if (selected < 0 || answered) return;
  const btn = $('#accuse-btn'); btn.disabled = true;
  let res;
  try { res = await api({ action: 'answer', round: S.round, choice: selected }); }
  catch { toast('Could not reach the server. Try again.'); btn.disabled = false; return; }
  const els = $$('.stmt');
  if (!res.correct) {
    S.misses++; save(); sfx.wrong();
    els[selected].classList.remove('sel'); els[selected].classList.add('wrong');
    say(pick(ALEX.wrong, S.misses - 1)); selected = -1; return; // retry allowed
  }
  answered = true; sfx.right();
  els[selected].classList.add('lie');
  els.forEach(e => e.disabled = true);
  S.score += 100; S.lies++; S.solved.push(S.round);
  note(`Round ${S.round + 1}: the lie was "${current.statements[selected]}"`);
  say(pick(ALEX.right, S.round));
  $('#accuse-btn').classList.add('hide'); $('#hint-btn').classList.add('hide');
  if (S.round === TOTAL - 1) {
    S.score += 250; S.finalUnlocked = true; S.round = TOTAL - 1;
    $('#next-btn').textContent = 'Go to final guess';
  } else {
    S.round++; $('#next-btn').textContent = 'Next round';
  }
  save(); renderScore(); renderProgress(); checkAch();
  $('#next-wrap').classList.remove('hide');
};

$('#hint-btn').onclick = async () => {
  try {
    const r = await api({ action: 'hint', round: S.round });
    S.score = Math.max(0, S.score - 25); S.hintsUsed++; renderScore();
    note(`Hint (Round ${S.round + 1}): ${r.hint}`); toast('<b>Hint added to case notes</b><br>-25 points'); sfx.click();
  } catch { toast('Could not reach the server.'); }
};

$('#next-btn').onclick = () => { sfx.click(); S.finalUnlocked ? enterFinal() : loadRound(); };

function enterFinal() {
  $('#round-box').classList.add('hide'); $('#final-box').classList.remove('hide');
  $$('.pinbtn').forEach(b => b.classList.remove('hide'));
  setMode('pin'); renderProgress(); renderPinStatus();
  say(ALEX.beforeFinal);
}

/* ---------- Map ---------- */
let map, layerRegions, layerFlags, layerPin, layerDraft, layerEdit, startMarker;
const REGION_STYLE = { color: '#c0504d', weight: 2, fillColor: '#c0504d', fillOpacity: .32 };

function initMap() {
  if (map) return;
  map = L.map('map', { zoomControl: true, doubleClickZoom: false }).setView([START.lat, START.lon + .02], 12);
  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    maxZoom: 19, subdomains: 'abcd',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
  }).addTo(map);
  startMarker = L.marker([START.lat, START.lon], {
    icon: L.divIcon({ className: '', html: '<div class="startdot"></div>', iconSize: [14, 14], iconAnchor: [7, 7] }),
    interactive: true, keyboard: false
  }).addTo(map).bindTooltip('Starting point', { permanent: false });
  layerRegions = L.layerGroup().addTo(map); layerFlags = L.layerGroup().addTo(map);
  layerPin = L.layerGroup().addTo(map); layerDraft = L.layerGroup().addTo(map); layerEdit = L.layerGroup().addTo(map);
  map.on('click', onMapClick);
  map.on('dblclick', () => { if (mode === 'eliminate') finishDraft(); });
}

function commit(fn) { history.push(clone(S.map)); if (history.length > 100) history.shift(); fn(); save(); renderMap(); }

function onMapClick(e) {
  const ll = [+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)];
  if (mode === 'eliminate' && editing < 0) { draft.push(ll); sfx.click(); renderDraft(); }
  else if (mode === 'flag') { commit(() => { S.map.flags.push(ll); S.flagsMade++; }); sfx.click(); checkAch(); }
  else if (mode === 'pin') { commit(() => { S.map.pin = ll; }); sfx.click(); renderPinStatus(); }
}

function renderDraft() {
  layerDraft.clearLayers();
  if (draft.length) {
    L.polyline(draft, { color: '#e07a77', dashArray: '5 6', weight: 2 }).addTo(layerDraft);
    draft.forEach(p => L.circleMarker(p, { radius: 4, color: '#fff', fillColor: '#c0504d', fillOpacity: 1, weight: 1 }).addTo(layerDraft));
  }
  const on = mode === 'eliminate' || editing >= 0;
  $('#finish-btn').classList.toggle('hide', !on); $('#cancel-btn').classList.toggle('hide', !(mode === 'eliminate' && draft.length));
  $('#finish-btn').textContent = editing >= 0 ? 'Done editing' : 'Finish region';
  $('#finish-btn').disabled = editing < 0 && draft.length < 3;
}
function finishDraft() {
  if (editing >= 0) { editing = -1; renderMap(); return; }
  if (draft.length < 3) return;
  const poly = draft.slice(); draft = [];
  commit(() => { S.map.regions.push(poly); S.regionsMade++; }); sfx.click(); checkAch();
}
$('#finish-btn').onclick = finishDraft;
$('#cancel-btn').onclick = () => { draft = []; renderDraft(); };

function renderMap() {
  if (!map) return;
  layerRegions.clearLayers(); layerFlags.clearLayers(); layerPin.clearLayers(); layerEdit.clearLayers();

  S.map.regions.forEach((pts, idx) => {
    const poly = L.polygon(pts, REGION_STYLE).addTo(layerRegions);
    poly.on('click', ev => {
      if (mode !== 'pan') return;
      L.DomEvent.stopPropagation(ev);
      const div = document.createElement('div');
      div.innerHTML = '<div>Eliminated region</div>';
      const e = Object.assign(document.createElement('button'), { textContent: 'Edit shape' });
      const d = Object.assign(document.createElement('button'), { textContent: 'Remove' });
      e.onclick = () => { map.closePopup(); editing = idx; renderMap(); renderDraft(); };
      d.onclick = () => { map.closePopup(); commit(() => { S.map.regions.splice(idx, 1); }); };
      div.append(e, d);
      L.popup().setLatLng(ev.latlng).setContent(div).openOn(map);
    });
    if (idx === editing) {
      pts.forEach((p, vi) => {
        const m = L.marker(p, { draggable: true, icon: L.divIcon({ className: '', html: '<div class="vtx"></div>', iconSize: [12, 12], iconAnchor: [6, 6] }) }).addTo(layerEdit);
        let before;
        m.on('dragstart', () => { before = clone(S.map); });
        m.on('drag', () => { const ll = m.getLatLng(); pts[vi] = [ll.lat, ll.lng]; poly.setLatLngs(pts); });
        m.on('dragend', () => { history.push(before); const ll = m.getLatLng(); S.map.regions[idx][vi] = [+ll.lat.toFixed(6), +ll.lng.toFixed(6)]; save(); });
      });
    }
  });

  S.map.flags.forEach((p, idx) => {
    const m = L.marker(p, { draggable: true, icon: L.divIcon({ className: '', html: '<div class="flag"></div>', iconSize: [20, 26], iconAnchor: [4, 26] }) }).addTo(layerFlags);
    let before;
    m.on('dragstart', () => { before = clone(S.map); });
    m.on('dragend', () => { history.push(before); const ll = m.getLatLng(); S.map.flags[idx] = [+ll.lat.toFixed(6), +ll.lng.toFixed(6)]; save(); });
    const del = Object.assign(document.createElement('button'), { textContent: 'Delete flag' });
    del.onclick = () => { map.closePopup(); commit(() => { S.map.flags.splice(idx, 1); }); };
    m.bindPopup(del);
  });

  if (S.map.pin) {
    const m = L.marker(S.map.pin, { draggable: true, icon: L.divIcon({ className: '', html: '<div class="pinicon"></div>', iconSize: [22, 22], iconAnchor: [4, 22] }) }).addTo(layerPin);
    let before;
    m.on('dragstart', () => { before = clone(S.map); });
    m.on('dragend', () => { history.push(before); const ll = m.getLatLng(); S.map.pin = [+ll.lat.toFixed(6), +ll.lng.toFixed(6)]; save(); renderPinStatus(); });
  }
  renderDraft();
}

function setMode(m) {
  if (m === 'pin' && !S.finalUnlocked) return;
  if (editing >= 0) { editing = -1; renderMap(); }
  mode = m; draft = []; renderDraft();
  $$('.tool').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
  const hints = {
    pan: 'Drag to pan. Click a shaded region to edit or remove it, and click a flag to delete it.',
    eliminate: 'Click to add corners around an area you have ruled out. Double-click or press Finish region to shade it.',
    flag: 'Click the map to plant a blue flag. Drag flags to move them.',
    pin: 'Click the map to place your final pin. Drag it to adjust.'
  };
  $('#map-hint').textContent = hints[m];
  if (map) map.getContainer().style.cursor = m === 'pan' ? '' : 'crosshair';
}
$$('.tool').forEach(b => b.onclick = () => { sfx.click(); setMode(b.dataset.mode); });
$('#undo-btn').onclick = () => {
  if (draft.length) { draft.pop(); renderDraft(); return; }
  if (!history.length) return;
  S.map = history.pop(); editing = -1; save(); renderMap(); renderPinStatus(); sfx.click();
};
$('#reset-btn').onclick = () => {
  if (!confirm('Clear all flags, eliminated regions and your pin?')) return;
  commit(() => { S.map = { regions: [], flags: [], pin: null }; }); draft = []; editing = -1; renderDraft(); renderPinStatus();
};

/* ---------- Final guess ---------- */
function renderPinStatus() {
  $('#pin-status').textContent = S.map.pin ? `Pin placed at ${S.map.pin[0].toFixed(5)}, ${S.map.pin[1].toFixed(5)}.` : 'No pin placed.';
  $('#submit-final').disabled = !S.map.pin;
}
$('#submit-final').onclick = async () => {
  if (!S.map.pin) return;
  const b = $('#submit-final'); b.disabled = true;
  try {
    const r = await api({ action: 'guess', lat: S.map.pin[0], lon: S.map.pin[1] });
    if (r.win) { S.won = true; S.coords = r.coords; S.score += 500; save(); sfx.unlock(); award('OUTSMARTED'); showWin(); return; }
    S.finalMisses++; save(); sfx.wrong();
    say(`${pick(ALEX.finalMiss, S.finalMisses - 1)} (${r.category}.)`);
    note(`Final guess ${S.finalMisses}: ${r.category}.`);
  } catch { toast('Could not reach the server. Try again.'); }
  b.disabled = false;
};

function showWin() {
  $('#win-coords').textContent = S.coords;
  $('#win-score').textContent = `Final score: ${S.score}. Lies found: ${S.lies}. Achievements: ${S.achievements.length} of 6.`;
  show('win'); renderScore();
}
$('#copy-coords').onclick = async () => { try { await navigator.clipboard.writeText(S.coords); toast('Coordinates copied.'); } catch { toast('Select and copy the coordinates manually.'); } };
$('#again-btn').onclick = () => { if (confirm('Start over? Your saved progress will be cleared.')) { S = blank(); history = []; save(); location.reload(); } };

/* ---------- Navigation ---------- */
$('#start-btn').onclick = () => { sfx.click(); if (S.solved.length || S.map.flags.length) { if (!confirm('This will replace your saved game. Continue?')) return; } S = blank(); history = []; save(); show('setup'); };
$('#setup-back').onclick = () => show('welcome');
$('#setup-go').onclick = () => { sfx.click(); show('game'); renderScore(); renderNotes(); loadRound(); };
$('#resume-btn').onclick = () => {
  sfx.click(); renderScore(); renderNotes();
  if (S.won) return showWin();
  show('game');
  if (S.finalUnlocked) { renderProgress(); enterFinal(); } else loadRound();
};

/* ---------- Boot ---------- */
renderSound();
const g = $('.glitch'); setTimeout(() => g.classList.add('go'), 500);
if (S.screen === 'game' || S.solved.length || S.notes.length) { $('#resume-btn').classList.remove('hide'); }
if (S.won) $('#resume-btn').textContent = 'View your win';
})();
