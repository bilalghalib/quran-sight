// Quran Sight: the whole Quran laid along a spiral, with every place a word occurs marked.
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');

// Ayah count of each of the 114 suras (Tanzil order, 6236 ayat in all).
const SURA_AYAHS = [7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];
const SURA_NAMES = ['al-Fatiha','al-Baqara','Al Imran','an-Nisa','al-Maida','al-Anam','al-Araf','al-Anfal','at-Tawba','Yunus','Hud','Yusuf','ar-Rad','Ibrahim','al-Hijr','an-Nahl','al-Isra','al-Kahf','Maryam','Ta Ha','al-Anbiya','al-Hajj','al-Muminun','an-Nur','al-Furqan','ash-Shuara','an-Naml','al-Qasas','al-Ankabut','ar-Rum','Luqman','as-Sajda','al-Ahzab','Saba','Fatir','Ya Sin','as-Saffat','Sad','az-Zumar','Ghafir','Fussilat','ash-Shura','az-Zukhruf','ad-Dukhan','al-Jathiya','al-Ahqaf','Muhammad','al-Fath','al-Hujurat','Qaf','adh-Dhariyat','at-Tur','an-Najm','al-Qamar','ar-Rahman','al-Waqia','al-Hadid','al-Mujadila','al-Hashr','al-Mumtahana','as-Saff','al-Juma','al-Munafiqun','at-Taghabun','at-Talaq','at-Tahrim','al-Mulk','al-Qalam','al-Haqqa','al-Maarij','Nuh','al-Jinn','al-Muzzammil','al-Muddaththir','al-Qiyama','al-Insan','al-Mursalat','an-Naba','an-Naziat','Abasa','at-Takwir','al-Infitar','al-Mutaffifin','al-Inshiqaq','al-Buruj','at-Tariq','al-Ala','al-Ghashiya','al-Fajr','al-Balad','ash-Shams','al-Layl','ad-Duha','ash-Sharh','at-Tin','al-Alaq','al-Qadr','al-Bayyina','az-Zalzala','al-Adiyat','al-Qaria','at-Takathur','al-Asr','al-Humaza','al-Fil','Quraysh','al-Maun','al-Kawthar','al-Kafirun','an-Nasr','al-Masad','al-Ikhlas','al-Falaq','an-Nas'];
const verseRefs = []; // verse index -> {s, a}
SURA_AYAHS.forEach((n, s) => { for (let a = 1; a <= n; a++) verseRefs.push({ s: s + 1, a }); });

let verses = [];   // array of verse strings
let words = [];    // {w, v, norm}
let layout = null; // {pts: Float32Array [x,y,rot...], maxR}
let matches = [];  // word indexes that match
let zoomLevel = 1, panX = 0, panY = 0;
let selectedWord = -1;
let fontSizeAnimationInterval, spiralDensityAnimationInterval;

let roseMinimumRadius = 50, roseGrowthFactor = 0.01, roseAngleStep = 0.1, rosePetalCount = 4;
let trochoidMinimumRadius = 0, trochoidGrowthFactor = 0.00006, trochoidAngleStep = 0.1;
let trochoidInnerRadii = 0.8, trochoidOuterRadii = 2, trochoidDistance = 3;

const $ = id => document.getElementById(id);

// Strip vowel marks, Quranic annotation signs and tatweel; unify alef and ya forms.
function normalize(str) {
  return str
    .replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ\s]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/[ؤ]/g, 'و')
    .replace(/[ئ]/g, 'ي');
}
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

fetch('quran.txt')
  .then(r => r.text())
  .then(text => {
    verses = text.split('\n').slice(0, 6236); // drop the copyright block from the drawing (it stays in the file)
    verses.forEach((line, v) => {
      line.split(/\s+/).filter(Boolean).forEach(w => words.push({ w, v, norm: normalize(w) }));
    });
    resize();
    runSearch();
  })
  .catch(err => console.error('Error loading Quranic text:', err));

function settings() {
  return {
    spiralType: $('spiralType').value,
    fontSize: parseFloat($('fontSizeText').value) || 1.5,
    spiralDensity: parseFloat($('spiralDensityText').value) || 20,
  };
}

