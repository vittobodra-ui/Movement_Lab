// Allenamento dell'equilibrio con la Wii Balance Board: esercizi a schermo con il centro di pressione come comando.
// Pensati per adulti in riabilitazione o allenamento: obiettivi chiari, livelli, punteggio e storico per cliente.
import { footLoads } from './stabilometria-signal.js';

const $ = (id) => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const it = (v, d = 0) => (Number.isFinite(v) ? v.toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const normName = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('it');

/* ---------- archivio degli allenamenti ---------- */
const DB = 'allenamento-equilibrio', STORE = 'sessions';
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

/* ---------- esercizi ---------- */
const GAMES = [
  { id: 'bersagli', name: 'Bersagli', what: 'Sposta il peso verso il bersaglio e restaci un attimo, poi torna al centro. Allena i limiti di stabilità in 8 direzioni.', unit: 'punti' },
  { id: 'inseguimento', name: 'Inseguimento', what: 'Tieni il punto dentro il cerchio che si muove. Allena il controllo fine e continuo del peso.', unit: '% nel cerchio' },
  { id: 'trasferimento', name: 'Trasferimento del carico', what: 'Segui la fascia che si sposta tra piede sinistro e destro. Allena il passaggio del peso da una gamba all’altra.', unit: '% nella fascia' },
  { id: 'prescritto', name: 'Carico prescritto', what: 'Mantieni la percentuale di carico indicata sul piede sinistro. Utile dopo un intervento o un infortunio.', unit: '% nella fascia' },
  { id: 'fermo', name: 'Stabilità al centro', what: 'Resta dentro il cerchio centrale il più fermo possibile. Si può fare anche su un piede, su cuscino o a occhi chiusi.', unit: '% nel cerchio' },
  { id: 'slalom', name: 'Slalom', what: 'Spostando il peso a destra e sinistra passa tra le porte che scendono. Allena reattività e coordinazione.', unit: 'porte' },
];
const LEVELS = [1, 2, 3, 4, 5];
const DEF_LIMITS = { r: 95, l: 95, f: 60, b: 45 }; // mm dal centro, valori prudenti per un adulto in piedi

export function initTraining(api) {
  const root = $('allena');
  root.innerHTML = `
    <div class="tr-head">
      <div><h1>Allenamento dell’equilibrio</h1><p class="fine" id="trStatus"></p></div>
      <div class="tr-who"><span class="fine">Cliente</span> <b id="trWho">–</b></div>
    </div>
    <div class="tr-games" id="trGames">${GAMES.map((g, i) => `<button type="button" class="tr-card" data-g="${g.id}" aria-pressed="${i === 0}"><b>${g.name}</b><span>${g.what}</span></button>`).join('')}</div>
    <div class="tr-set">
      <label>Livello<select id="trLevel">${LEVELS.map((l) => `<option value="${l}"${l === 2 ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Durata<select id="trDur"><option value="30">30 s</option><option value="45" selected>45 s</option><option value="60">60 s</option><option value="90">90 s</option></select></label>
      <label>Ampiezza richiesta <output id="trAmpOut">70%</output><input id="trAmp" type="range" min="40" max="100" step="5" value="70"></label>
      <label id="trPresBox" hidden>Carico sul piede sinistro <output id="trPresOut">50%</output><input id="trPres" type="range" min="10" max="90" step="5" value="50"></label>
      <div class="tr-btns">
        <button type="button" id="trCal">Calibra i limiti</button>
        <button type="button" id="trStart" class="primary">Avvia</button>
        <button type="button" id="trFull">Schermo intero</button>
      </div>
    </div>
    <p class="fine" id="trCalInfo"></p>
    <div class="tr-arena" id="trArena"><canvas id="trCanvas" width="1600" height="900"></canvas><button type="button" id="trStop" class="tr-stop" hidden>Ferma</button></div>
    <section class="tr-hist"><h2>Storico del cliente</h2><div id="trHist" class="fine">Gli allenamenti salvati compariranno qui.</div></section>`;

  const cv = $('trCanvas'), c = cv.getContext('2d');
  let game = GAMES[0], run = null, limits = null, resultShown = false;
  const W = cv.width, H = cv.height;

  /* ---------- impostazioni ---------- */
  const who = () => api.clientName() || '';
  const limKey = () => `allena_limiti:${normName(who()) || '_'}`;
  function loadLimits() {
    try { const v = JSON.parse(localStorage.getItem(limKey()) || 'null'); if (v?.r) return v; } catch { /* nessuna calibrazione */ }
    return null;
  }
  function refreshInfo() {
    $('trWho').textContent = who() || 'nessuno: scegli il cliente in alto';
    limits = loadLimits();
    $('trCalInfo').textContent = limits
      ? `Limiti calibrati il ${new Date(limits.at).toLocaleDateString('it-IT')}: avanti ${it(limits.f)} mm, dietro ${it(limits.b)} mm, sinistra ${it(limits.l)} mm, destra ${it(limits.r)} mm. “Ampiezza richiesta” è la parte di questi limiti da raggiungere.`
      : 'Limiti non calibrati: uso valori prudenti. Per adattare gli esercizi alla persona premi “Calibra i limiti”.';
    const on = api.connected();
    $('trStatus').innerHTML = on ? (api.simulated() ? 'Pedana simulata: un cliente virtuale prova gli esercizi.' : 'Pedana collegata. Prima di iniziare azzera la pedana a vuoto nella pagina <a href="#esame">Esame</a>.')
      : 'Pedana non collegata: collegala nella pagina <a href="#esame">Esame</a>, oppure prova con la simulazione.';
    $('trStart').disabled = !on || !!run; $('trCal').disabled = !on || !!run;
    renderHistory();
  }
  for (const b of root.querySelectorAll('.tr-card')) b.onclick = () => {
    if (run) return;
    game = GAMES.find((g) => g.id === b.dataset.g);
    root.querySelectorAll('.tr-card').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    $('trPresBox').hidden = game.id !== 'prescritto';
    resultShown = false; idle();
  };
  $('trAmp').oninput = (e) => { $('trAmpOut').textContent = `${e.target.value}%`; };
  $('trPres').oninput = (e) => { $('trPresOut').textContent = `${e.target.value}%`; };
  $('trFull').onclick = () => { const a = $('trArena'); if (document.fullscreenElement) document.exitFullscreen(); else a.requestFullscreen?.().catch(() => {}); };
  $('trStart').onclick = () => start();
  $('trCal').onclick = () => calibrate();
  $('trStop').onclick = () => stop(true);

  /* ---------- coordinate: mm sulla pedana ↔ spazio di gioco (−1…1) ---------- */
  let center = { x: 0, y: 0 };
  const amp = () => Number($('trAmp').value) / 100;
  const L = () => limits ?? DEF_LIMITS;
  function toGame(p) {
    const lim = L(), a = amp(), dx = p.x - center.x, dy = p.y - center.y;
    return { u: dx / ((dx >= 0 ? lim.r : lim.l) * a), v: dy / ((dy >= 0 ? lim.f : lim.b) * a) };
  }
  function toMm(u, v) {
    const lim = L(), a = amp();
    return { x: center.x + u * (u >= 0 ? lim.r : lim.l) * a, y: center.y + v * (v >= 0 ? lim.f : lim.b) * a };
  }
  // area di gioco quadrata al centro dello schermo
  const R = Math.min(W, H) * 0.38, CX = W / 2, CY = H / 2 + 10;
  const sx = (u) => CX + u * R, sy = (v) => CY - v * R;

  /* ---------- disegno ---------- */
  const COL = { bg: '#0d1b2b', grid: 'rgba(255,255,255,0.07)', ink: '#eef3f7', dim: '#8fa3bf', blue: '#3987e5', orange: '#f09468', green: '#2fb36b', red: '#e0284a', gold: '#ffc44d' };
  function plain() { c.fillStyle = COL.bg; c.fillRect(0, 0, W, H); }
  function bg() {
    c.fillStyle = COL.bg; c.fillRect(0, 0, W, H);
    c.strokeStyle = COL.grid; c.lineWidth = 2;
    for (const k of [0.25, 0.5, 0.75, 1]) { c.beginPath(); c.arc(CX, CY, R * k, 0, Math.PI * 2); c.stroke(); }
    c.beginPath(); c.moveTo(CX - R, CY); c.lineTo(CX + R, CY); c.moveTo(CX, CY - R); c.lineTo(CX, CY + R); c.stroke();
    c.fillStyle = COL.dim; c.font = '600 22px Bahnschrift, Segoe UI, sans-serif'; c.textAlign = 'center';
    c.fillText('AVANTI', CX, CY - R - 16); c.fillText('DIETRO', CX, CY + R + 34);
    c.textAlign = 'right'; c.fillText('SINISTRA', CX - R - 16, CY + 8); c.textAlign = 'left'; c.fillText('DESTRA', CX + R + 16, CY + 8);
  }
  function cursor(g, col = COL.ink) {
    if (!g) return;
    const x = sx(clamp(g.u, -1.25, 1.25)), y = sy(clamp(g.v, -1.25, 1.25));
    c.save(); c.shadowColor = col; c.shadowBlur = 24; c.fillStyle = col; c.beginPath(); c.arc(x, y, 16, 0, Math.PI * 2); c.fill(); c.restore();
  }
  function ring(u, v, r, col, fill = 0, lw = 6) {
    const x = sx(u), y = sy(v);
    c.lineWidth = lw; c.strokeStyle = col; c.beginPath(); c.arc(x, y, r * R, 0, Math.PI * 2); c.stroke();
    if (fill > 0) { c.fillStyle = col + '44'; c.beginPath(); c.moveTo(x, y); c.arc(x, y, r * R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * fill); c.closePath(); c.fill(); }
  }
  function hud(left, right, sub = '') {
    c.textAlign = 'left'; c.fillStyle = COL.ink; c.font = '700 44px Bahnschrift, Segoe UI, sans-serif'; c.fillText(left, 40, 66);
    c.textAlign = 'right'; c.fillText(right, W - 40, 66);
    if (sub) { c.textAlign = 'center'; c.font = '600 26px Bahnschrift, Segoe UI, sans-serif'; c.fillStyle = COL.dim; c.fillText(sub, W / 2, H - 28); }
  }
  function big(text, small = '') {
    c.fillStyle = 'rgba(13,27,43,0.78)'; c.fillRect(0, 0, W, H);
    c.textAlign = 'center'; c.fillStyle = COL.ink; c.font = '800 120px Bahnschrift, Segoe UI, sans-serif'; c.fillText(text, W / 2, H / 2 + 20);
    if (small) { c.font = '600 34px Bahnschrift, Segoe UI, sans-serif'; c.fillStyle = COL.dim; c.fillText(small, W / 2, H / 2 + 90); }
  }
  function idle() {
    plain();
    c.textAlign = 'center'; c.fillStyle = COL.ink; c.font = '800 64px Bahnschrift, Segoe UI, sans-serif'; c.fillText(game.name, W / 2, H / 2 - 30);
    c.font = '500 30px Bahnschrift, Segoe UI, sans-serif'; c.fillStyle = COL.dim;
    wrapText(game.what, W / 2, H / 2 + 30, W * 0.7, 40);
    const p = api.cop(); if (p && api.connected()) { center = center ?? { x: 0, y: 0 }; cursor(toGame(p), COL.blue); }
  }
  function wrapText(s, x, y, maxW, lh) {
    const words = s.split(' '); let line = '', yy = y;
    for (const w of words) { const t = line ? `${line} ${w}` : w; if (c.measureText(t).width > maxW && line) { c.fillText(line, x, yy); line = w; yy += lh; } else line = t; }
    if (line) c.fillText(line, x, yy);
  }

  /* ---------- calibrazione dei limiti di stabilità ---------- */
  async function calibrate() {
    if (!api.connected() || run) return;
    const steps = [['f', 'AVANTI', 0, 1], ['b', 'INDIETRO', 0, -1], ['r', 'A DESTRA', 1, 0], ['l', 'A SINISTRA', -1, 0]];
    run = { cal: true, stopFlag: false }; refreshInfo(); $('trStop').hidden = false;
    const c0 = await holdCenter(); if (!c0) return stop(false);
    const out = { at: Date.now() };
    for (const [k, label, du, dv] of steps) {
      api.say(`Sposta il peso ${label.toLowerCase()} più che puoi, senza staccare i piedi`);
      const vals = [], t0 = performance.now();
      if (api.simulated()) api.follow({ x: c0.x + du * DEF_LIMITS[k] * 1.1, y: c0.y + dv * DEF_LIMITS[k] * 1.1 });
      while (performance.now() - t0 < 4000) {
        if (run?.stopFlag) return;
        const p = api.cop();
        if (p) vals.push(k === 'f' ? p.y - c0.y : k === 'b' ? c0.y - p.y : k === 'r' ? p.x - c0.x : c0.x - p.x);
        bg(); if (p) cursor({ u: (p.x - c0.x) / 120, v: (p.y - c0.y) / 120 }, COL.orange);
        c.textAlign = 'center'; c.fillStyle = COL.ink; c.font = '800 70px Bahnschrift, Segoe UI, sans-serif'; c.fillText(label, W / 2, 120);
        c.font = '600 30px Bahnschrift, Segoe UI, sans-serif'; c.fillStyle = COL.dim; c.fillText('Il più possibile, senza staccare talloni o punte', W / 2, 170);
        await frame();
      }
      vals.sort((a, b) => a - b);
      out[k] = Math.max(25, Math.round(vals[Math.floor(vals.length * 0.9)] ?? DEF_LIMITS[k]));
      api.beep(880, 120);
      if (api.simulated()) api.follow(c0);
      await sleepFrames(700);
    }
    try { localStorage.setItem(limKey(), JSON.stringify(out)); } catch { /* non salvato */ }
    api.say('Calibrazione fatta');
    run = null; $('trStop').hidden = true; refreshInfo(); idle();
  }

  /* ---------- avvio e fine ---------- */
  const frame = () => new Promise((r) => requestAnimationFrame(r));
  const sleepFrames = async (ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (run?.stopFlag) return; await frame(); } };
  async function holdCenter() {
    // 2 secondi fermi: il centro di gioco è la posizione naturale del cliente
    if (api.simulated()) api.follow(null);
    api.say('Stai in piedi fermo, con il peso al centro');
    const xs = [], ys = [], t0 = performance.now();
    while (performance.now() - t0 < 2500) {
      if (run?.stopFlag) return null;
      const p = api.cop(); if (p) { xs.push(p.x); ys.push(p.y); }
      bg(); big('Fermo al centro', 'Sguardo avanti, peso distribuito');
      await frame();
    }
    if (xs.length < 20) { big('Nessuno sulla pedana', 'Sali sulla pedana e riprova'); await sleepFrames(1500); return null; }
    const mid = (a) => a.sort((p, q) => p - q)[Math.floor(a.length / 2)];
    center = { x: mid(xs), y: mid(ys) };
    return center;
  }
  async function start() {
    if (!api.connected() || run) return;
    limits = loadLimits();
    const level = Number($('trLevel').value), dur = Number($('trDur').value);
    run = { game: game.id, level, dur, stopFlag: false, t0: 0, score: 0, details: {} }; resultShown = false;
    refreshInfo(); $('trStop').hidden = false;
    if (!(await holdCenter())) return stop(false);
    for (let i = 3; i > 0; i--) { if (run?.stopFlag) return; api.beep(660, 90); const t0 = performance.now(); while (performance.now() - t0 < 1000) { bg(); big(String(i), game.name); await frame(); if (run?.stopFlag) return; } }
    api.beep(990, 200);
    const G = PLAY[game.id](level);
    run.t0 = performance.now();
    let lastT = run.t0;
    while (true) {
      await frame();
      if (!run || run.stopFlag) return;
      const now = performance.now(), t = (now - run.t0) / 1000, dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
      const p = api.cop(), g = p ? toGame(p) : null;
      const over = G.step(t, dt, g, p, dur);
      if (over || t >= dur) break;
    }
    const res = G.result();
    if (api.simulated()) api.follow(null);
    await finish(res);
  }
  function stop(userStop) {
    if (run) run.stopFlag = true;
    run = null; if (api.simulated()) api.follow(null);
    $('trStop').hidden = true; refreshInfo();
    if (userStop) { resultShown = true; bg(); big('Esercizio fermato', 'Non è stato salvato'); } else idle();
  }
  async function finish(res) {
    const sess = { id: Date.now(), createdAt: Date.now(), client: who(), game: game.id, gameName: game.name, level: run.level, durationS: run.dur, amplitude: Number($('trAmp').value), score: res.score, unit: game.unit, details: res.details ?? {}, simulated: api.simulated() };
    if (game.id === 'prescritto') sess.details.target = Number($('trPres').value);
    run = null; $('trStop').hidden = true;
    const prev = (await allSessions().catch(() => [])).filter((s) => s.game === sess.game && s.level === sess.level && normName(s.client) === normName(sess.client));
    const best = prev.length ? Math.max(...prev.map((s) => s.score)) : null;
    await saveSession(sess).catch(() => {});
    resultShown = true; api.beep(1046, 250); api.say(`Fatto. ${it(res.score)} ${game.unit}`);
    bg(); big(`${it(res.score)} ${game.unit === 'punti' ? 'punti' : game.unit === 'porte' ? 'porte' : '%'}`, best == null ? `${game.name}, livello ${sess.level}: primo risultato salvato` : sess.score > best ? `Nuovo record! Prima: ${it(best)}` : `Record: ${it(best)}`);
    if (res.lines?.length) { c.textAlign = 'center'; c.font = '500 28px Bahnschrift, Segoe UI, sans-serif'; c.fillStyle = COL.ink; res.lines.forEach((l, i) => c.fillText(l, W / 2, H / 2 + 150 + i * 38)); }
    refreshInfo();
  }

  /* ---------- logica dei singoli esercizi ---------- */
  const follow = (u, v) => { if (api.simulated()) api.follow(toMm(u, v)); };
  const PLAY = {
    // 8 direzioni a turno, sempre con ritorno al centro: tempo per raggiungere e stabilità sul bersaglio.
    bersagli(level) {
      const dist = [0.45, 0.55, 0.65, 0.8, 0.95][level - 1], rad = [0.22, 0.19, 0.16, 0.14, 0.12][level - 1], dwell = 0.8;
      const order = []; for (let k = 0; k < 2; k++) order.push(...[0, 1, 2, 3, 4, 5, 6, 7].sort(() => Math.random() - 0.5));
      const NAMES = ['destra', 'avanti destra', 'avanti', 'avanti sinistra', 'sinistra', 'dietro sinistra', 'dietro', 'dietro destra'];
      let i = 0, toCenter = false, hold = 0, tStart = 0, score = 0, hits = 0, miss = 0; const times = {};
      const target = () => (toCenter ? { u: 0, v: 0, r: 0.14 } : { u: dist * Math.cos(order[i] * Math.PI / 4), v: dist * Math.sin(order[i] * Math.PI / 4), r: rad });
      return {
        step(t, dt, g) {
          if (i >= order.length) return true;
          const T = target(); if (!tStart) tStart = t;
          follow(T.u, T.v);
          const inside = g && Math.hypot(g.u - T.u, g.v - T.v) < T.r;
          hold = inside ? hold + dt : Math.max(0, hold - dt * 2);
          if (hold >= (toCenter ? 0.4 : dwell)) {
            if (!toCenter) { const rt = t - tStart - dwell; (times[order[i]] ??= []).push(rt); score += Math.round(Math.max(20, 100 - rt * 12)); hits++; api.beep(880, 110); i++; }
            else api.beep(520, 60);
            toCenter = !toCenter; hold = 0; tStart = t;
          } else if (!toCenter && t - tStart > 8) { miss++; i++; toCenter = true; hold = 0; tStart = t; api.beep(220, 160); }
          bg();
          if (!toCenter) ring(0, 0, 0.14, COL.dim, 0, 3);
          ring(T.u, T.v, T.r, toCenter ? COL.dim : COL.orange, clamp(hold / (toCenter ? 0.4 : dwell)), toCenter ? 4 : 8);
          cursor(g, inside ? COL.green : COL.ink);
          hud(`${score} punti`, `${Math.min(i + 1, order.length)}/${order.length}`, toCenter ? 'Torna al centro' : `Verso ${NAMES[order[i]]}: tieni il punto nel bersaglio`);
          return false;
        },
        result() {
          const avg = {}; for (const [k, v] of Object.entries(times)) avg[NAMES[k]] = v.reduce((a, b) => a + b, 0) / v.length;
          const ent = Object.entries(avg).sort((a, b) => b[1] - a[1]);
          return { score, details: { hits, miss, reachTime: avg }, lines: [`Bersagli presi ${hits} su ${order.length}`, ent.length ? `Direzione più lenta: ${ent[0][0]} (${it(ent[0][1], 1)} s)` : ''] };
        },
      };
    },
    // Cerchio che percorre un otto: si conta il tempo con il punto dentro.
    inseguimento(level) {
      const A = [0.4, 0.5, 0.6, 0.7, 0.8][level - 1], T = [16, 13, 11, 9, 7.5][level - 1], rad = [0.26, 0.22, 0.19, 0.16, 0.13][level - 1];
      let inT = 0, tot = 0;
      return {
        step(t, dt, g, p, dur) {
          const w = (2 * Math.PI) / T, u = A * Math.sin(w * t), v = A * 0.75 * Math.sin(2 * w * t);
          follow(A * Math.sin(w * (t + 0.35)), A * 0.75 * Math.sin(2 * w * (t + 0.35)));
          const inside = g && Math.hypot(g.u - u, g.v - v) < rad;
          tot += dt; if (inside) inT += dt;
          bg();
          c.strokeStyle = 'rgba(57,135,229,0.25)'; c.lineWidth = 3; c.beginPath();
          for (let k = 0; k <= 120; k++) { const s = (k / 120) * T; const x = sx(A * Math.sin(w * s)), y = sy(A * 0.75 * Math.sin(2 * w * s)); if (k) c.lineTo(x, y); else c.moveTo(x, y); }
          c.stroke();
          ring(u, v, rad, inside ? COL.green : COL.blue, inside ? 1 : 0, 7);
          cursor(g, inside ? COL.green : COL.ink);
          hud(`${it((inT / Math.max(tot, 0.01)) * 100)}% dentro`, `${Math.max(0, Math.ceil(dur - t))} s`, 'Segui il cerchio');
          return false;
        },
        result() { const pct = (inT / Math.max(tot, 0.01)) * 100; return { score: Math.round(pct), details: { inside: pct }, lines: [`Tempo dentro il cerchio: ${it(inT, 1)} s su ${it(tot, 1)} s`] }; },
      };
    },
    // La fascia bersaglio si sposta tra i due piedi: il carico sinistro deve seguirla.
    trasferimento(level) {
      const swing = [10, 15, 20, 25, 30][level - 1], band = [9, 8, 7, 6, 5][level - 1], period = [10, 9, 8, 7, 6][level - 1];
      let inT = 0, tot = 0;
      return {
        step(t, dt, g, p, dur) {
          const target = 50 + swing * Math.sin((2 * Math.PI * t) / period);
          const lead = 50 + swing * Math.sin((2 * Math.PI * (t + 0.4)) / period);
          followLoad(lead);
          const left = p ? footLoads(p, api.placement()).left : null;
          const inside = left != null && Math.abs(left - target) <= band;
          tot += dt; if (inside) inT += dt;
          loadGauge(left, target, band, inside);
          hud(`${it((inT / Math.max(tot, 0.01)) * 100)}% nella fascia`, `${Math.max(0, Math.ceil(dur - t))} s`, 'Porta il carico dove indica la fascia');
          return false;
        },
        result() { const pct = (inT / Math.max(tot, 0.01)) * 100; return { score: Math.round(pct), details: { inside: pct }, lines: [`Oscillazione richiesta: ±${swing}% del carico`] }; },
      };
    },
    // Carico fisso sul piede sinistro, con tolleranza: biofeedback per la concessione del carico.
    prescritto(level) {
      const band = [8, 7, 6, 5, 4][level - 1], target = Number($('trPres').value);
      let inT = 0, tot = 0, sum = 0, n = 0;
      return {
        step(t, dt, g, p, dur) {
          followLoad(target);
          const left = p ? footLoads(p, api.placement()).left : null;
          const inside = left != null && Math.abs(left - target) <= band;
          tot += dt; if (inside) inT += dt; if (left != null) { sum += left; n++; }
          loadGauge(left, target, band, inside);
          hud(`${it((inT / Math.max(tot, 0.01)) * 100)}% nella fascia`, `${Math.max(0, Math.ceil(dur - t))} s`, `Sinistro ${target}% · destro ${100 - target}%, tolleranza ±${band}%`);
          return false;
        },
        result() { const pct = (inT / Math.max(tot, 0.01)) * 100, mean = sum / Math.max(n, 1); return { score: Math.round(pct), details: { inside: pct, meanLeft: mean }, lines: [`Carico medio sul sinistro: ${it(mean)}% (richiesto ${target}%)`] }; },
      };
    },
    // Restare fermi: cerchio piccolo e conteggio delle uscite.
    fermo(level) {
      const rad = [0.35, 0.28, 0.22, 0.17, 0.13][level - 1];
      let inT = 0, tot = 0, exits = 0, wasIn = true, path = 0, prev = null;
      return {
        step(t, dt, g, p, dur) {
          follow(0, 0);
          const d = g ? Math.hypot(g.u, g.v) : 9, inside = d < rad;
          tot += dt; if (inside) inT += dt;
          if (wasIn && !inside) { exits++; api.beep(300, 80); } wasIn = inside;
          if (p && prev) path += Math.hypot(p.x - prev.x, p.y - prev.y); prev = p;
          bg();
          ring(0, 0, rad, inside ? COL.green : COL.red, 0, 8);
          cursor(g, inside ? COL.green : COL.red);
          hud(`Uscite: ${exits}`, `${Math.max(0, Math.ceil(dur - t))} s`, 'Resta dentro il cerchio, il più fermo possibile');
          return false;
        },
        result() { const pct = (inT / Math.max(tot, 0.01)) * 100; return { score: Math.round(pct), details: { inside: pct, exits, pathMm: path }, lines: [`Uscite dal cerchio: ${exits}`, `Percorso del centro di pressione: ${it(path)} mm`] }; },
      };
    },
    // Porte che scendono: il peso a destra o a sinistra muove lo sciatore.
    slalom(level) {
      const gap = [0.5, 0.42, 0.36, 0.3, 0.25][level - 1], speed = [0.28, 0.34, 0.4, 0.48, 0.56][level - 1], every = [2.6, 2.3, 2.0, 1.8, 1.6][level - 1];
      const gates = []; let next = 1.2, passed = 0, missed = 0, ux = 0;
      return {
        step(t, dt, g, p, dur) {
          if (t >= next && t < dur - 1.5) { gates.push({ y: 1.25, x: (Math.random() * 2 - 1) * (0.85 - gap / 2), done: false }); next = t + every; }
          for (const G of gates) G.y -= speed * dt;
          ux = g ? clamp(g.u, -1.1, 1.1) : ux;
          const nextGate = gates.find((G) => !G.done && G.y > -0.75);
          follow(nextGate ? nextGate.x : 0, 0);
          for (const G of gates) if (!G.done && G.y <= -0.75) { G.done = true; if (Math.abs(ux - G.x) <= gap / 2) { passed++; G.ok = true; api.beep(880, 80); } else { missed++; G.ok = false; api.beep(220, 140); } }
          plain();
          c.strokeStyle = COL.grid; c.lineWidth = 2; for (const k of [-1, 1]) { c.beginPath(); c.moveTo(sx(k * 1.1), 90); c.lineTo(sx(k * 1.1), H - 70); c.stroke(); }
          for (const G of gates) {
            if (G.y < -1.3) continue;
            const y = sy(G.y), l = sx(G.x - gap / 2), r = sx(G.x + gap / 2), col = G.done ? (G.ok ? COL.green : COL.red) : COL.orange;
            c.fillStyle = col; c.fillRect(l - 10, y - 34, 20, 68); c.fillRect(r - 10, y - 34, 20, 68);
            c.strokeStyle = col + '66'; c.lineWidth = 3; c.setLineDash([10, 10]); c.beginPath(); c.moveTo(l, y); c.lineTo(r, y); c.stroke(); c.setLineDash([]);
          }
          const px = sx(ux), py = sy(-0.75);
          c.save(); c.shadowColor = COL.blue; c.shadowBlur = 24; c.fillStyle = COL.ink;
          c.beginPath(); c.moveTo(px, py - 30); c.lineTo(px - 20, py + 22); c.lineTo(px + 20, py + 22); c.closePath(); c.fill(); c.restore();
          hud(`Porte: ${passed}`, `${Math.max(0, Math.ceil(dur - t))} s`, 'Sposta il peso a destra e a sinistra per passare tra le porte');
          return false;
        },
        result() { const tot = passed + missed; return { score: passed, details: { passed, missed }, lines: [`Porte passate ${passed} su ${tot}`] }; },
      };
    },
  };
  function followLoad(leftPct) {
    if (!api.simulated()) return;
    const pl = api.placement();
    api.follow({ x: pl.xR - (leftPct / 100) * (pl.xR - pl.xL), y: center.y });
  }
  function loadGauge(left, target, band, inside) {
    plain();
    const x0 = W * 0.12, x1 = W * 0.88, y = H * 0.5, h = 90;
    const X = (pct) => x1 - (pct / 100) * (x1 - x0); // carico sinistro alto = spostato a sinistra
    c.fillStyle = 'rgba(255,255,255,0.06)'; c.fillRect(x0, y - h / 2, x1 - x0, h);
    c.fillStyle = (inside ? COL.green : COL.orange) + '55'; c.fillRect(X(target + band), y - h / 2 - 20, X(target - band) - X(target + band), h + 40);
    c.strokeStyle = inside ? COL.green : COL.orange; c.lineWidth = 4; c.strokeRect(X(target + band), y - h / 2 - 20, X(target - band) - X(target + band), h + 40);
    c.fillStyle = COL.dim; c.fillRect(X(50) - 1, y - h / 2 - 40, 2, h + 80);
    if (left != null) { const x = X(left); c.save(); c.shadowColor = COL.ink; c.shadowBlur = 20; c.fillStyle = inside ? COL.green : COL.ink; c.fillRect(x - 8, y - h / 2 - 30, 16, h + 60); c.restore(); }
    c.textAlign = 'left'; c.font = '700 40px Bahnschrift, Segoe UI, sans-serif'; c.fillStyle = COL.blue; c.fillText(`Sinistro ${left == null ? '–' : it(left)}%`, x0, y + h + 90);
    c.textAlign = 'right'; c.fillStyle = COL.orange; c.fillText(`Destro ${left == null ? '–' : it(100 - left)}%`, x1, y + h + 90);
  }

  /* ---------- storico ---------- */
  async function renderHistory() {
    const name = who(), box = $('trHist');
    const list = (await allSessions().catch(() => [])).filter((s) => !name || normName(s.client) === normName(name)).slice(0, 40);
    if (!list.length) { box.textContent = name ? 'Nessun allenamento salvato per questo cliente.' : 'Scegli il cliente in alto per vedere i suoi allenamenti.'; return; }
    const best = {};
    for (const s of list) { const k = `${s.game}|${s.level}`; best[k] = Math.max(best[k] ?? -Infinity, s.score); }
    box.innerHTML = `<table><thead><tr><th>Data</th><th>Esercizio</th><th>Livello</th><th>Risultato</th><th></th></tr></thead><tbody>${list.map((s) => `<tr><td>${new Date(s.createdAt).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</td><td>${esc(s.gameName)}${s.details?.target ? ` (${s.details.target}% sin.)` : ''}${s.simulated ? ' <small>(simulato)</small>' : ''}</td><td>${s.level}</td><td>${it(s.score)} ${esc(s.unit)}${s.score === best[`${s.game}|${s.level}`] ? ' <b class="tr-best">record</b>' : ''}</td><td><button type="button" class="quiet" data-del="${s.id}">Elimina</button></td></tr>`).join('')}</tbody></table>`;
    box.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => { if (!confirm('Eliminare questo allenamento?')) return; await deleteSession(Number(b.dataset.del)); renderHistory(); }; });
  }

  // anteprima dal vivo quando non si gioca
  (function preview() { requestAnimationFrame(preview); if (!root.hidden && !run && !resultShown && !document.hidden) idle(); })();
  return { show() { refreshInfo(); if (!run) idle(); } };
}
