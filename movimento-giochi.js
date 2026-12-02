// Giochi con la camera: il corpo è il comando. Pensati per adulti in riabilitazione o allenamento:
// obiettivi chiari, livelli, punteggio, record e storico per persona. L'immagine della camera resta sullo schermo:
// non viene registrata né salvata.
import { createPose } from './engine.js';

const $ = (id) => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const it = (v, d = 0) => (Number.isFinite(v) ? v.toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const normName = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('it');
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const lerp = (a, b, k) => a + (b - a) * k;
const DEG = Math.PI / 180;

/* ---------- archivio ---------- */
const DB = 'giochi-movimento', STORE = 'sessions';
function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const db = await openDb();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode), q = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); res(q?.result); };
    t.onerror = t.onabort = () => { db.close(); rej(t.error); };
  });
}
const saveSession = (s) => tx('readwrite', (o) => o.put(s));
const allSessions = async () => ((await tx('readonly', (o) => o.getAll())) ?? []).sort((a, b) => b.createdAt - a.createdAt);
const deleteSession = (id) => tx('readwrite', (o) => o.delete(id));

/* ---------- giochi ---------- */
// full: serve tutto il corpo nell'inquadratura (piedi compresi)
export const GAMES = [
  { id: 'palloncini', name: 'Palloncini', what: 'Scoppia i palloncini toccandoli con le mani prima che volino via. Più alto il livello, più sono sparsi e lontani: dal livello 3 serve un passo o un affondo, e i blu vanno presi con la sinistra e gli arancioni con la destra. Allena mobilità delle spalle e raggiungimento.', unit: 'punti', short: 'punti' },
  { id: 'specchio', name: 'Specchio', what: 'Copia la posizione delle braccia mostrata dalla sagoma e tienila un attimo. Allena la mobilità delle spalle e il controllo del movimento.', unit: 'posizioni', short: 'posizioni' },
  { id: 'reazione', name: 'Reazione', what: 'Quando un riquadro diventa verde toccalo il più in fretta possibile. Dal livello 3 il rosso non va toccato. Misura il tempo di reazione.', unit: 'ms', short: 'ms', lower: true },
  { id: 'slalom', name: 'Slalom', what: 'Sposta il busto a destra e a sinistra per far passare lo sciatore tra le porte. Allena il trasferimento del peso e la coordinazione.', unit: 'porte', short: 'porte' },
  { id: 'ascensore', name: 'Ascensore', what: 'Con lo squat porta l’ascensore al piano indicato e resta lì. Allena il controllo della discesa e le tenute in accosciata.', unit: '% al piano', short: '%', full: true },
  { id: 'muro', name: 'Muro', what: 'Arrivano dei muri con un buco: spostati a destra, a sinistra o accosciati per passarci dentro. Allena agilità e reattività.', unit: 'muri', short: 'muri', full: true },
  { id: 'fenicottero', name: 'Fenicottero', what: 'Stai su una gamba sola quando te lo chiede, il più fermo possibile: l’albero cresce finché resti in equilibrio. Allena l’equilibrio monopodalico.', unit: 'secondi', short: 's', full: true },
  { id: 'marcia', name: 'Marcia', what: 'Marcia sul posto portando le ginocchia sopra la linea, a tempo con il ritmo. Allena la forza dei flessori dell’anca e la resistenza.', unit: 'passi', short: 'passi', full: true },
];
const LEVELS = [1, 2, 3, 4, 5];