// Place every word along the chosen curve, in raw units; drawing scales it to fit.
function computeLayout() {
  const { spiralType, fontSize, spiralDensity } = settings();
  const n = words.length;
  const pts = new Float32Array(n * 3);
  let radius = 10, angle = 0, maxR = 1;
  const angleIncrement = 0.1;
  // Archimedean: even spacing along the curve, and the density slider is the number of turns.
  const totalChars = words.reduce((t, w) => t + w.w.length + 1, 0);
  const archK = (2 * Math.PI * spiralDensity) ** 2 / (2 * totalChars);
  if (spiralType === 'archimedean') angle = 2 * Math.PI;
  for (let i = 0; i < n; i++) {
    const len = words[i].w.length;
    let x, y;
    if (spiralType === 'logarithmic') {
      x = Math.cos(angle) * radius; y = Math.sin(angle) * radius;
      radius += 0.1 * len;
    } else if (spiralType === 'archimedean') {
      // radius grows with angle; density sets how tightly the turns wind
      x = Math.cos(angle) * angle; y = Math.sin(angle) * angle;
    } else if (spiralType === 'goldenMean') {
      x = Math.cos(angle) * Math.sqrt(angle); y = Math.sin(angle) * Math.sqrt(angle);
      angle += Math.PI * (3 - Math.sqrt(5));
    } else if (spiralType === 'fibonacci') {
      x = Math.cos(angle) * Math.sqrt(angle) * radius / 10; y = Math.sin(angle) * Math.sqrt(angle) * radius / 10;
      angle += Math.PI * (3 - Math.sqrt(5));
      radius += 0.0001 * len;
    } else if (spiralType === 'rose') {
      if (radius < roseMinimumRadius) radius = roseMinimumRadius;
      x = Math.cos(rosePetalCount * angle * Math.PI) * Math.cos(angle * Math.PI) * radius;
      y = Math.cos(rosePetalCount * angle * Math.PI) * Math.sin(angle * Math.PI) * radius;
      angle += roseAngleStep; radius += roseGrowthFactor;
    } else {
      if (radius < trochoidMinimumRadius) radius = trochoidMinimumRadius;
      const R = trochoidInnerRadii + trochoidOuterRadii, k = R / trochoidInnerRadii;
      const sign = spiralType === 'epitrochoid' ? -1 : 1;
      x = (R * Math.cos(angle) + sign * trochoidDistance * Math.cos(k * angle)) * radius;
      y = (R * Math.sin(angle) - trochoidDistance * Math.sin(k * angle)) * radius;
      angle += trochoidAngleStep; radius += trochoidGrowthFactor;
    }
    pts[i * 3] = x; pts[i * 3 + 1] = y; pts[i * 3 + 2] = angle - Math.PI / 2; // text runs against the direction of travel, so it reads right to left
    const r = Math.hypot(x, y); if (r > maxR) maxR = r;
    if (spiralType === 'archimedean') angle += archK * (len + 1) / Math.max(angle, 2 * Math.PI);
    else angle += (angleIncrement * fontSize * len) / (20 * spiralDensity);
  }
  layout = { pts, maxR, fontUnit: spiralType === 'archimedean' ? archK * 2.1 : 1 };
}

function resize() {
  const wrap = canvas.parentElement;
  const size = Math.max(300, Math.min(wrap.clientWidth, window.innerHeight - 40));
  const dpr = window.devicePixelRatio || 1;
  canvas.style.width = size + 'px'; canvas.style.height = size + 'px';
  canvas.width = size * dpr; canvas.height = size * dpr;
  layout = null;
  requestDraw();
}

let drawPending = false;
function requestDraw() {
  if (drawPending) return;
  drawPending = true;
  requestAnimationFrame(() => { drawPending = false; drawVisualization(); });
}

function viewTransform() {
  const dpr = window.devicePixelRatio || 1;
  const half = canvas.width / 2;
  const scale = ((half - 8 * dpr) / layout.maxR) * zoomLevel;
  return { dpr, scale, cx: half + panX * dpr, cy: half + panY * dpr };
}