export function initGames(api) {
  const root = api.root;
  root.innerHTML = `
    <div class="gm-head">
      <div><h1>Giochi con la camera</h1><p class="fine" id="gmStatus">Il corpo è il comando: la persona gioca in piedi davanti alla camera, a 2–3 metri. L’immagine non viene registrata.</p></div>
      <div class="gm-who"><span class="fine">Persona</span> <b id="gmWho">–</b></div>
    </div>
    <div class="gm-games" id="gmGames">${GAMES.map((g, i) => `<button type="button" class="gm-card" data-g="${g.id}" aria-pressed="${i === 0}"><img class="gm-thumb" alt="" data-thumb="${g.id}"><b>${g.name}</b><span>${g.what}</span><small>${g.full ? 'Tutto il corpo nell’inquadratura' : 'Basta dalla vita in su'}</small></button>`).join('')}</div>
    <div class="gm-set">
      <label>Livello<select id="gmLevel">${LEVELS.map((l) => `<option value="${l}"${l === 2 ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Durata<select id="gmDur"><option value="30">30 s</option><option value="45">45 s</option><option value="60" selected>60 s</option><option value="90">90 s</option></select></label>
      <label>Camera<select id="gmCam"><option value="">Predefinita</option></select></label>
      <div class="gm-btns">
        <button type="button" id="gmStart" class="primary">Avvia con la camera</button>
        <button type="button" id="gmDemo">Prova senza camera</button>
        <button type="button" id="gmFull">Schermo intero</button>
      </div>
    </div>
    <div class="gm-arena" id="gmArena"><canvas id="gmCanvas" width="1600" height="900"></canvas><button type="button" id="gmStop" class="gm-stop" hidden>Ferma</button></div>
    <section class="gm-hist"><h2>Storico della persona</h2><div id="gmHist" class="fine">I giochi salvati compariranno qui.</div></section>`;

  const cv = $('gmCanvas'), c = cv.getContext('2d');
  const W = cv.width, H = cv.height;
  let game = GAMES[0], run = null, resultShown = false;
  const who = () => api.person() || '';

  /* ---------- suoni e voce ---------- */
  let audio = null, mute = false;
  function beep(freq = 880, ms = 120) {
    if (mute || !api.sound()) return;
    try {
      audio ??= new AudioContext();
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = freq; g.gain.value = 0.12; o.connect(g).connect(audio.destination);
      o.start(); g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + ms / 1000); o.stop(audio.currentTime + ms / 1000 + 0.02);
    } catch { /* senza audio */ }
  }
  function say(text) {
    if (mute || !api.sound() || !('speechSynthesis' in window)) return;
    try { const u = new SpeechSynthesisUtterance(text); u.lang = 'it-IT'; u.rate = 1.05; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* senza voce */ }
  }
  const tone = (n) => beep(440 * 2 ** (n / 12), 90);

  /* ---------- camera e riconoscimento ---------- */
  const video = document.createElement('video'); video.muted = true; video.playsInline = true;
  let stream = null, pose = null, lastTs = 0, smooth = null, mirror = true, vr = { x: 0, y: 0, w: W, h: H };
  async function listCams() {
    try {
      const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
      const sel = $('gmCam'), keep = sel.value;
      sel.innerHTML = '<option value="">Predefinita</option>' + devs.map((d, i) => `<option value="${esc(d.deviceId)}">${esc(d.label || `Camera ${i + 1}`)}</option>`).join('');
      sel.value = devs.some((d) => d.deviceId === keep) ? keep : '';
    } catch { /* elenco non disponibile */ }
  }
  async function openCamera() {
    const id = $('gmCam').value;
    const v = { width: { ideal: 1280 }, height: { ideal: 720 } };
    if (id) v.deviceId = { exact: id }; else v.facingMode = { ideal: 'user' };
    stream = await navigator.mediaDevices.getUserMedia({ video: v, audio: false });
    video.srcObject = stream; await video.play();
    const track = stream.getVideoTracks()[0], facing = track.getSettings?.().facingMode;
    mirror = facing !== 'environment';
    const a = video.videoWidth / video.videoHeight || 16 / 9;
    if (a > W / H) { const h = W / a; vr = { x: 0, y: (H - h) / 2, w: W, h }; } else { const w = H * a; vr = { x: (W - w) / 2, y: 0, w, h: H }; }
    listCams();
  }
  function closeCamera() {
    stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null;
    smooth = null;
  }
  // Punti del corpo in pixel del gioco, con lo specchio come davanti a uno specchio.
  function readPose() {
    if (!stream || !pose || video.readyState < 2) return null;
    let ts = performance.now(); if (ts <= lastTs) ts = lastTs + 1; lastTs = ts;
    let lm = null; try { lm = pose.detect(video, ts); } catch { lm = null; }
    if (!lm) { smooth = null; return null; }
    const P = lm.map((p) => ({ x: vr.x + (mirror ? 1 - p.x : p.x) * vr.w, y: vr.y + p.y * vr.h, v: p.visibility ?? 1 }));
    if (!smooth) smooth = P; else smooth = P.map((p, i) => ({ x: lerp(smooth[i].x, p.x, 0.55), y: lerp(smooth[i].y, p.y, 0.55), v: p.v }));
    return smooth;
  }

  /* ---------- corpo simulato: per l'anteprima e per provare senza camera ---------- */
  // p: lean (spostamento del busto in larghezze di spalle), squat (0…1), kL/kR ginocchio alto (0…1),
  // fL/fR piede sollevato (0…1), aL/aR angolo del braccio (gradi, 0 = lungo il corpo, 180 = in alto), hL/hR mano verso un punto.
  function synth(p = {}) {
    const u = H, cx = W / 2 + (p.dx ?? 0), sq = clamp(p.squat ?? 0), lean = p.lean ?? 0;
    const P = Array.from({ length: 33 }, () => ({ x: cx, y: u * 0.5, v: 1 }));
    const hipY = u * 0.49 + sq * u * 0.17, hipX = cx + lean * u * 0.03;
    const shY = hipY - u * 0.27 + sq * u * 0.03, shX = cx + lean * u * 0.17;
    const shH = u * 0.085, hipH = u * 0.05;
    const set = (i, x, y) => { P[i] = { x, y, v: 1 }; };
    set(11, shX - shH, shY); set(12, shX + shH, shY); set(23, hipX - hipH, hipY); set(24, hipX + hipH, hipY);
    const nose = { x: shX + lean * u * 0.02, y: shY - u * 0.1 };
    set(0, nose.x, nose.y);
    for (const [i, dx, dy] of [[1, -0.012, -0.012], [2, -0.02, -0.013], [3, -0.028, -0.012], [4, 0.012, -0.012], [5, 0.02, -0.013], [6, 0.028, -0.012], [7, -0.045, -0.002], [8, 0.045, -0.002], [9, -0.012, 0.022], [10, 0.012, 0.022]]) set(i, nose.x + dx * u, nose.y + dy * u);
    for (const s of [-1, 1]) {
      const L = s < 0, hip = P[L ? 23 : 24], kl = clamp(L ? p.kL ?? 0 : p.kR ?? 0), fl = clamp(L ? p.fL ?? 0 : p.fR ?? 0);
      const footX = cx + s * u * 0.065;
      let knee, ankle;
      if (kl > 0) { knee = { x: hip.x + s * u * 0.01, y: hip.y + u * 0.22 * (1 - kl * 0.95) }; ankle = { x: knee.x, y: knee.y + u * 0.21 }; }
      else if (fl > 0) { knee = { x: hip.x + s * u * (0.012 + fl * 0.02), y: hip.y + u * 0.215 * (1 - fl * 0.12) }; ankle = { x: knee.x + s * u * fl * 0.09, y: knee.y + u * 0.21 * (1 - fl * 0.9) }; }
      else { ankle = { x: footX, y: u * 0.92 }; knee = { x: (hip.x + ankle.x) / 2 + s * sq * u * 0.05, y: (hip.y + ankle.y) / 2 + sq * u * 0.02 }; }
      set(L ? 25 : 26, knee.x, knee.y); set(L ? 27 : 28, ankle.x, ankle.y);
      set(L ? 29 : 30, ankle.x - s * u * 0.005, ankle.y + u * 0.015); set(L ? 31 : 32, ankle.x + s * u * 0.02, ankle.y + u * 0.03);
      // braccio
      const sh = P[L ? 11 : 12], reach = u * 0.32, tgt = L ? p.hL : p.hR;
      let dir, d;
      if (tgt) { d = Math.min(dist(sh, tgt), reach); const k = Math.hypot(tgt.x - sh.x, tgt.y - sh.y) || 1; dir = { x: (tgt.x - sh.x) / k, y: (tgt.y - sh.y) / k }; }
      else { const a = (L ? p.aL : p.aR) ?? 12; dir = { x: s * Math.sin(a * DEG), y: Math.cos(a * DEG) }; d = reach; }
      const bend = { x: -dir.y * s * u * 0.015, y: dir.x * s * u * 0.015 };
      set(L ? 13 : 14, sh.x + dir.x * d * 0.47 + bend.x, sh.y + dir.y * d * 0.47 + bend.y);
      const wr = { x: sh.x + dir.x * d * 0.9, y: sh.y + dir.y * d * 0.9 };
      set(L ? 15 : 16, wr.x, wr.y);
      for (const [i, k] of L ? [[17, 0.97], [19, 1], [21, 0.95]] : [[18, 0.97], [20, 1], [22, 0.95]]) set(i, sh.x + dir.x * d * k, sh.y + dir.y * d * k);
    }
    return P;
  }

  /* ---------- dal corpo ai comandi di gioco ---------- */
  let base = null;
  const ok = (P, i) => P[i] && P[i].v > 0.5;
  function features(P) {
    if (!P || !ok(P, 11) || !ok(P, 12)) return null;
    const sh = mid(P[11], P[12]), shW = Math.max(20, dist(P[11], P[12]));
    const hand = (w, f) => (ok(P, f) ? P[f] : ok(P, w) ? P[w] : null);
    const B = { P, sh, shW, hands: { L: hand(15, 19), R: hand(16, 20) }, nose: ok(P, 0) ? P[0] : null };
    B.hips = ok(P, 23) && ok(P, 24) ? mid(P[23], P[24]) : null;
    B.legs = !!B.hips && [25, 26, 27, 28].every((i) => ok(P, i));
    // angolo del braccio rispetto al corpo, sul piano frontale: 0 lungo il fianco, 90 orizzontale, 180 in alto
    B.arm = {};
    for (const [k, s, i, w] of [['L', -1, 11, 15], ['R', 1, 12, 16]]) if (ok(P, w)) B.arm[k] = Math.atan2(s * (P[w].x - P[i].x), P[w].y - P[i].y) / DEG;
    if (base) {
      const sw = base.shW;
      B.lean = (sh.x - base.sh.x) / sw;
      B.rise = (base.sh.y - sh.y) / sw;
      if (B.hips && base.legLen) {
        B.depth = (B.hips.y - base.hipY) / base.legLen;
        if (B.legs) {
          B.footLift = { L: (base.ankle.L - P[27].y) / base.legLen, R: (base.ankle.R - P[28].y) / base.legLen };
          const th = Math.max(10, base.kneeY - base.hipY);
          B.kneeLift = { L: (base.knee.L - P[25].y) / th, R: (base.knee.R - P[26].y) / th };
        }
      }
    }
    return B;
  }
  function setBase(Bs) {
    const avg = (f) => { const v = Bs.map(f).filter(Number.isFinite).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : NaN; };
    const b = { sh: { x: avg((B) => B.sh.x), y: avg((B) => B.sh.y) }, shW: avg((B) => B.shW) };
    b.hipY = avg((B) => B.hips?.y);
    const legs = Bs.filter((B) => B.legs);
    if (legs.length >= Bs.length / 2) {
      b.ankle = { L: avg((B) => B.P[27].y), R: avg((B) => B.P[28].y) };
      b.knee = { L: avg((B) => B.P[25].y), R: avg((B) => B.P[26].y) };
      b.kneeY = (b.knee.L + b.knee.R) / 2;
      b.legLen = Math.max(40, (b.ankle.L + b.ankle.R) / 2 - b.hipY);
    } else if (Number.isFinite(b.hipY)) b.legLen = b.shW * 2.6;
    b.armLen = avg((B) => { const P = B.P; return ok(P, 15) && ok(P, 13) ? dist(P[11], P[13]) + dist(P[13], P[15]) : NaN; });
    if (!Number.isFinite(b.armLen) || b.armLen < b.shW * 1.2) b.armLen = b.shW * 1.85;
    base = b;
  }

  /* ---------- disegno ---------- */
  const COL = { bg: '#0d1b2b', ink: '#eef3f7', dim: '#8fa3bf', blue: '#3987e5', orange: '#f09468', green: '#2fb36b', red: '#e0284a', gold: '#ffc44d', grid: 'rgba(255,255,255,0.08)' };
  const F = (w, s) => `${w} ${s}px Bahnschrift, Segoe UI, sans-serif`;
  function scene(dim = 0.62) {
    c.fillStyle = COL.bg; c.fillRect(0, 0, W, H);
    if (stream && video.readyState >= 2) {
      c.save(); if (mirror) { c.translate(W, 0); c.scale(-1, 1); c.drawImage(video, W - vr.x - vr.w, vr.y, vr.w, vr.h); } else c.drawImage(video, vr.x, vr.y, vr.w, vr.h);
      c.restore(); c.fillStyle = `rgba(13,27,43,${dim})`; c.fillRect(0, 0, W, H);
    }
  }
  const LEFT = new Set([11, 13, 15, 23, 25, 27]), RIGHT = new Set([12, 14, 16, 24, 26, 28]);
  const BONES = [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];
  let thumbMode = false;
  function body(B, { solid = false } = {}) {
    if (!B) return;
    solid = solid || thumbMode;
    const P = B.P;
    c.lineCap = 'round';
    for (const [a, b] of BONES) {
      if (!ok(P, a) || !ok(P, b)) continue;
      const side = LEFT.has(a) && LEFT.has(b) ? COL.blue : RIGHT.has(a) && RIGHT.has(b) ? COL.orange : COL.ink;
      c.strokeStyle = solid ? side : side + 'aa'; c.lineWidth = solid ? 16 : 8;
      c.beginPath(); c.moveTo(P[a].x, P[a].y); c.lineTo(P[b].x, P[b].y); c.stroke();
    }
    for (const i of [13, 14, 25, 26]) if (ok(P, i)) { c.fillStyle = solid ? '#fff' : '#ffffffaa'; c.beginPath(); c.arc(P[i].x, P[i].y, solid ? 9 : 6, 0, Math.PI * 2); c.fill(); }
    if (B.nose) { c.fillStyle = solid ? COL.ink : COL.ink + 'aa'; c.beginPath(); c.arc(B.nose.x, B.nose.y + 6, solid ? 34 : 22, 0, Math.PI * 2); c.fill(); }
    for (const [k, col] of [['L', COL.blue], ['R', COL.orange]]) {
      const h = B.hands[k]; if (!h) continue;
      c.save(); c.shadowColor = col; c.shadowBlur = 26; c.fillStyle = col; c.beginPath(); c.arc(h.x, h.y, 20, 0, Math.PI * 2); c.fill(); c.restore();
      c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(h.x, h.y, 20, 0, Math.PI * 2); c.stroke();
    }
  }
  function hud(left, right, sub = '') {
    c.textAlign = 'left'; c.fillStyle = COL.ink; c.font = F(700, 44); c.fillText(left, 40, 66);
    c.textAlign = 'right'; c.fillText(right, W - 40, 66);
    if (sub) {
      c.font = F(600, 30); const w = c.measureText(sub).width + 40;
      c.fillStyle = 'rgba(13,27,43,0.75)'; c.fillRect(W / 2 - w / 2, H - 70, w, 50);
      c.textAlign = 'center'; c.fillStyle = COL.ink; c.fillText(sub, W / 2, H - 34);
    }
  }
  function timeBar(t, dur) { c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(0, 0, W, 8); c.fillStyle = COL.blue; c.fillRect(0, 0, W * clamp(t / dur), 8); }
  function big(text, small = '') {
    c.fillStyle = 'rgba(13,27,43,0.78)'; c.fillRect(0, 0, W, H);
    c.textAlign = 'center'; c.fillStyle = COL.ink; c.font = F(800, 110); c.fillText(text, W / 2, H / 2 + 20);
    if (small) { c.font = F(600, 34); c.fillStyle = COL.dim; wrapText(small, W / 2, H / 2 + 90, W * 0.8, 44); }
  }
  function wrapText(s, x, y, maxW, lh) {
    const words = s.split(' '); let line = '', yy = y;
    for (const w of words) { const t = line ? `${line} ${w}` : w; if (c.measureText(t).width > maxW && line) { c.fillText(line, x, yy); line = w; yy += lh; } else line = t; }
    if (line) c.fillText(line, x, yy);
  }
  function idle() {
    c.fillStyle = COL.bg; c.fillRect(0, 0, W, H);
    const img = root.querySelector(`img[data-thumb="${game.id}"]`);
    if (img?.complete && img.naturalWidth) { c.globalAlpha = 0.35; c.drawImage(img, 0, 0, W, H); c.globalAlpha = 1; c.fillStyle = 'rgba(13,27,43,0.55)'; c.fillRect(0, 0, W, H); }
    c.textAlign = 'center'; c.fillStyle = COL.ink; c.font = F(800, 70); c.fillText(game.name, W / 2, H / 2 - 40);
    c.font = F(500, 30); c.fillStyle = COL.dim; wrapText(game.what, W / 2, H / 2 + 20, W * 0.72, 40);
    c.font = F(600, 26); c.fillStyle = COL.gold; c.fillText(game.full ? 'Tutto il corpo nell’inquadratura, piedi compresi' : 'Basta essere visibili dalla vita in su', W / 2, H - 60);
  }
  function ring(x, y, r, col, fill = 0, lw = 6) {
    c.lineWidth = lw; c.strokeStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
    if (fill > 0) { c.fillStyle = col + '55'; c.beginPath(); c.moveTo(x, y); c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fill); c.closePath(); c.fill(); }
  }

  /* ---------- effetti ---------- */
  const FX = { parts: [], pops: [] };
  const resetFx = () => { FX.parts.length = 0; FX.pops.length = 0; };
  function burst(x, y, col, n = 22, speed = 380) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8); FX.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.7 + Math.random() * 0.4, age: 0, col, r: 4 + Math.random() * 5 }); }
  }
  const popup = (x, y, text, col = COL.gold, size = 44) => FX.pops.push({ x, y, text, col, size, age: 0 });
  function drawFx(dt) {
    for (const p of FX.parts) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt; p.vx *= 0.98; }
    FX.parts = FX.parts.filter((p) => p.age < p.life);
    for (const p of FX.parts) { c.globalAlpha = 1 - p.age / p.life; c.fillStyle = p.col; c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2); c.fill(); }
    c.globalAlpha = 1;
    for (const q of FX.pops) q.age += dt;
    FX.pops = FX.pops.filter((q) => q.age < 1.1);
    for (const q of FX.pops) {
      const k = q.age / 1.1; c.globalAlpha = 1 - k * k; c.textAlign = 'center';
      c.font = F(800, Math.round(q.size * (1 + 0.25 * Math.sin(Math.min(1, q.age * 6) * Math.PI))));
      c.fillStyle = q.col; c.fillText(q.text, q.x, q.y - k * 90);
    }
    c.globalAlpha = 1;
  }
  function comboBar(x, y, mult, fill) {
    c.textAlign = 'left'; c.font = F(700, 30); c.fillStyle = mult > 1 ? COL.gold : COL.dim; c.fillText(`Combo ×${mult}`, x, y);
    c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(x, y + 12, 220, 10); c.fillStyle = COL.gold; c.fillRect(x, y + 12, 220 * clamp(fill), 10);
  }

  /* ---------- i giochi ---------- */
  // Ogni gioco: step(t, dt, B) disegna e aggiorna; result() il punteggio; bot(t) come si muove il giocatore virtuale.
  // Le distanze si misurano in larghezze di spalle o in lunghezze del braccio, così valgono a ogni distanza dalla camera.
  const PLAY = {
    palloncini(level) {
      const reach = [1.2, 1.4, 1.6, 1.8, 2][level - 1], life = [5, 4.2, 3.6, 3.1, 2.6][level - 1], many = [1, 1, 2, 2, 3][level - 1], colored = level >= 3;
      let list = [], score = 0, pops = 0, miss = 0, wrong = 0, combo = 0, next = 0.3, n = 0, lastSide = 1, recent = []; const side = { L: 0, R: 0 };
      // I palloncini nascono attorno a una spalla, da vicino fino a oltre la distanza del braccio (dal livello 3 serve
      // un passo o un affondo): in basso di lato, in fuori, in alto, mai davanti alla testa e lontani dagli ultimi usciti.
      function spawn(t) {
        const s = Math.random() < 0.75 ? -lastSide : lastSide; lastSide = s;
        const o = { x: base.sh.x + s * base.shW / 2, y: base.sh.y }, arm = Math.max(base.armLen, base.shW * 1.5);
        const head = { x: base.sh.x, y: base.sh.y - base.shW * 0.75 }, rb = Math.max(42, base.shW * 0.32);
        let best = null, bestScore = -1;
        for (let k = 0; k < 24; k++) {
          const ang = (-60 + Math.random() * 185) * DEG, r = arm * Math.sqrt(0.42 + Math.random() * (reach * reach - 0.42));
          const x = o.x + s * Math.cos(ang) * r, y = o.y - Math.sin(ang) * r;
          // fuori dallo schermo si scarta: schiacciati sul bordo finirebbero tutti in fila sopra la testa
          if (x < rb + 40 || x > W - rb - 40 || y < rb + 110 || y > H - rb - 40) continue;
          const far = Math.min(dist({ x, y }, head) / (base.shW * 1.1), ...list.map((b) => dist({ x, y }, { x: b.x, y: b.y }) / (rb * 3)), ...recent.map((q) => dist({ x, y }, q) / (arm * 0.9)), 3);
          if (far > bestScore) { best = { x, y }; bestScore = far; }
          if (far >= 1) break; // il primo punto libero: così si riempie tutta la zona, non solo i bordi
        }
        if (!best) best = { x: clamp(o.x + s * arm * 0.9, rb + 40, W - rb - 40), y: clamp(o.y + arm * 0.2, rb + 110, H - rb - 40) };
        recent = [best, ...recent].slice(0, 3); n++;
        const gold = n % 7 === 0, hand = colored ? (Math.random() < 0.25 ? (s < 0 ? 'R' : 'L') : s < 0 ? 'L' : 'R') : null;
        list.push({ x: best.x, y: best.y, y0: best.y, t0: t, r: rb, gold, hand, wob: Math.random() * 6 });
      }
      return {
        step(t, dt, B) {
          if (t >= next && list.length < many) { spawn(t); next = t + 0.5 + Math.random() * 0.6; }
          scene();
          for (const b of list) {
            const age = t - b.t0; b.y = b.y0 - age * 14; const x = b.x + Math.sin(t * 2 + b.wob) * 8;
            const col = b.gold ? COL.gold : b.hand === 'L' ? COL.blue : b.hand === 'R' ? COL.orange : COL.red;
            c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, b.y + b.r); c.quadraticCurveTo(x + 10, b.y + b.r + 30, x, b.y + b.r + 60); c.stroke();
            c.save(); c.globalAlpha = clamp(1.4 - age / life); c.shadowColor = col; c.shadowBlur = 20; c.fillStyle = col;
            c.beginPath(); c.ellipse(x, b.y, b.r * 0.86, b.r, 0, 0, Math.PI * 2); c.fill(); c.restore();
            c.fillStyle = 'rgba(255,255,255,0.45)'; c.beginPath(); c.ellipse(x - b.r * 0.3, b.y - b.r * 0.35, b.r * 0.18, b.r * 0.28, -0.4, 0, Math.PI * 2); c.fill();
            if (b.hand) { c.fillStyle = '#fff'; c.font = F(800, 34); c.textAlign = 'center'; c.fillText(b.hand === 'L' ? 'S' : 'D', x, b.y + 12); }
            b.dx = x;
          }
          for (const b of [...list]) {
            let by = null;
            for (const k of ['L', 'R']) { const h = B?.hands[k]; if (h && Math.hypot(h.x - b.dx, h.y - b.y) < b.r + 18) by = by ?? k; }
            if (by) {
              list.splice(list.indexOf(b), 1);
              if (b.hand && by !== b.hand) { wrong++; combo = 0; beep(220, 150); popup(b.dx, b.y, b.hand === 'L' ? 'Con la sinistra!' : 'Con la destra!', COL.red, 36); continue; }
              combo++; pops++; side[by]++;
              const mult = Math.min(4, 1 + Math.floor(combo / 4)), pts = (b.gold ? 30 : 10) * mult; score += pts;
              burst(b.dx, b.y, b.gold ? COL.gold : COL.ink, b.gold ? 40 : 24); popup(b.dx, b.y - 20, `+${pts}`); tone(Math.min(12, combo));
            } else if (t - b.t0 > life) { list.splice(list.indexOf(b), 1); miss++; combo = 0; beep(300, 80); }
          }
          body(B); drawFx(dt);
          comboBar(40, 110, Math.min(4, 1 + Math.floor(combo / 4)), (combo % 4) / 4);
          hud(`${score} punti`, `${pops} scoppiati`, colored ? 'Blu con la mano sinistra, arancione con la destra' : 'Tocca i palloncini con le mani');
          return false;
        },
        snap: () => list.length >= 2 && FX.pops.length === 0,
        result() {
          return { score, details: { pops, miss, wrong, left: side.L, right: side.R }, lines: [`Palloncini scoppiati ${pops}, persi ${miss}${colored ? `, mano sbagliata ${wrong}` : ''}`, `Mano sinistra ${side.L}, mano destra ${side.R}`] };
        },
        bot(t) {
          const b = list[0]; if (!b) return {};
          const k = b.hand ?? (b.dx < base.sh.x ? 'L' : 'R'), age = t - b.t0, aim = { x: b.dx ?? b.x, y: b.y };
          const sh = { x: base.sh.x + (k === 'L' ? -1 : 1) * base.shW / 2, y: base.sh.y };
          const f = clamp(age / 1.1);
          const rest = { x: sh.x + (k === 'L' ? -1 : 1) * 30, y: sh.y + base.armLen };
          return { [k === 'L' ? 'hL' : 'hR']: { x: lerp(rest.x, aim.x, f), y: lerp(rest.y, aim.y, f) } };
        },
      };
    },
    specchio(level) {
      const tol = [30, 24, 19, 15, 12][level - 1], hold = [0.6, 0.8, 1, 1.2, 1.5][level - 1], limit = [8, 7, 6, 5, 4][level - 1];
      const POSES = [[180, 180, 'Braccia in alto'], [90, 90, 'Braccia aperte'], [180, 15, 'Sinistro in alto'], [15, 180, 'Destro in alto'], [135, 135, 'Braccia a Y'], [45, 45, 'Braccia basse e aperte'], [90, 180, 'Destro su, sinistro aperto'], [180, 90, 'Sinistro su, destro aperto'], [135, 45, 'Diagonale'], [45, 135, 'Diagonale']];
      const order = [...POSES].sort(() => Math.random() - 0.5);
      let i = 0, held = 0, t0 = 0, score = 0, miss = 0; const errs = { L: [], R: [] };
      return {
        step(t, dt, B) {
          const [aL, aR, name] = order[i % order.length];
          if (!t0) t0 = t;
          const eL = B?.arm.L != null ? Math.abs(B.arm.L - aL) : 999, eR = B?.arm.R != null ? Math.abs(B.arm.R - aR) : 999;
          const inL = eL < tol, inR = eR < tol;
          held = inL && inR ? held + dt : Math.max(0, held - dt * 2);
          scene();
          // sagoma da copiare, sulle spalle della persona
          const sh = B?.sh ?? base.sh, sw = B?.shW ?? base.shW, len = base.armLen;
          for (const [k, s, a, good] of [['L', -1, aL, inL], ['R', 1, aR, inR]]) {
            const o = { x: sh.x + s * sw / 2, y: sh.y };
            c.strokeStyle = (good ? COL.green : COL.gold) + 'aa'; c.lineWidth = 46; c.lineCap = 'round';
            c.beginPath(); c.moveTo(o.x, o.y); c.lineTo(o.x + s * Math.sin(a * DEG) * len, o.y + Math.cos(a * DEG) * len); c.stroke();
          }
          body(B, { solid: true });
          const cx = sh.x, cy = Math.max(160, sh.y - len - 40);
          ring(cx, cy, 44, held > 0 ? COL.green : COL.dim, clamp(held / hold), 8);
          if (held >= hold) {
            score++; burst(cx, cy, COL.green, 30); popup(cx, cy - 40, 'Giusto!', COL.green); beep(880 + Math.min(score, 10) * 40, 120);
            i++; held = 0; t0 = t;
          } else if (t - t0 > limit) {
            miss++; errs.L.push(eL); errs.R.push(eR); beep(240, 140); popup(cx, cy - 40, 'Prossima', COL.dim, 36); i++; held = 0; t0 = t;
          }
          c.fillStyle = 'rgba(255,255,255,0.15)'; c.fillRect(W / 2 - 200, 96, 400, 10); c.fillStyle = COL.gold; c.fillRect(W / 2 - 200, 96, 400 * clamp(1 - (t - t0) / limit), 10);
          hud(`${score} posizioni`, `${i + 1}ª`, `${name}: metti le braccia nella sagoma gialla`);
          drawFx(dt);
          return false;
        },
        snap: (t) => t - t0 > 0.5 && t - t0 < 0.9 && order[i % order.length][0] !== order[i % order.length][1],
        result() { return { score, details: { done: score, missed: miss, tol }, lines: [`Posizioni riuscite ${score}, saltate ${miss}`, `Tolleranza ±${tol}°, tenuta ${it(hold, 1)} s`] }; },
        bot(t) { const [aL, aR] = order[i % order.length], k = clamp((t - t0) / 1.4); return { aL: lerp(12, aL, k), aR: lerp(12, aR, k) }; },
      };
    },
    reazione(level) {
      const pads = level >= 2 ? 4 : 2, noGo = level >= 3 ? [0, 0, 0.2, 0.25, 0.3][level - 1] : 0, padR = [90, 80, 74, 68, 62][level - 1];
      let state = 'rest', tNext = 1.2, lit = null, red = false, tLit = 0, rts = [], errors = 0, early = 0, done = 0, lastRt = null;
      const spots = () => {
        const s = base.sh, a = base.armLen * 0.85, w = base.shW / 2;
        // in basso di lato all'altezza della vita, in alto in diagonale sopra le spalle (dentro lo schermo e senza sovrapporsi)
        const low = pads === 4 ? s.y + a * 0.6 : s.y + a * 0.1, high = Math.max(padR + 90, s.y - a * 0.45);
        const list = [{ x: s.x - w - a * 0.85, y: low, k: 'L' }, { x: s.x + w + a * 0.85, y: low, k: 'R' }];
        if (pads === 4) list.push({ x: s.x - w - a * 0.4, y: Math.min(high, low - padR * 2.2), k: 'L' }, { x: s.x + w + a * 0.4, y: Math.min(high, low - padR * 2.2), k: 'R' });
        return list.map((p) => ({ ...p, x: clamp(p.x, padR + 20, W - padR - 20), y: clamp(p.y, padR + 90, H - padR - 20) }));
      };
      const handsHome = (B) => B && ['L', 'R'].every((k) => !B.hands[k] || B.hands[k].y > base.sh.y + base.armLen * 0.35);
      return {
        step(t, dt, B) {
          const S = spots();
          const touching = (p) => B && ['L', 'R'].some((k) => B.hands[k] && Math.hypot(B.hands[k].x - p.x, B.hands[k].y - p.y) < padR + 16);
          if (state === 'rest') {
            if (!handsHome(B)) tNext = Math.max(tNext, t + 0.6);
            else if (t >= tNext) { lit = Math.floor(Math.random() * S.length); red = Math.random() < noGo; tLit = t; state = 'lit'; beep(red ? 300 : 1000, 90); }
            else if (S.some(touching)) { early++; tNext = t + 1.2; beep(200, 120); popup(W / 2, H / 2, 'Troppo presto', COL.red, 40); }
          } else if (state === 'lit') {
            const p = S[lit];
            if (touching(p)) {
              if (red) { errors++; beep(180, 220); popup(p.x, p.y - padR, 'Era rosso!', COL.red, 40); }
              else { const rt = (t - tLit) * 1000; rts.push(rt); lastRt = rt; done++; burst(p.x, p.y, COL.green, 26); popup(p.x, p.y - padR, `${Math.round(rt)} ms`, COL.green, 42); beep(1300, 90); }
              state = 'rest'; tNext = t + 1 + Math.random() * 1.8;
            } else if (t - tLit > (red ? 1.6 : 3)) {
              if (red) { done++; popup(p.x, p.y - padR, 'Bravo, fermo', COL.green, 36); } else { errors++; popup(p.x, p.y - padR, 'Troppo lento', COL.dim, 36); }
              state = 'rest'; tNext = t + 1 + Math.random() * 1.5;
            }
          }
          scene();
          S.forEach((p, j) => {
            const on = state === 'lit' && j === lit, col = on ? (red ? COL.red : COL.green) : 'rgba(255,255,255,0.18)';
            c.save(); if (on) { c.shadowColor = col; c.shadowBlur = 50; }
            c.fillStyle = on ? col : 'rgba(255,255,255,0.06)'; c.beginPath(); c.roundRect(p.x - padR, p.y - padR, padR * 2, padR * 2, 24); c.fill(); c.restore();
            c.strokeStyle = on ? '#fff' : (p.k === 'L' ? COL.blue : COL.orange); c.lineWidth = 5; c.beginPath(); c.roundRect(p.x - padR, p.y - padR, padR * 2, padR * 2, 24); c.stroke();
            if (on && red) { c.fillStyle = '#fff'; c.font = F(800, 40); c.textAlign = 'center'; c.fillText('FERMO', p.x, p.y + 14); }
          });
          body(B); drawFx(dt);
          const avg = rts.length ? rts.reduce((a, b) => a + b, 0) / rts.length : null;
          hud(avg ? `Media ${Math.round(avg)} ms` : 'Media –', `${done} prove`, state === 'rest' && !handsHome(B) ? 'Abbassa le mani lungo i fianchi' : state === 'rest' ? 'Mani giù, pronto…' : red ? 'Rosso: non toccare!' : 'Tocca il verde!');
          return false;
        },
        snap: (t) => state === 'lit' && !red && t - tLit > 0.45,
        result() {
          const avg = rts.length ? Math.round(rts.reduce((a, b) => a + b, 0) / rts.length) : 0, best = rts.length ? Math.round(Math.min(...rts)) : null;
          return { score: avg, details: { trials: rts.length, best, errors, early }, lines: [`Tocchi validi ${rts.length}, il più veloce ${best ?? '–'} ms`, `Errori ${errors}, partenze anticipate ${early}`] };
        },
        bot(t) {
          if (state !== 'lit' || red || t - tLit < 0.32) return {};
          const p = spots()[lit], f = clamp((t - tLit - 0.32) / 0.3);
          const sh = { x: base.sh.x + (p.k === 'L' ? -1 : 1) * base.shW / 2, y: base.sh.y + base.armLen };
          return { [p.k === 'L' ? 'hL' : 'hR']: { x: lerp(sh.x, p.x, f), y: lerp(sh.y, p.y, f) } };
        },
      };
    },
    slalom(level) {
      const speed = [230, 280, 330, 380, 430][level - 1], gap = [300, 260, 230, 205, 180][level - 1], ampl = [0.35, 0.45, 0.55, 0.6, 0.65][level - 1];
      const gates = []; let y = H + 100, passed = 0, missed = 0, x = W / 2, streak = 0, best = 0;
      const lanes = (j) => W / 2 + Math.sin(j * 1.9 + 0.4) * W * 0.27 * (j % 3 === 2 ? 0.4 : 1);
      for (let j = 0; j < 40; j++) gates.push({ y: y + j * 330, x: lanes(j), done: false });
      const skierY = H * 0.3;
      return {
        step(t, dt, B) {
          const want = B?.lean != null ? W / 2 + clamp(B.lean / ampl, -1.3, 1.3) * W * 0.36 : x;
          x = lerp(x, want, clamp(dt * 8));
          for (const g of gates) g.y -= speed * dt;
          for (const g of gates) if (!g.done && g.y <= skierY) {
            g.done = true;
            if (Math.abs(x - g.x) < gap / 2) { passed++; streak++; best = Math.max(best, streak); burst(g.x, g.y, COL.gold, 18); tone(Math.min(12, streak)); }
            else { missed++; streak = 0; beep(220, 140); popup(g.x, g.y, 'Mancata', COL.red, 36); }
          }
          scene(0.8);
          const snow = c.createLinearGradient(0, 0, 0, H); snow.addColorStop(0, 'rgba(225,236,247,0.93)'); snow.addColorStop(1, 'rgba(190,210,232,0.93)');
          c.fillStyle = snow; c.fillRect(0, 0, W, H);
          c.fillStyle = 'rgba(120,150,185,0.35)'; for (let k = 0; k < 26; k++) { const yy = ((k * 61 - t * speed) % (H + 61) + H + 61) % (H + 61), xx = (k * 397) % W; c.fillRect(xx, yy, 60, 3); }
          for (const g of gates) {
            if (g.y < -60 || g.y > H + 60) continue;
            const col = g.done ? 'rgba(80,100,125,0.35)' : (gates.indexOf(g) % 2 ? COL.red : '#1f6fd1');
            for (const s of [-1, 1]) { const gx = g.x + s * gap / 2; c.fillStyle = col; c.fillRect(gx - 8, g.y - 80, 16, 92); c.beginPath(); c.moveTo(gx, g.y - 80); c.lineTo(gx - s * 64, g.y - 62); c.lineTo(gx, g.y - 44); c.fill(); }
          }
          // sciatore
          const tilt = clamp((want - x) / 200, -0.5, 0.5);
          c.save(); c.translate(x, skierY); c.rotate(tilt); c.scale(1.7, 1.7);
          c.strokeStyle = '#13243a'; c.lineWidth = 7; c.lineCap = 'round'; c.beginPath(); c.moveTo(-36, 30); c.lineTo(36, 30); c.moveTo(-36, 40); c.lineTo(36, 40); c.stroke();
          c.fillStyle = COL.orange; c.beginPath(); c.roundRect(-16, -34, 32, 56, 10); c.fill();
          c.strokeStyle = '#13243a'; c.lineWidth = 4; c.beginPath(); c.moveTo(-22, -10); c.lineTo(-40, 34); c.moveTo(22, -10); c.lineTo(40, 34); c.stroke();
          c.fillStyle = '#13243a'; c.beginPath(); c.arc(0, -50, 16, 0, Math.PI * 2); c.fill(); c.restore();
          // indicatore dello spostamento
          c.fillStyle = 'rgba(19,36,58,0.25)'; c.fillRect(W / 2 - 300, H - 120, 600, 12);
          c.fillStyle = COL.orange; c.fillRect(W / 2 - 300 + 300 * (1 + clamp((B?.lean ?? 0) / ampl, -1, 1)) - 8, H - 132, 16, 36);
          drawFx(dt);
          c.textAlign = 'left'; c.fillStyle = '#13243a'; c.font = F(700, 44); c.fillText(`${passed} porte`, 40, 66);
          c.textAlign = 'right'; c.fillText(`Serie ${streak}`, W - 40, 66);
          c.textAlign = 'center'; c.font = F(600, 30); c.fillText('Sposta il busto a destra e a sinistra', W / 2, H - 34);
          return false;
        },
        result() { return { score: passed, details: { passed, missed, bestStreak: best }, lines: [`Porte passate ${passed}, mancate ${missed}`, `Serie migliore ${best}`] }; },
        bot() { const g = gates.find((q) => !q.done); return { lean: g ? ((g.x - W / 2) / (W * 0.36)) * ampl : 0 }; },
      };
    },
    ascensore(level) {
      const depth = [0.12, 0.16, 0.2, 0.24, 0.28][level - 1], band = [0.06, 0.05, 0.045, 0.04, 0.035][level - 1];
      // piani: 0 = in piedi, 1 = squat alla profondità del livello. Si sale e si scende con delle soste.
      const plan = []; let tt = 0;
      const floors = [0, 0.5, 1, 0.5, 0, 0.75, 1, 0.25, 1, 0.5, 0];
      for (let k = 0; k < 60; k++) { const f = floors[k % floors.length], hold = level >= 4 ? 2.5 : 2; plan.push({ t: tt, f }); tt += hold; plan.push({ t: tt, f }); tt += 1.6; }
      const target = (t) => { for (let k = 1; k < plan.length; k++) if (t < plan[k].t) { const a = plan[k - 1], b = plan[k]; const u = (t - a.t) / (b.t - a.t); return lerp(a.f, b.f, (1 - Math.cos(Math.PI * u)) / 2); } return 0; };
      let inside = 0, total = 0, maxDepth = 0, cur = 0;
      return {
        step(t, dt, B) {
          const goal = target(t);
          if (B?.depth != null) cur = clamp(B.depth / depth, -0.2, 1.5);
          maxDepth = Math.max(maxDepth, B?.depth ?? 0);
          const ok2 = Math.abs(cur - goal) < band / depth; if (B?.depth != null) { total += dt; if (ok2) inside += dt; }
          scene(0.55);
          // edificio
          const x0 = W - 420, x1 = W - 120, y0 = 130, y1 = H - 110, Y = (f) => y0 + f * (y1 - y0);
          c.fillStyle = 'rgba(255,255,255,0.06)'; c.fillRect(x0, y0 - 40, x1 - x0, y1 - y0 + 80);
          for (let k = 0; k <= 4; k++) { c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(x0, Y(k / 4), x1 - x0, 2); c.fillStyle = COL.dim; c.font = F(600, 24); c.textAlign = 'right'; c.fillText(['In piedi', '', 'Metà', '', 'Giù'][k], x0 - 14, Y(k / 4) + 8); }
          const bh = (band / depth) * (y1 - y0);
          c.fillStyle = (ok2 ? COL.green : COL.gold) + '55'; c.fillRect(x0 - 10, Y(goal) - bh, x1 - x0 + 20, bh * 2);
          c.strokeStyle = ok2 ? COL.green : COL.gold; c.lineWidth = 4; c.strokeRect(x0 - 10, Y(goal) - bh, x1 - x0 + 20, bh * 2);
          c.save(); c.shadowColor = ok2 ? COL.green : COL.ink; c.shadowBlur = 24; c.fillStyle = ok2 ? COL.green : COL.ink;
          c.beginPath(); c.roundRect(x0 + 40, Y(clamp(cur, 0, 1.15)) - 36, x1 - x0 - 80, 72, 10); c.fill(); c.restore();
          c.fillStyle = COL.bg; c.fillRect((x0 + x1) / 2 - 3, Y(clamp(cur, 0, 1.15)) - 28, 6, 56);
          body(B);
          hud(`${total ? Math.round((inside / total) * 100) : 0}% al piano`, '', ok2 ? 'Bene, resta lì' : cur < goal ? 'Scendi' : 'Sali');
          return false;
        },
        snap: (t) => target(t) > 0.7 && cur > 0.6,
        result() { const pct = total ? Math.round((inside / total) * 100) : 0; return { score: pct, details: { maxDepth, depth }, lines: [`Tempo al piano giusto ${pct}%`, `Discesa più profonda ${Math.round(maxDepth * 100)}% della lunghezza della gamba`] }; },
        bot(t) { return { squat: clamp(target(t - 0.35) * depth / 0.395 + Math.sin(t * 3) * 0.01) }; },
      };
    },
    muro(level) {
      const every = [3.6, 3.1, 2.7, 2.4, 2.1][level - 1], travel = [2.6, 2.3, 2, 1.8, 1.6][level - 1];
      const TYPES = level >= 2 ? ['sinistra', 'destra', 'giù', 'centro'] : ['sinistra', 'destra', 'giù'];
      let walls = [], nextT = 1.2, passed = 0, hit = 0, last = null; const byType = {};
      const fits = (type, B) => {
        if (!B) return false;
        if (type === 'sinistra') return B.lean < -0.45;
        if (type === 'destra') return B.lean > 0.45;
        if (type === 'giù') return (B.depth ?? 0) > 0.12 || (B.rise ?? 0) < -0.55;
        return Math.abs(B.lean) < 0.3 && (B.depth ?? 0) < 0.08;
      };
      return {
        step(t, dt, B) {
          if (t >= nextT) { let ty; do ty = TYPES[Math.floor(Math.random() * TYPES.length)]; while (ty === last && Math.random() < 0.6); last = ty; walls.push({ t0: t, type: ty, done: false }); nextT = t + every; }
          scene(0.5);
          for (const w of walls) {
            const k = clamp((t - w.t0) / travel), s = 0.12 + k * k * 0.95;
            const cx = W / 2, cy = H / 2 + 40, ww = W * s, hh = H * s;
            if (k >= 1 && !w.done) {
              w.done = true; const okk = fits(w.type, B); (byType[w.type] ??= [0, 0])[okk ? 0 : 1]++;
              if (okk) { passed++; burst(W / 2, H / 2, COL.green, 30); popup(W / 2, H / 2 - 80, 'Passato!', COL.green); beep(990, 120); } else { hit++; beep(160, 260); popup(W / 2, H / 2 - 80, 'Urtato', COL.red); }
            }
            if (w.done && t - w.t0 > travel + 0.25) continue;
            c.save(); c.globalAlpha = w.done ? 0.35 : 0.85;
            const path = new Path2D(); path.rect(cx - ww / 2, cy - hh / 2, ww, hh);
            const hx = { sinistra: -0.27, destra: 0.27, 'giù': 0, centro: 0 }[w.type] * ww, hy = w.type === 'giù' ? hh * 0.18 : -hh * 0.02;
            const hw = w.type === 'centro' ? ww * 0.2 : ww * 0.27, hhh = w.type === 'giù' ? hh * 0.5 : hh * 0.82;
            path.roundRect(cx + hx - hw / 2, cy + hy - hhh / 2, hw, hhh, 20 * s);
            c.fillStyle = w.done ? '#3a4a5c' : '#7b8da3'; c.fill(path, 'evenodd');
            c.strokeStyle = COL.gold; c.lineWidth = 4 + 6 * s; c.beginPath(); c.roundRect(cx + hx - hw / 2, cy + hy - hhh / 2, hw, hhh, 20 * s); c.stroke();
            c.restore();
          }
          walls = walls.filter((w) => t - w.t0 < travel + 0.3);
          body(B, { solid: true }); drawFx(dt);
          const nxt = walls.find((w) => !w.done);
          hud(`${passed} muri`, `Urtati ${hit}`, nxt ? { sinistra: 'Spostati a sinistra', destra: 'Spostati a destra', 'giù': 'Accosciati', centro: 'Al centro, dritto' }[nxt.type] : 'Pronto');
          return false;
        },
        snap: (t) => walls.some((w) => !w.done && w.type !== 'centro' && (t - w.t0) / travel > 0.8),
        result() { return { score: passed, details: { passed, hit, byType }, lines: [`Muri passati ${passed}, urtati ${hit}`, Object.entries(byType).map(([k, [a, b]]) => `${k} ${a}/${a + b}`).join(' · ')] }; },
        bot(t) {
          const w = walls.find((q) => !q.done); if (!w) return {};
          const k = clamp((t - w.t0 - travel * 0.35) / (travel * 0.4));
          return w.type === 'sinistra' ? { lean: -0.8 * k } : w.type === 'destra' ? { lean: 0.8 * k } : w.type === 'giù' ? { squat: 0.9 * k } : {};
        },
      };
    },
    fenicottero(level) {
      const turn = [10, 12, 15, 20, 25][level - 1], sway = [0.16, 0.13, 0.1, 0.08, 0.065][level - 1], arms = level >= 4;
      let side = 'L', tSide = 0, onLeg = { L: 0, R: 0 }, still = { L: 0, R: 0 }, prev = null, swayV = 0, growth = 0, drops = 0, wasUp = false;
      return {
        step(t, dt, B) {
          if (t - tSide >= turn) { side = side === 'L' ? 'R' : 'L'; tSide = t; say(side === 'L' ? 'Ora alza il piede sinistro' : 'Ora alza il piede destro'); beep(700, 120); growth = 0; }
          const lift = B?.footLift ? B.footLift[side] : 0, other = B?.footLift ? B.footLift[side === 'L' ? 'R' : 'L'] : 0;
          const up = lift > 0.06 && other < 0.04 && (!arms || ['L', 'R'].every((k) => B?.hands[k] && B.hands[k].y < B.sh.y));
          if (B && prev) { const v = Math.hypot(B.sh.x - prev.x, B.sh.y - prev.y) / base.shW / Math.max(dt, 0.001); swayV = lerp(swayV, v, clamp(dt * 3)); }
          prev = B ? { ...B.sh } : null;
          const steady = up && swayV < sway * 6;
          if (up) { onLeg[side] += dt; if (steady) { still[side] += dt; growth += dt; } }
          if (wasUp && !up) { drops++; growth = Math.max(0, growth - 3); beep(250, 120); }
          wasUp = up;
          scene(0.55);
          // albero
          const gx = 230, gy = H - 90, h = clamp(growth / turn) * (H - 260);
          c.fillStyle = '#6b4b2e'; c.fillRect(gx - 14, gy - h, 28, h);
          for (let k = 0; k < Math.floor(h / 70); k++) { const yy = gy - 60 - k * 70; c.fillStyle = k % 2 ? '#2fb36b' : '#3fd27f'; c.beginPath(); c.ellipse(gx + (k % 2 ? 40 : -40), yy, 54, 30, 0, 0, Math.PI * 2); c.fill(); }
          c.fillStyle = '#2c3e2f'; c.fillRect(60, gy, 340, 10);
          // stabilità
          const st = clamp(1 - swayV / (sway * 10));
          c.fillStyle = 'rgba(255,255,255,0.1)'; c.fillRect(W - 140, 140, 40, H - 300); c.fillStyle = steady ? COL.green : up ? COL.gold : COL.dim;
          c.fillRect(W - 140, 140 + (H - 300) * (1 - st), 40, (H - 300) * st); c.fillStyle = COL.dim; c.font = F(600, 22); c.textAlign = 'center'; c.fillText('Fermo', W - 120, 125);
          body(B, { solid: true });
          const name = side === 'L' ? 'sinistro' : 'destro';
          hud(`${it(still.L + still.R, 0)} s fermo`, `${Math.ceil(turn - (t - tSide))} s`, up ? (steady ? 'Ottimo, resta così' : 'Più fermo con il busto') : `Alza il piede ${name}${arms ? ' e porta le mani sopra le spalle' : ''}`);
          return false;
        },
        snap: () => wasUp && growth > 5,
        result() {
          const sc = Math.round(still.L + still.R);
          return { score: sc, details: { left: still.L, right: still.R, onLegL: onLeg.L, onLegR: onLeg.R, drops }, lines: [`Fermo su una gamba: sinistra ${it(still.L, 0)} s, destra ${it(still.R, 0)} s`, `Appoggi del piede ${drops}`] };
        },
        bot(t) { const k = clamp((t - tSide - 0.8) / 0.6); const p = { [side === 'L' ? 'fL' : 'fR']: 0.8 * k, lean: Math.sin(t * 2.1) * 0.03 }; if (arms) { p.aL = 160; p.aR = 160; } return p; },
      };
    },
    marcia(level) {
      const line = [0.35, 0.45, 0.55, 0.65, 0.75][level - 1], bpm = [70, 80, 90, 100, 110][level - 1];
      let steps = 0, last = null, upNow = { L: false, R: false }, cnt = { L: 0, R: 0 }, beatOk = 0, dist2 = 0, energy = 0, nextBeat = 0;
      const period = 60 / bpm;
      return {
        step(t, dt, B) {
          if (t >= nextBeat) { nextBeat += period; beep(steps % 2 ? 660 : 520, 40); }
          for (const k of ['L', 'R']) {
            const v = B?.kneeLift ? B.kneeLift[k] : 0, up = v > line;
            if (up && !upNow[k] && last !== k) {
              steps++; cnt[k]++; last = k; energy = Math.min(1, energy + 0.12);
              const ph = Math.abs(((t % period) + period) % period - period / 2) / (period / 2);
              if (ph > 0.6) beatOk++;
              burst(W / 2 + (k === 'L' ? -260 : 260), H - 220, k === 'L' ? COL.blue : COL.orange, 14, 250);
            }
            upNow[k] = up;
          }
          energy = Math.max(0, energy - dt * 0.08); dist2 += energy * dt * 8;
          scene(0.55);
          // linea delle ginocchia
          if (base.hipY && base.kneeY) {
            const y = base.kneeY - line * (base.kneeY - base.hipY);
            c.setLineDash([20, 14]); c.strokeStyle = COL.gold; c.lineWidth = 5; c.beginPath(); c.moveTo(base.sh.x - base.shW * 2.5, y); c.lineTo(base.sh.x + base.shW * 2.5, y); c.stroke(); c.setLineDash([]);
            c.fillStyle = COL.gold; c.font = F(700, 26); c.textAlign = 'left'; c.fillText('Ginocchia qui', base.sh.x + base.shW * 2.5 + 12, y + 9);
          }
          body(B, { solid: true });
          // energia e pista
          c.fillStyle = 'rgba(255,255,255,0.1)'; c.fillRect(60, 140, 36, H - 300); c.fillStyle = COL.orange; c.fillRect(60, 140 + (H - 300) * (1 - energy), 36, (H - 300) * energy);
          c.fillStyle = COL.dim; c.font = F(600, 22); c.textAlign = 'center'; c.fillText('Energia', 78, 125);
          const beat = 1 - (((t % period) + period) % period) / period;
          c.fillStyle = `rgba(255,196,77,${0.2 + beat * 0.6})`; c.beginPath(); c.arc(W - 120, 150, 26 + beat * 12, 0, Math.PI * 2); c.fill();
          drawFx(dt);
          hud(`${steps} passi`, `${bpm} al minuto`, 'Ginocchia sopra la linea, a tempo');
          return false;
        },
        snap: () => upNow.L || upNow.R,
        result() { return { score: steps, details: { left: cnt.L, right: cnt.R, onBeat: beatOk, bpm, line }, lines: [`Passi validi ${steps}: sinistra ${cnt.L}, destra ${cnt.R}`, `A tempo ${steps ? Math.round((beatOk / steps) * 100) : 0}%`] }; },
        bot(t) { const ph = (t / period) % 2, k = Math.max(0, Math.sin(Math.PI * (ph % 1))) * (line + 0.25); return ph < 1 ? { kL: k } : { kR: k }; },
      };
    },
  };

  /* ---------- avvio, calibrazione, fine ---------- */
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  async function sleep(ms) { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (!run || run.stopFlag) return; await frame(); } }
  let bot = null;
  const sense = () => features(bot ? synth(bot()) : readPose());

  async function settle(g) {
    // la persona si mette in posizione: serve vederla ferma per un attimo, tutta se il gioco lo chiede
    say(g.full ? 'Mettiti in piedi, tutto il corpo deve essere nell’inquadratura' : 'Mettiti davanti alla camera, braccia lungo i fianchi');
    base = null; const got = []; let since = 0, last = performance.now();
    while (true) {
      await frame(); if (!run || run.stopFlag) return false;
      const now = performance.now(), dt = (now - last) / 1000; last = now;
      const B = sense();
      const good = B && (!g.full || B.legs) && B.sh.y > H * 0.08;
      if (good) { since += dt; got.push(B); } else { since = 0; got.length = 0; }
      scene(0.45); body(B, { solid: true });
      const msg = !B ? 'Non ti vedo: mettiti davanti alla camera' : g.full && !B.legs ? 'Allontanati: devo vedere anche i piedi' : 'Resta fermo, braccia lungo i fianchi…';
      c.fillStyle = 'rgba(13,27,43,0.7)'; c.fillRect(0, H - 150, W, 150);
      c.textAlign = 'center'; c.fillStyle = good ? COL.green : COL.ink; c.font = F(700, 46); c.fillText(msg, W / 2, H - 80);
      c.fillStyle = 'rgba(255,255,255,0.15)'; c.fillRect(W / 2 - 250, H - 50, 500, 12); c.fillStyle = COL.green; c.fillRect(W / 2 - 250, H - 50, 500 * clamp(since / 1.5), 12);
      if (since >= 1.5) { setBase(got.slice(-40)); return true; }
    }
  }
  async function start(demo) {
    if (run) return;
    const level = Number($('gmLevel').value), dur = Number($('gmDur').value);
    run = { game: game.id, level, dur, stopFlag: false, demo }; resultShown = false;
    $('gmStop').hidden = false; lock(true);
    try {
      if (demo) { bot = () => ({}); }
      else {
        if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error('La camera si può usare solo da un indirizzo sicuro (https).');
        c.fillStyle = COL.bg; c.fillRect(0, 0, W, H); big('Preparo la camera', 'Il riconoscimento del corpo si carica la prima volta, può volerci qualche secondo');
        await openCamera();
        if (!pose) pose = await createPose(api.model());
      }
    } catch (e) {
      closeCamera(); run = null; lock(false); $('gmStop').hidden = true;
      c.fillStyle = COL.bg; c.fillRect(0, 0, W, H); big('Camera non disponibile', e.message || 'Controlla il permesso della camera nel browser'); resultShown = true; return;
    }
    if (!(await settle(game))) return;
    for (let i = 3; i > 0; i--) { beep(660, 90); const t0 = performance.now(); while (performance.now() - t0 < 1000) { if (!run || run.stopFlag) return; scene(); body(sense(), { solid: true }); big(String(i), game.name); await frame(); } }
    beep(990, 200); resetFx();
    const G = PLAY[game.id](level);
    let t = 0, last = performance.now(); const t0 = last;
    if (demo) bot = () => G.bot(t);
    while (true) {
      await frame(); if (!run || run.stopFlag) return;
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; t = (now - t0) / 1000;
      const B = sense();
      if (G.step(t, dt, B)) break;
      timeBar(t, dur);
      if (t >= dur) break;
    }
    await finish(G.result());
  }
  function lock(on) { $('gmStart').disabled = on; $('gmDemo').disabled = on; root.querySelectorAll('.gm-card').forEach((b) => { b.disabled = on; }); }
  function stop(user) {
    if (run) run.stopFlag = true;
    run = null; bot = null; closeCamera(); lock(false); $('gmStop').hidden = true;
    if (user) { resultShown = true; c.fillStyle = COL.bg; c.fillRect(0, 0, W, H); big('Gioco fermato', 'Non è stato salvato'); }
  }
  async function finish(res) {
    const demo = run.demo;
    const sess = { id: Date.now(), createdAt: Date.now(), person: who(), game: game.id, gameName: game.name, level: run.level, durationS: run.dur, score: res.score, unit: game.unit, details: res.details ?? {}, simulated: demo };
    run = null; bot = null; closeCamera(); lock(false); $('gmStop').hidden = true;
    const prev = (await allSessions().catch(() => [])).filter((s) => s.game === sess.game && s.level === sess.level && normName(s.person) === normName(sess.person) && !s.simulated);
    const pick = game.lower ? Math.min : Math.max, valid = prev.filter((s) => !game.lower || s.score > 0);
    const best = valid.length ? pick(...valid.map((s) => s.score)) : null;
    const better = !demo && best != null && sess.score > 0 && (game.lower ? sess.score < best : sess.score > best);
    await saveSession(sess).catch(() => {});
    resultShown = true; beep(1046, 250); say(`Fatto. ${it(res.score)} ${game.unit}`);
    const head = `${game.lower && !res.score ? '–' : it(res.score)} ${game.short}`;
    const sub = demo ? `${game.name}, livello ${sess.level}: prova senza camera, non conta per i record` : best == null ? `${game.name}, livello ${sess.level}: primo risultato salvato` : better ? `Nuovo record! Prima: ${it(best)} ${game.short}` : `Record: ${it(best)} ${game.short}`;
    const draw = () => { c.fillStyle = COL.bg; c.fillRect(0, 0, W, H); big(head, sub); if (res.lines?.length) { c.textAlign = 'center'; c.font = F(500, 30); c.fillStyle = COL.ink; res.lines.filter(Boolean).forEach((l, i) => c.fillText(l, W / 2, H / 2 + 190 + i * 42)); } };
    draw();
    if (better) { burst(W / 2, H / 2 - 60, COL.gold, 60, 600); const t0 = performance.now(); let l = t0; while (performance.now() - t0 < 900) { await frame(); const n = performance.now(); draw(); drawFx((n - l) / 1000); l = n; } }
    renderHistory();
  }

  /* ---------- storico ---------- */
  async function renderHistory() {
    const name = who(), box = $('gmHist');
    $('gmWho').textContent = name || 'nessuno: scrivi il nome in “Persona” nella pagina Esercizi';
    const list = (await allSessions().catch(() => [])).filter((s) => !name || normName(s.person) === normName(name)).slice(0, 40);
    if (!list.length) { box.textContent = name ? 'Nessun gioco salvato per questa persona.' : 'Scrivi il nome della persona nella pagina Esercizi per vedere i suoi giochi.'; return; }
    const best = {};
    for (const s of list) { if (s.simulated) continue; const k = `${s.game}|${s.level}`, lower = GAMES.find((g) => g.id === s.game)?.lower; if (lower && !(s.score > 0)) continue; best[k] = best[k] == null ? s.score : lower ? Math.min(best[k], s.score) : Math.max(best[k], s.score); }
    box.innerHTML = `<table><thead><tr><th>Data</th><th>Gioco</th><th>Livello</th><th>Risultato</th><th></th></tr></thead><tbody>${list.map((s) => `<tr><td>${new Date(s.createdAt).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</td><td>${esc(s.gameName)}${s.simulated ? ' <small>(prova senza camera)</small>' : ''}</td><td>${s.level}</td><td>${it(s.score)} ${esc(s.unit)}${!s.simulated && s.score === best[`${s.game}|${s.level}`] ? ' <b class="gm-best">record</b>' : ''}</td><td><button type="button" class="quiet" data-del="${s.id}">Elimina</button></td></tr>`).join('')}</tbody></table>`;
    box.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => { if (!confirm('Eliminare questo gioco dallo storico?')) return; await deleteSession(Number(b.dataset.del)); renderHistory(); }; });
  }

  /* ---------- comandi ---------- */
  for (const b of root.querySelectorAll('.gm-card')) b.onclick = () => {
    if (run) return;
    game = GAMES.find((g) => g.id === b.dataset.g);
    root.querySelectorAll('.gm-card').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    resultShown = false; idle();
  };
  $('gmStart').onclick = () => start(false);
  $('gmDemo').onclick = () => start(true);
  $('gmStop').onclick = () => stop(true);
  $('gmFull').onclick = () => { const a = $('gmArena'); if (document.fullscreenElement) document.exitFullscreen(); else a.requestFullscreen?.().catch(() => {}); };

  // Anteprime: ogni gioco viene giocato qualche secondo dal giocatore virtuale, senza suoni, e se ne fotografa un istante.
  let thumbsDone = false;
  function makeThumbs() {
    if (thumbsDone) return; thumbsDone = true;
    mute = true;
    const rnd = Math.random; let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const tiny = document.createElement('canvas'); tiny.width = 400; tiny.height = 225; const tc = tiny.getContext('2d');
    const SHOT = { palloncini: 3, specchio: 1.6, reazione: 2, slalom: 4.2, ascensore: 3, muro: 3, fenicottero: 6, marcia: 3 };
    // riquadro della scena da usare per l'anteprima: x, y, larghezza (16:9)
    const CROP = { palloncini: [260, 20, 1080], specchio: [320, 0, 960], reazione: [200, 60, 1200], slalom: [240, 40, 1120], ascensore: [420, 90, 1180], fenicottero: [0, 20, 1560], marcia: [20, 20, 1560] };
    thumbMode = true;
    for (const g of GAMES) {
      try {
        resetFx(); base = null; setBase([features(synth({}))]);
        const G = PLAY[g.id](g.id === 'palloncini' ? 3 : 2), end = SHOT[g.id] ?? 3, dt = 1 / 30;
        // dopo il tempo indicato si aspetta un istante con dell'azione in scena
        for (let t = 0; t <= end + 12; t += dt) { G.step(t, dt, features(synth(G.bot(t)))); if (t >= end && (!G.snap || G.snap(t))) break; }
        const [x, y, w] = CROP[g.id] ?? [0, 0, W];
        tc.drawImage(cv, x, y, w, w * 9 / 16, 0, 0, tiny.width, tiny.height);
        const img = root.querySelector(`img[data-thumb="${g.id}"]`); if (img) img.src = tiny.toDataURL('image/jpeg', 0.82);
      } catch (e) { console.warn('anteprima', g.id, e); }
    }
    thumbMode = false; resetFx(); base = null; Math.random = rnd; mute = false;
  }

  (function preview() { requestAnimationFrame(preview); if (!root.hidden && !run && !resultShown && !document.hidden) idle(); })();
  return {
    show() { if (!run) makeThumbs(); renderHistory(); listCams(); if (!run && !resultShown) idle(); },
    hide() { if (run) stop(false); },
  };
}