function drawVisualization() {
  if (!words.length) return;
  if (!layout) computeLayout();
  const { fontSize } = settings();
  const abjadColorEnabled = $('abjadColor').checked;
  const abjadSizeEnabled = $('abjadSize').checked;
  const abjadWordTotalEnabled = $('abjadWordTotal').checked;
  const { dpr, scale, cx, cy } = viewTransform();
  const pts = layout.pts;
  const searching = matches.length > 0;
  const fontPx = fontSize * scale * layout.fontUnit;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const W = canvas.width, H = canvas.height, pad = 40 * dpr;
  const asText = fontPx >= 4 * dpr;
  const baseColor = searching ? (asText ? 'rgba(60,50,40,0.6)' : 'rgba(60,50,40,0.28)') : 'rgba(30,25,20,0.85)';
  ctx.fillStyle = baseColor;
  if (asText) ctx.font = fontPx + 'px "Noto Naskh Arabic", serif';
  const dot = Math.max(0.6 * dpr, fontPx * 0.6);

  for (let i = 0; i < words.length; i++) {
    const x = cx + pts[i * 3] * scale, y = cy + pts[i * 3 + 1] * scale;
    if (x < -pad || y < -pad || x > W + pad || y > H + pad) continue;
    let color = null, size = fontPx;
    if (abjadColorEnabled || abjadSizeEnabled) {
      const abjad = getAbjadValue(words[i].norm, abjadWordTotalEnabled);
      if (abjadColorEnabled && !searching) color = getColorByAbjadValue(abjad);
      if (abjadSizeEnabled) size = fontPx * (1 + abjad / 400);
    }
    if (color) ctx.fillStyle = color;
    if (asText) {
      if (size !== fontPx) ctx.font = size + 'px "Noto Naskh Arabic", serif';
      ctx.save(); ctx.translate(x, y); ctx.rotate(pts[i * 3 + 2]);
      ctx.fillText(words[i].w, 0, 0);
      ctx.restore();
      if (size !== fontPx) ctx.font = fontPx + 'px "Noto Naskh Arabic", serif';
    } else {
      const d = dot * (size / fontPx);
      ctx.fillRect(x - d / 2, y - d / 2, d, d);
    }
    if (color) ctx.fillStyle = baseColor;
  }

  // Matches on top, big enough to see at any zoom.
  const r = Math.max(2.2 * dpr, fontPx * 0.9);
  for (const i of matches) {
    const x = cx + pts[i * 3] * scale, y = cy + pts[i * 3 + 1] * scale;
    if (x < -pad || y < -pad || x > W + pad || y > H + pad) continue;
    if (asText) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(pts[i * 3 + 2]);
      ctx.font = 'bold ' + (fontPx * 1.05) + 'px "Noto Naskh Arabic", serif';
      ctx.fillStyle = i === selectedWord ? '#0a58ca' : '#c8102e';
      ctx.fillText(words[i].w, 0, 0);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, i === selectedWord ? r * 1.8 : r, 0, Math.PI * 2);
      ctx.fillStyle = i === selectedWord ? '#0a58ca' : 'rgba(200,16,46,0.85)';
      ctx.fill();
    }
  }
}

function runSearch() {
  const q = normalize($('highlightWord').value || '');
  const mode = $('searchMode').value;
  matches = [];
  selectedWord = -1;
  $('versePanel').classList.add('hidden');
  if (q) {
    let test;
    if (mode === 'exact') test = w => w.norm === q || w.norm === 'و' + q || w.norm === 'ف' + q;
    else if (mode === 'contains') test = w => w.norm.includes(q);
    else {
      // letters of the root in order, allowing up to two letters between each (قلب -> قلوب, تقلب, انقلبوا)
      const re = new RegExp([...q].map(escapeRe).join('[^\\s]{0,2}'));
      test = w => re.test(w.norm);
    }
    words.forEach((w, i) => { if (test(w)) matches.push(i); });
  }
  updateResults(q);
  requestDraw();
}

function updateResults(q) {
  const verseSet = new Set(matches.map(i => words[i].v));
  const bySura = new Map();
  for (const i of matches) {
    const s = verseRefs[words[i].v].s;
    bySura.set(s, (bySura.get(s) || 0) + 1);
  }
  $('matchCount').textContent = q
    ? `${matches.length} occurrences in ${verseSet.size} ayat across ${bySura.size} suras`
    : `${words.length.toLocaleString()} words, 6236 ayat, 114 suras`;
  const list = $('suraHits');
  list.innerHTML = '';
  [...bySura.entries()].sort((a, b) => a[0] - b[0]).forEach(([s, n]) => {
    const b = document.createElement('button');
    b.className = 'sura-chip';
    b.textContent = `${s} ${SURA_NAMES[s - 1]} · ${n}`;
    b.title = 'Show the first occurrence in this sura';
    b.onclick = () => { const i = matches.find(i => verseRefs[words[i].v].s === s); selectWord(i, true); };
    list.appendChild(b);
  });
}

function selectWord(i, centre) {
  selectedWord = i;
  const v = words[i].v, ref = verseRefs[v];
  $('verseRef').textContent = `${SURA_NAMES[ref.s - 1]} ${ref.s}:${ref.a}`;
  const vt = $('verseText');
  vt.innerHTML = '';
  // rebuild the verse word by word so the matched word can be marked
  let first = words.findIndex(w => w.v === v);
  for (let k = first; k < words.length && words[k].v === v; k++) {
    const span = document.createElement('span');
    span.textContent = words[k].w + ' ';
    if (k === i) span.className = 'sel'; else if (matches.includes(k)) span.className = 'hit';
    vt.appendChild(span);
  }
  $('versePanel').classList.remove('hidden');
  if (centre && layout) {
    // zoom until words are readable (about 16px), then centre on this one
    const fs = settings().fontSize;
    const dpr = window.devicePixelRatio || 1;
    zoomLevel = 1; let { scale } = viewTransform();
    zoomLevel = Math.max(1, (16 * dpr) / (fs * scale * layout.fontUnit));
    scale = viewTransform().scale;
    panX = -layout.pts[i * 3] * scale / dpr;
    panY = -layout.pts[i * 3 + 1] * scale / dpr;
  }
  requestDraw();
}

function getAbjadValue(word, isWordTotal) {
  const abjadMap = {
    'ا': 1, 'ب': 2, 'ج': 3, 'د': 4, 'ه': 5, 'و': 6, 'ز': 7, 'ح': 8, 'ط': 9,
    'ي': 10, 'ك': 20, 'ل': 30, 'م': 40, 'ن': 50, 'س': 60, 'ع': 70, 'ف': 80,
    'ص': 90, 'ق': 100, 'ر': 200, 'ش': 300, 'ت': 400, 'ث': 500, 'خ': 600,
    'ذ': 700, 'ض': 800, 'ظ': 900, 'غ': 1000,
  };
  if (!isWordTotal) return abjadMap[word[0]] || 0;
  let value = 0;
  for (const ch of word) value += abjadMap[ch] || 0;
  return value;
}

function getColorByAbjadValue(value) {
  return `hsl(${(value * 137.508) % 360}, 55%, 42%)`;
}

// ---------- interaction ----------
function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const p = canvasPoint(e), half = canvas.clientWidth / 2;
  const f = Math.min(2, Math.max(0.5, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0025))));
  // keep the point under the cursor fixed
  panX = (p.x - half) - ((p.x - half) - panX) * f;
  panY = (p.y - half) - ((p.y - half) - panY) * f;
  zoomLevel *= f;
  requestDraw();
}, { passive: false });

let drag = null;
canvas.addEventListener('pointerdown', e => {
  drag = { x: e.clientX, y: e.clientY, px: panX, py: panY, moved: false };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
  panX = drag.px + dx; panY = drag.py + dy;
  if (drag.moved) requestDraw();
});
canvas.addEventListener('pointerup', e => {
  const wasClick = drag && !drag.moved;
  drag = null;
  if (!wasClick || !layout) return;
  const p = canvasPoint(e);
  const { dpr, scale, cx, cy } = viewTransform();
  const px = p.x * dpr, py = p.y * dpr;
  let best = -1, bestD = (14 * dpr) ** 2;
  const pool = matches.length ? matches : null;
  const consider = i => {
    const dx = cx + layout.pts[i * 3] * scale - px, dy = cy + layout.pts[i * 3 + 1] * scale - py;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; best = i; }
  };
  if (pool) pool.forEach(consider); else for (let i = 0; i < words.length; i++) consider(i);
  if (best >= 0) selectWord(best, false);
});

function zoomIn() { zoomLevel *= 1.25; panX *= 1.25; panY *= 1.25; requestDraw(); }
function zoomOut() { zoomLevel /= 1.25; panX /= 1.25; panY /= 1.25; requestDraw(); }
function resetView() { zoomLevel = 1; panX = 0; panY = 0; requestDraw(); }

function saveImage() {
  const link = document.createElement('a');
  link.download = 'quran_sight.png';
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function relayout() { layout = null; requestDraw(); }

function updateRoseSettings() {
  roseMinimumRadius = +$('roseMinimumRadius').value;
  rosePetalCount = +$('rosePetalCount').value;
  roseGrowthFactor = +$('roseGrowthFactor').value;
  roseAngleStep = +$('roseAngleStep').value;
  relayout();
}
function updateTrochoidSettings() {
  trochoidMinimumRadius = +$('trochoidMinimumRadius').value;
  trochoidGrowthFactor = +$('trochoidGrowthFactor').value;
  trochoidAngleStep = +$('trochoidAngleStep').value;
  trochoidInnerRadii = +$('trochoidInnerRadii').value;
  trochoidOuterRadii = +$('trochoidOuterRadii').value;
  trochoidDistance = +$('trochoidDistance').value;
  relayout();
}

function animateValue(inputId, textId, startId, endId, stepId, speedId) {
  const input = $(inputId), text = $(textId);
  const start = parseFloat($(startId).value), end = parseFloat($(endId).value);
  const step = Math.abs(parseFloat($(stepId).value)) || 0.5;
  const speed = parseInt($(speedId).value) || 80;
  let v = start, dir = end > start ? 1 : -1;
  return setInterval(() => {
    v += dir * step;
    if ((dir > 0 && v >= Math.max(start, end)) || (dir < 0 && v <= Math.min(start, end))) dir = -dir;
    input.value = text.value = v.toFixed(1);
    relayout();
  }, speed);
}

$('fontSizeAnimationStart').addEventListener('click', () => {
  clearInterval(fontSizeAnimationInterval);
  fontSizeAnimationInterval = animateValue('fontSize', 'fontSizeText', 'fontSizeStart', 'fontSizeEnd', 'fontSizeStep', 'fontSizeSpeed');
});
$('fontSizeAnimationStop').addEventListener('click', () => clearInterval(fontSizeAnimationInterval));
$('spiralDensityAnimationStart').addEventListener('click', () => {
  clearInterval(spiralDensityAnimationInterval);
  spiralDensityAnimationInterval = animateValue('spiralDensity', 'spiralDensityText', 'spiralDensityStart', 'spiralDensityEnd', 'spiralDensityStep', 'spiralDensitySpeed');
});
$('spiralDensityAnimationStop').addEventListener('click', () => clearInterval(spiralDensityAnimationInterval));

$('spiralType').addEventListener('change', () => {
  const type = $('spiralType').value;
  document.querySelectorAll('.subdrawer').forEach(el => el.classList.add('hidden'));
  if (type === 'rose') $('roseSettings').classList.remove('hidden');
  else if (type === 'epitrochoid' || type === 'hypotrochoid') $('trochoidSettings').classList.remove('hidden');
  resetView(); relayout();
});
[['fontSize', 'fontSizeText'], ['spiralDensity', 'spiralDensityText']].forEach(([a, b]) => {
  $(a).addEventListener('input', () => { $(b).value = $(a).value; relayout(); });
  $(b).addEventListener('input', () => { $(a).value = $(b).value; relayout(); });
});
let searchTimer;
$('highlightWord').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(runSearch, 200); });
$('searchMode').addEventListener('change', runSearch);
$('searchButton').addEventListener('click', runSearch);
document.querySelectorAll('.quick button').forEach(b => b.addEventListener('click', () => {
  $('highlightWord').value = b.dataset.q; $('searchMode').value = b.dataset.m; runSearch();
}));
$('saveButton').addEventListener('click', saveImage);
$('zoomInButton').addEventListener('click', zoomIn);
$('zoomOutButton').addEventListener('click', zoomOut);
$('resetViewButton').addEventListener('click', resetView);
['abjadColor', 'abjadSize', 'abjadWordTotal'].forEach(id => $(id).addEventListener('change', requestDraw));
document.querySelectorAll('.controls h3').forEach(h => h.addEventListener('click', () => h.parentElement.classList.toggle('active')));
$('roseSettingsUpdate').addEventListener('click', updateRoseSettings);
$('trochoidSettingsUpdate').addEventListener('click', updateTrochoidSettings);
window.addEventListener('resize', resize);
if (document.fonts) document.fonts.ready.then(requestDraw);
