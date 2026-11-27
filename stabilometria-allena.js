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
  { id: 'bersagli', name: 'Bersagli', what: 'Sposta il peso verso il bersaglio e restaci un attimo, poi torna al centro. Allena i limiti di stabilità in 8 direzioni.', unit: 'punti', short: 'punti' },
  { id: 'inseguimento', name: 'Inseguimento', what: 'Tieni il punto dentro il cerchio che si muove. Allena il controllo fine e continuo del peso.', unit: '% nel cerchio', short: '%' },
  { id: 'trasferimento', name: 'Trasferimento del carico', what: 'Segui la fascia che si sposta tra piede sinistro e destro. Allena il passaggio del peso da una gamba all’altra.', unit: '% nella fascia', short: '%' },
  { id: 'prescritto', name: 'Carico prescritto', what: 'Mantieni la percentuale di carico indicata sul piede sinistro. Utile dopo un intervento o un infortunio.', unit: '% nella fascia', short: '%' },
  { id: 'fermo', name: 'Stabilità al centro', what: 'Resta dentro il cerchio centrale il più fermo possibile. Si può fare anche su un piede, su cuscino o a occhi chiusi.', unit: '% nel cerchio', short: '%' },
  { id: 'palloncini', name: 'Palloncini', what: 'Raggiungi il palloncino e tienilo finché scoppia, prima che voli via. Combo e palloncini d’oro. Allena i limiti di stabilità in 8 direzioni.', unit: 'punti', short: 'punti' },
  { id: 'lucciola', name: 'Lucciola', what: 'Insegui la lucciola che vola: standole vicino raccogli le scintille, più a lungo resti in scia più punti fai. Allena il controllo fine del peso.', unit: 'punti', short: 'punti' },
  { id: 'canoa', name: 'Canoa', what: 'Guida la canoa nel fiume che curva spostando il carico tra piede sinistro e destro, e raccogli le boe.', unit: 'punti', short: 'punti' },
  { id: 'livella', name: 'Livella', what: 'Tieni la bolla nella zona del carico prescritto sul piede sinistro: il serbatoio si riempie e guadagni stelle. Utile dopo un intervento.', unit: '% nella fascia', short: '%' },
  { id: 'torre', name: 'Torre', what: 'Resta fermo nel cerchio e la torre cresce di un piano; se esci cade il piano in cima. Anche su un piede, su cuscino o a occhi chiusi.', unit: 'piani', short: 'piani' },
  { id: 'slalom', name: 'Slalom', what: 'Spostando il peso a destra e sinistra passa tra le porte che scendono. Allena reattività e coordinazione.', unit: 'porte', short: 'porte' },
  { id: 'reazione', name: 'Reazione', what: 'Al segnale sposta il peso il più in fretta possibile verso la freccia. Dal livello 3 col segnale rosso FERMO non bisogna muoversi. Misura il tempo di reazione.', unit: 'ms', short: 'ms', lower: true },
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
    <div class="tr-games" id="trGames">${GAMES.map((g, i) => `<button type="button" class="tr-card" data-g="${g.id}" aria-pressed="${i === 0}"><img class="tr-thumb" alt="" data-thumb="${g.id}"><b>${g.name}</b><span>${g.what}</span></button>`).join('')}</div>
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
    $('trPresBox').hidden = !['prescritto', 'livella'].includes(game.id);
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
    resetFx();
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
    if (['prescritto', 'livella'].includes(game.id)) sess.details.target = Number($('trPres').value);
    run = null; $('trStop').hidden = true;
    const prev = (await allSessions().catch(() => [])).filter((s) => s.game === sess.game && s.level === sess.level && normName(s.client) === normName(sess.client));
    const pick = game.lower ? Math.min : Math.max, valid = prev.filter((s) => !game.lower || s.score > 0);
    const best = valid.length ? pick(...valid.map((s) => s.score)) : null;
    const better = best != null && sess.score > 0 && (game.lower ? sess.score < best : sess.score > best);
    await saveSession(sess).catch(() => {});
    resultShown = true; api.beep(1046, 250); api.say(`Fatto. ${it(res.score)} ${game.unit}`);
    plain(); big(`${game.lower && !res.score ? '–' : it(res.score)} ${game.short}`, best == null ? `${game.name}, livello ${sess.level}: primo risultato salvato` : better ? `Nuovo record! Prima: ${it(best)} ${game.short}` : `Record: ${it(best)} ${game.short}`);
    if (better) { burst(W / 2, H / 2 - 60, COL.gold, 60, 600); const t0 = performance.now(); let last = t0; while (performance.now() - t0 < 900) { await frame(); const n = performance.now(); plain(); big(`${it(res.score)} ${game.short}`, `Nuovo record! Prima: ${it(best)} ${game.short}`); drawFx((n - last) / 1000); last = n; } }
    if (res.lines?.length) { c.textAlign = 'center'; c.font = '500 28px Bahnschrift, Segoe UI, sans-serif'; c.fillStyle = COL.ink; res.lines.forEach((l, i) => c.fillText(l, W / 2, H / 2 + 150 + i * 38)); }
    refreshInfo();
  }

  /* ---------- effetti: scintille, scritte che salgono, combo ---------- */
  const FX = { parts: [], pops: [] };
  function resetFx() { FX.parts.length = 0; FX.pops.length = 0; }
  function burst(x, y, col, n = 22, speed = 380) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8); FX.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.7 + Math.random() * 0.4, age: 0, col, r: 4 + Math.random() * 5 }); }
  }
  function popup(x, y, text, col = COL.gold, size = 44) { FX.pops.push({ x, y, text, col, size, age: 0 }); }
  function drawFx(dt) {
    for (const p of FX.parts) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 600 * dt; p.vx *= 0.98; }
    FX.parts = FX.parts.filter((p) => p.age < p.life);
    for (const p of FX.parts) { c.globalAlpha = 1 - p.age / p.life; c.fillStyle = p.col; c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2); c.fill(); }
    c.globalAlpha = 1;
    for (const q of FX.pops) q.age += dt;
    FX.pops = FX.pops.filter((q) => q.age < 1.1);
    for (const q of FX.pops) {
      const k = q.age / 1.1; c.globalAlpha = 1 - k * k; c.textAlign = 'center';
      c.font = `800 ${Math.round(q.size * (1 + 0.25 * Math.sin(Math.min(1, q.age * 6) * Math.PI)))}px Bahnschrift, Segoe UI, sans-serif`;
      c.fillStyle = q.col; c.fillText(q.text, q.x, q.y - k * 90);
    }
    c.globalAlpha = 1;
  }
  function comboBar(x, y, mult, fill) {
    c.textAlign = 'left'; c.font = '700 30px Bahnschrift, Segoe UI, sans-serif'; c.fillStyle = mult > 1 ? COL.gold : COL.dim;
    c.fillText(`Combo ×${mult}`, x, y);
    c.fillStyle = 'rgba(255,255,255,0.1)'; c.fillRect(x, y + 12, 220, 10);
    c.fillStyle = COL.gold; c.fillRect(x, y + 12, 220 * clamp(fill), 10);
  }
  const tone = (n) => api.beep(440 * 2 ** (n / 12), 90); // note che salgono con la combo

  /* ---------- logica dei singoli esercizi ---------- */
  const follow = (u, v) => { if (api.simulated()) api.follow(toMm(u, v)); };
  const DIR8 = ['destra', 'avanti destra', 'avanti', 'avanti sinistra', 'sinistra', 'dietro sinistra', 'dietro', 'dietro destra'];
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
    // Palloncini nelle 8 direzioni: raggiungerli e tenerli finché scoppiano; se si aspetta troppo volano via.
    palloncini(level) {
      const dist = [0.45, 0.55, 0.65, 0.8, 0.95][level - 1], rad = [0.22, 0.19, 0.16, 0.14, 0.12][level - 1], dwell = 0.7, life = [7, 6, 5, 4.2, 3.6][level - 1];
      const order = []; for (let k = 0; k < 3; k++) order.push(...[0, 1, 2, 3, 4, 5, 6, 7].sort(() => Math.random() - 0.5));
      const HUES = [COL.blue, COL.orange, COL.green, '#b07cff', '#ff6b9a'];
      let i = 0, toCenter = false, hold = 0, tStart = 0, score = 0, hits = 0, miss = 0, combo = 0; const times = {};
      let balloon = null;
      const newBalloon = (t) => ({ dir: order[i], u: dist * Math.cos(order[i] * Math.PI / 4), v: dist * Math.sin(order[i] * Math.PI / 4), col: Math.random() < 0.15 ? COL.gold : HUES[i % HUES.length], gold: false, born: t, wob: Math.random() * 6 });
      return {
        step(t, dt, g, p, dur) {
          if (!balloon && !toCenter) { balloon = newBalloon(t); balloon.gold = balloon.col === COL.gold; tStart = t; }
          const T = toCenter ? { u: 0, v: 0, r: 0.13 } : { u: balloon.u, v: balloon.v, r: rad };
          follow(T.u, T.v);
          const inside = g && Math.hypot(g.u - T.u, g.v - T.v) < T.r;
          hold = inside ? hold + dt : Math.max(0, hold - dt * 2);
          bg();
          if (toCenter) {
            ring(0, 0, 0.13, COL.dim, clamp(hold / 0.35), 4);
            if (hold >= 0.35) { toCenter = false; hold = 0; tone(0); }
          } else {
            const age = t - balloon.born, left = 1 - age / life;
            const x = sx(balloon.u), y = sy(balloon.v) + Math.sin(t * 2 + balloon.wob) * 6, r = rad * R * (1 + 0.15 * clamp(hold / dwell));
            // filo, palloncino, riflesso e tempo che resta
            c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y + r); c.quadraticCurveTo(x + 12, y + r + 30, x, y + r + 60); c.stroke();
            c.save(); c.shadowColor = balloon.col; c.shadowBlur = 30; c.fillStyle = balloon.col; c.beginPath(); c.ellipse(x, y, r * 0.9, r, 0, 0, Math.PI * 2); c.fill(); c.restore();
            c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.ellipse(x - r * 0.3, y - r * 0.35, r * 0.18, r * 0.28, -0.5, 0, Math.PI * 2); c.fill();
            c.lineWidth = 7; c.strokeStyle = 'rgba(255,255,255,0.85)'; c.beginPath(); c.arc(x, y, r + 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(left)); c.stroke();
            if (balloon.gold) { c.fillStyle = '#0d1b2b'; c.font = '800 30px Bahnschrift, Segoe UI, sans-serif'; c.textAlign = 'center'; c.fillText('×2', x, y + 10); }
            if (hold >= dwell) {
              const rt = age - dwell, mult = 1 + Math.min(4, Math.floor(combo / 3)), pts = Math.round(Math.max(20, 100 - rt * 12)) * mult * (balloon.gold ? 2 : 1);
              (times[balloon.dir] ??= []).push(rt); score += pts; hits++; combo++;
              burst(x, y, balloon.col, 30); popup(x, y - r, `+${pts}`, balloon.gold ? COL.gold : COL.ink); tone(Math.min(12, combo));
              i++; balloon = null; toCenter = true; hold = 0;
            } else if (age > life) {
              popup(x, y - r, 'Volato via', COL.dim, 34); miss++; combo = 0; api.beep(220, 140);
              i++; balloon = null; toCenter = true; hold = 0;
            }
          }
          cursor(g, inside ? COL.green : COL.ink);
          drawFx(dt);
          hud(`${score} punti`, `${Math.max(0, Math.ceil(dur - t))} s`, toCenter ? 'Torna al centro' : `Verso ${DIR8[balloon?.dir ?? 0]}: tieni il punto sul palloncino finché scoppia`);
          comboBar(40, 120, 1 + Math.min(4, Math.floor(combo / 3)), (combo % 3) / 3);
          return i >= order.length;
        },
        result() {
          const avg = {}; for (const [k, v] of Object.entries(times)) avg[DIR8[k]] = v.reduce((a, b) => a + b, 0) / v.length;
          const ent = Object.entries(avg).sort((a, b) => b[1] - a[1]);
          return { score, details: { hits, miss, reachTime: avg }, lines: [`Palloncini scoppiati ${hits}, volati via ${miss}`, ent.length ? `Direzione più lenta: ${ent[0][0]} (${it(ent[0][1], 1)} s)` : ''] };
        },
      };
    },
    // Lucciola che vola su un otto: standole vicino si raccolgono le scintille.
    lucciola(level) {
      const A = [0.4, 0.5, 0.6, 0.7, 0.8][level - 1], T = [16, 13, 11, 9, 7.5][level - 1], rad = [0.26, 0.22, 0.19, 0.16, 0.13][level - 1];
      let inT = 0, tot = 0, score = 0, streak = 0, acc = 0, best = 0; const trail = [];
      const pos = (t) => { const w = (2 * Math.PI) / T; return { u: A * Math.sin(w * t) + 0.05 * Math.sin(5.3 * t), v: A * 0.75 * Math.sin(2 * w * t) + 0.04 * Math.cos(4.1 * t) }; };
      return {
        step(t, dt, g, p, dur) {
          const f = pos(t), lead = pos(t + 0.35);
          follow(lead.u, lead.v);
          const inside = g && Math.hypot(g.u - f.u, g.v - f.v) < rad;
          tot += dt;
          if (inside) { inT += dt; streak += dt; best = Math.max(best, streak); } else streak = 0;
          const mult = streak > 6 ? 3 : streak > 3 ? 2 : 1;
          if (inside) { acc += dt * 10 * mult; while (acc >= 1) { acc -= 1; score += 1; } }
          plain();
          // cielo notturno con stelle fisse
          for (let k = 0; k < 60; k++) { c.fillStyle = `rgba(255,255,255,${0.15 + 0.25 * ((k * 37) % 10) / 10})`; c.fillRect((k * 277) % W, (k * 131) % H, 2, 2); }
          trail.push({ x: sx(f.u), y: sy(f.v) }); if (trail.length > 40) trail.shift();
          trail.forEach((q, k) => { c.globalAlpha = (k / trail.length) * 0.5; c.fillStyle = COL.gold; c.beginPath(); c.arc(q.x, q.y, 3 + k / 8, 0, Math.PI * 2); c.fill(); });
          c.globalAlpha = 1;
          const fx = sx(f.u), fy = sy(f.v), flap = Math.abs(Math.sin(t * 22));
          c.strokeStyle = inside ? COL.green : 'rgba(255,196,77,0.5)'; c.lineWidth = 4; c.setLineDash([12, 10]); c.beginPath(); c.arc(fx, fy, rad * R, 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
          c.fillStyle = 'rgba(220,235,255,0.6)'; c.beginPath(); c.ellipse(fx - 14, fy - 10, 16, 8 * flap + 2, -0.6, 0, Math.PI * 2); c.ellipse(fx + 14, fy - 10, 16, 8 * flap + 2, 0.6, 0, Math.PI * 2); c.fill();
          c.save(); c.shadowColor = COL.gold; c.shadowBlur = 50 + 20 * Math.sin(t * 6); c.fillStyle = COL.gold; c.beginPath(); c.arc(fx, fy, 15, 0, Math.PI * 2); c.fill(); c.restore();
          if (inside && Math.random() < 0.5) { const cx = g ? sx(g.u) : fx, cy = g ? sy(g.v) : fy; FX.parts.push({ x: fx, y: fy, vx: (cx - fx) * 3, vy: (cy - fy) * 3 - 40, life: 0.35, age: 0, col: COL.gold, r: 4 }); }
          cursor(g, inside ? COL.green : COL.ink);
          drawFx(dt);
          hud(`${score} punti`, `${Math.max(0, Math.ceil(dur - t))} s`, inside ? (mult > 1 ? `In scia! Punti ×${mult}` : 'Bene, resta vicino alla lucciola') : 'Raggiungi la lucciola');
          comboBar(40, 120, mult, streak / 6);
          return false;
        },
        result() { const pct = (inT / Math.max(tot, 0.01)) * 100; return { score, details: { inside: pct, bestStreak: best }, lines: [`Vicino alla lucciola il ${it(pct)}% del tempo`, `Tratto più lungo senza perderla: ${it(best, 1)} s`] }; },
      };
    },
    // Canoa sul fiume: il carico tra i piedi sposta la canoa, il fiume curva da una sponda all'altra.
    canoa(level) {
      const swing = [10, 15, 20, 25, 30][level - 1], band = [10, 9, 8, 7, 6][level - 1], period = [10, 9, 8, 7, 6][level - 1];
      const SC = 30; // punti di carico che corrispondono a tutta la larghezza
      const riverAt = (t) => (swing / SC) * (Math.sin((2 * Math.PI * t) / period) * 0.85 + 0.15 * Math.sin((2 * Math.PI * t) / (period * 0.37)));
      let inT = 0, tot = 0, score = 0, buoys = [], nextB = 1.5, ux = 0, wake = [];
      const SPEED = 0.55; // il fiume scorre verso il basso; y di gioco = tempo futuro
      return {
        step(t, dt, g, p, dur) {
          const lead = riverAt(t + 0.5);
          followLoad(50 - lead * SC);
          const left = p ? footLoads(p, api.placement()).left : null;
          // canoa: più carico a sinistra → canoa a sinistra
          if (left != null) ux = clamp(-(left - 50) / SC, -1.15, 1.15);
          const boatU = ux;
          const cu = riverAt(t), bw = band / SC;
          const inside = left != null && Math.abs(boatU - cu) <= bw;
          tot += dt; if (inside) { inT += dt; score += dt * 5; }
          if (t > nextB && t < dur - 2) { buoys.push({ tt: t + 2.2, done: false }); nextB = t + 2 + Math.random() * 1.5; }
          plain();
          // sponde e acqua
          const yOf = (tt) => sy(-0.75 + (tt - t) * SPEED * 1.0);
          c.fillStyle = '#123a2a'; c.fillRect(0, 0, W, H);
          c.fillStyle = '#1a5f8a'; c.beginPath();
          for (let k = 0; k <= 60; k++) { const tt = t - 1 + k * 0.1; c.lineTo(sx(riverAt(tt) - bw * 1.6), yOf(tt)); }
          for (let k = 60; k >= 0; k--) { const tt = t - 1 + k * 0.1; c.lineTo(sx(riverAt(tt) + bw * 1.6), yOf(tt)); }
          c.closePath(); c.fill();
          c.fillStyle = 'rgba(255,255,255,0.12)';
          for (let k = 0; k < 14; k++) { const tt = t - 1 + ((k * 0.43 + t * 0.2) % 6); c.fillRect(sx(riverAt(tt) + (((k * 0.37) % 1) - 0.5) * bw * 2), yOf(tt), 40, 3); }
          // alberi sulle sponde
          for (let k = 0; k < 10; k++) { const tt = Math.floor(t) - 1 + k * 0.7; const side = k % 2 ? 1 : -1; const x = sx(riverAt(tt) + side * (bw * 1.6 + 0.25)), y = yOf(tt); c.fillStyle = '#1f7a4a'; c.beginPath(); c.arc(x, y, 26, 0, Math.PI * 2); c.fill(); }
          // boe da raccogliere al centro del fiume
          for (const b of buoys) {
            const y = yOf(b.tt), x = sx(riverAt(b.tt));
            if (!b.done && Math.abs(b.tt - t) < 0.12) { b.done = true; if (Math.abs(boatU - riverAt(b.tt)) < bw) { score += 25; burst(x, y, COL.gold, 18); popup(x, y - 30, '+25'); tone(7); } }
            if (!b.done) { c.fillStyle = COL.orange; c.beginPath(); c.arc(x, y, 16, 0, Math.PI * 2); c.fill(); c.fillStyle = '#fff'; c.fillRect(x - 16, y - 3, 32, 6); }
          }
          buoys = buoys.filter((b) => b.tt > t - 1);
          // canoa con scia
          const bx = sx(boatU), by = sy(-0.75);
          wake.push({ x: bx, y: by + 40 }); if (wake.length > 25) wake.shift();
          wake.forEach((q, k) => { c.globalAlpha = k / wake.length * 0.4; c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(q.x, q.y + (wake.length - k) * 8, 8 + (wake.length - k), 0, Math.PI); c.stroke(); });
          c.globalAlpha = 1;
          c.save(); c.shadowColor = inside ? COL.green : COL.red; c.shadowBlur = 25; c.fillStyle = inside ? '#f4d35e' : COL.red;
          c.beginPath(); c.ellipse(bx, by, 22, 58, 0, 0, Math.PI * 2); c.fill(); c.restore();
          c.fillStyle = '#0d1b2b'; c.beginPath(); c.arc(bx, by, 10, 0, Math.PI * 2); c.fill();
          c.strokeStyle = '#c8a46a'; c.lineWidth = 6; const a = Math.sin(t * 5) * 0.6; c.beginPath(); c.moveTo(bx - 60 * Math.cos(a), by - 60 * Math.sin(a) * 0.4); c.lineTo(bx + 60 * Math.cos(a), by + 60 * Math.sin(a) * 0.4); c.stroke();
          drawFx(dt);
          c.textAlign = 'left'; c.font = '700 34px Bahnschrift, Segoe UI, sans-serif'; c.fillStyle = COL.blue; c.fillText(`Sinistro ${left == null ? '–' : it(left)}%`, 40, H - 30);
          c.textAlign = 'right'; c.fillStyle = COL.orange; c.fillText(`Destro ${left == null ? '–' : it(100 - left)}%`, W - 40, H - 30);
          hud(`${Math.round(score)} punti`, `${Math.max(0, Math.ceil(dur - t))} s`, '');
          return false;
        },
        result() { const pct = (inT / Math.max(tot, 0.01)) * 100; return { score: Math.round(score), details: { inside: pct }, lines: [`In mezzo al fiume il ${it(pct)}% del tempo`, `Spostamento del carico richiesto: ±${swing}%`] }; },
      };
    },
    // Livella: la bolla deve restare nella zona del carico prescritto; il serbatoio si riempie e ogni 5 s pieni vale una stella.
    livella(level) {
      const band = [8, 7, 6, 5, 4][level - 1], target = Number($('trPres').value);
      let inT = 0, tot = 0, sum = 0, n = 0, streak = 0, stars = 0, tank = 0, shown = 0;
      return {
        step(t, dt, g, p, dur) {
          followLoad(target);
          const left = p ? footLoads(p, api.placement()).left : null;
          const inside = left != null && Math.abs(left - target) <= band;
          tot += dt; if (left != null) { sum += left; n++; }
          if (inside) { inT += dt; streak += dt; tank = Math.min(1, tank + dt / 5); } else { streak = 0; tank = Math.max(0, tank - dt / 3); }
          if (tank >= 1) { tank = 0; stars++; burst(W * 0.86, H * 0.42, COL.gold, 30); popup(W * 0.86, H * 0.3, '★', COL.gold, 80); tone(12); }
          shown += ((left ?? shown) - shown) * Math.min(1, dt * 8);
          plain();
          // tubo della livella
          const x0 = W * 0.08, x1 = W * 0.72, y = H * 0.5, h = 130;
          const X = (pct) => x1 - (pct / 100) * (x1 - x0);
          const tube = c.createLinearGradient(0, y - h / 2, 0, y + h / 2); tube.addColorStop(0, '#2b6e4f'); tube.addColorStop(0.5, '#3fa06f'); tube.addColorStop(1, '#2b6e4f');
          c.fillStyle = tube; c.beginPath(); c.roundRect(x0, y - h / 2, x1 - x0, h, h / 2); c.fill();
          c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 3; c.stroke();
          c.strokeStyle = inside ? COL.gold : '#fff'; c.lineWidth = 5;
          c.strokeRect(X(target + band), y - h / 2 - 12, X(target - band) - X(target + band), h + 24);
          const bx = X(shown), bw2 = 70;
          c.save(); c.shadowColor = '#fff'; c.shadowBlur = inside ? 30 : 10; c.fillStyle = inside ? '#f6ffe8' : 'rgba(255,255,255,0.85)';
          c.beginPath(); c.ellipse(bx, y, bw2, h * 0.32, 0, 0, Math.PI * 2); c.fill(); c.restore();
          c.textAlign = 'left'; c.font = '700 40px Bahnschrift, Segoe UI, sans-serif'; c.fillStyle = COL.blue; c.fillText(`Sinistro ${left == null ? '–' : it(left)}%`, x0, y + h + 70);
          c.textAlign = 'right'; c.fillStyle = COL.orange; c.fillText(`Destro ${left == null ? '–' : it(100 - left)}%`, x1, y + h + 70);
          c.textAlign = 'center'; c.fillStyle = COL.dim; c.font = '600 28px Bahnschrift, Segoe UI, sans-serif'; c.fillText(`Obiettivo: sinistro ${target}% · destro ${100 - target}%`, (x0 + x1) / 2, y - h / 2 - 40);
          // serbatoio che si riempie
          const tx = W * 0.8, tw = W * 0.12, ty = H * 0.22, th = H * 0.5;
          c.strokeStyle = '#fff'; c.lineWidth = 4; c.strokeRect(tx, ty, tw, th);
          const wl = th * tank, wave = Math.sin(t * 4) * 5;
          c.fillStyle = COL.blue; c.beginPath(); c.moveTo(tx, ty + th); c.lineTo(tx, ty + th - wl + wave); c.lineTo(tx + tw, ty + th - wl - wave); c.lineTo(tx + tw, ty + th); c.closePath(); c.fill();
          c.textAlign = 'center'; c.fillStyle = COL.gold; c.font = '800 54px Bahnschrift, Segoe UI, sans-serif'; c.fillText('★'.repeat(Math.min(stars, 6)) || '☆', tx + tw / 2, ty + th + 70);
          drawFx(dt);
          hud(`${it((inT / Math.max(tot, 0.01)) * 100)}% nella fascia`, `${Math.max(0, Math.ceil(dur - t))} s`, inside ? 'Così! Il serbatoio si riempie' : 'Porta la bolla nella zona gialla');
          return false;
        },
        result() { const pct = (inT / Math.max(tot, 0.01)) * 100, mean = sum / Math.max(n, 1); return { score: Math.round(pct), details: { inside: pct, meanLeft: mean, stars }, lines: [`Carico medio sul sinistro: ${it(mean)}% (richiesto ${target}%)`, `Stelle: ${stars}`] }; },
      };
    },
    // Torre: ogni secondo e mezzo fermi nel cerchio si aggiunge un piano; uscendo cade quello in cima.
    torre(level) {
      const rad = [0.35, 0.28, 0.22, 0.17, 0.13][level - 1], every = 1.5;
      let inT = 0, tot = 0, exits = 0, wasIn = true, path = 0, prev = null, hold = 0, best = 0;
      const tower = [], falling = [];
      const COLS = [COL.blue, COL.orange, COL.green, '#b07cff', COL.gold, '#ff6b9a'];
      const cxL = W * 0.32; const sxl = (u) => cxL + u * R, syl = (v) => CY - v * R;
      return {
        step(t, dt, g, p, dur) {
          follow(0, 0);
          const d = g ? Math.hypot(g.u, g.v) : 9, inside = d < rad;
          tot += dt;
          if (inside) { inT += dt; hold += dt; if (hold >= every) { hold = 0; tower.push({ c: COLS[tower.length % COLS.length], drop: 0, off: (Math.random() - 0.5) * 20 }); best = Math.max(best, tower.length); tone(Math.min(14, tower.length)); } }
          else hold = 0;
          if (wasIn && !inside) { exits++; api.beep(260, 120); if (tower.length) { const b = tower.pop(); falling.push({ ...b, y: 0, vy: -200, vx: (Math.random() < 0.5 ? -1 : 1) * 220, rot: 0, lvl: tower.length }); } }
          wasIn = inside;
          if (p && prev) path += Math.hypot(p.x - prev.x, p.y - prev.y); prev = p;
          plain();
          // bersaglio a sinistra
          c.strokeStyle = COL.grid; c.lineWidth = 2; c.beginPath(); c.arc(cxL, CY, R, 0, Math.PI * 2); c.stroke();
          c.lineWidth = 8; c.strokeStyle = inside ? COL.green : COL.red; c.beginPath(); c.arc(cxL, CY, rad * R, 0, Math.PI * 2); c.stroke();
          c.lineWidth = 8; c.strokeStyle = COL.gold; c.beginPath(); c.arc(cxL, CY, rad * R + 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (hold / every)); c.stroke();
          if (g) { const x = sxl(clamp(g.u, -1.2, 1.2)), y = syl(clamp(g.v, -1.2, 1.2)); c.save(); c.shadowColor = inside ? COL.green : COL.red; c.shadowBlur = 24; c.fillStyle = inside ? COL.green : COL.red; c.beginPath(); c.arc(x, y, 16, 0, Math.PI * 2); c.fill(); c.restore(); }
          // torre a destra
          const bx = W * 0.75, base = H - 90, bh = 46, bwid = 200;
          c.fillStyle = '#3a4b63'; c.fillRect(bx - 160, base, 320, 16);
          tower.forEach((b, k) => { b.drop = Math.min(1, b.drop + dt * 4); const y = base - (k + 1) * bh - (1 - b.drop) * 300; c.fillStyle = b.c; c.fillRect(bx - bwid / 2 + b.off, y, bwid, bh - 4); c.fillStyle = 'rgba(255,255,255,0.2)'; c.fillRect(bx - bwid / 2 + b.off, y, bwid, 8); });
          for (const f of falling) { f.vy += 1200 * dt; f.y += f.vy * dt; f.vx *= 0.99; f.rot += dt * 4 * Math.sign(f.vx); f.x = (f.x ?? 0) + f.vx * dt; const y0 = base - (f.lvl + 1) * bh + f.y; c.save(); c.translate(bx + f.x, y0 + bh / 2); c.rotate(f.rot); c.fillStyle = f.c; c.fillRect(-bwid / 2, -bh / 2, bwid, bh - 4); c.restore(); }
          for (let k = falling.length - 1; k >= 0; k--) if (falling[k].y > H) falling.splice(k, 1);
          c.textAlign = 'center'; c.font = '800 46px Bahnschrift, Segoe UI, sans-serif'; c.fillStyle = COL.ink; c.fillText(`${tower.length} piani`, bx, base - Math.max(tower.length, 1) * bh - 40);
          drawFx(dt);
          hud(`Record: ${best}`, `${Math.max(0, Math.ceil(dur - t))} s`, inside ? 'Fermo così: la torre cresce' : 'Torna nel cerchio, il piano in cima è caduto');
          return false;
        },
        result() { const pct = (inT / Math.max(tot, 0.01)) * 100; return { score: tower.length, details: { inside: pct, exits, pathMm: path, best }, lines: [`Torre finale ${tower.length} piani, massimo ${best}`, `Uscite dal cerchio: ${exits} · dentro il ${it(pct)}% del tempo`] }; },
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
          for (const G of gates) if (!G.done && G.y <= -0.75) { G.done = true; if (Math.abs(ux - G.x) <= gap / 2) { passed++; G.ok = true; api.beep(880, 80); burst(sx(G.x), sy(G.y), COL.green, 14, 260); } else { missed++; G.ok = false; api.beep(220, 140); } }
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
          drawFx(dt);
          hud(`Porte: ${passed}`, `${Math.max(0, Math.ceil(dur - t))} s`, 'Sposta il peso a destra e a sinistra per passare tra le porte');
          return false;
        },
        result() { const tot = passed + missed; return { score: passed, details: { passed, missed }, lines: [`Porte passate ${passed} su ${tot}`] }; },
      };
    },
    // Reazione: al segnale ci si sposta il più in fretta possibile nella direzione indicata.
    // Dal livello 3 compare anche il segnale rosso "FERMO": non bisogna muoversi.
    reazione(level) {
      const dirsBy = [[0, 4], [0, 2, 4, 6], [0, 2, 4, 6], [0, 1, 2, 3, 4, 5, 6, 7], [0, 1, 2, 3, 4, 5, 6, 7]][level - 1];
      const nogo = [0, 0, 0.25, 0.25, 0.3][level - 1], dist = [0.55, 0.6, 0.65, 0.7, 0.75][level - 1], rad = 0.24;
      const fore = [[1.2, 2.4], [1.0, 2.4], [0.8, 2.2], [0.7, 2.0], [0.6, 1.8]][level - 1];
      let ph = 'centro', tPh = 0, hold = 0, cue = null, start = null, rt = null, simDelay = 0;
      const rts = [], byDir = {}; let falseStart = 0, wrongDir = 0, commission = 0, correctStop = 0, slow = 0, last = null;
      const ONSET = 0.12; // spostamento dal punto di partenza che conta come inizio del movimento
      const nextFore = () => fore[0] + Math.random() * (fore[1] - fore[0]);
      let foreT = nextFore();
      return {
        step(t, dt, g, p, dur) {
          bg();
          const inCenter = g && Math.hypot(g.u, g.v) < 0.18;
          if (ph === 'centro') {
            follow(0, 0);
            hold = inCenter ? hold + dt : 0;
            ring(0, 0, 0.18, COL.dim, clamp(hold / 0.5), 5);
            if (hold >= 0.5) { ph = 'attesa'; tPh = t; foreT = nextFore(); start = g ? { ...g } : { u: 0, v: 0 }; }
          } else if (ph === 'attesa') {
            follow(0, 0);
            ring(0, 0, 0.18, COL.dim, 0, 5);
            c.textAlign = 'center'; c.fillStyle = COL.dim; c.font = '700 40px Bahnschrift, Segoe UI, sans-serif'; c.fillText('Pronto…', CX, CY - R * 0.35);
            if (g && Math.hypot(g.u - start.u, g.v - start.v) > ONSET) { falseStart++; popup(CX, CY - 40, 'Troppo presto!', COL.red); api.beep(200, 200); ph = 'centro'; hold = 0; }
            else if (t - tPh > foreT) {
              const isNo = Math.random() < nogo, dir = dirsBy[Math.floor(Math.random() * dirsBy.length)];
              cue = { dir, nogo: isNo, u: dist * Math.cos(dir * Math.PI / 4), v: dist * Math.sin(dir * Math.PI / 4), t };
              ph = 'segnale'; rt = null; simDelay = 0.22 + Math.random() * 0.2; api.beep(isNo ? 300 : 1000, 120);
            }
          } else if (ph === 'segnale') {
            const el = t - cue.t;
            if (api.simulated()) { if (cue.nogo) follow(0, 0); else if (el > simDelay) follow(cue.u, cue.v); else follow(0, 0); }
            const moved = g && Math.hypot(g.u - start.u, g.v - start.v) > ONSET;
            if (cue.nogo) {
              // segnale rosso: restare fermi 1,2 s
              const k = 1 - el / 1.2; c.save(); c.globalAlpha = 0.9; c.fillStyle = COL.red; c.beginPath(); c.arc(CX, CY, R * 0.45, 0, Math.PI * 2); c.fill(); c.restore();
              c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = '900 80px Bahnschrift, Segoe UI, sans-serif'; c.fillText('FERMO', CX, CY + 28);
              c.strokeStyle = '#fff'; c.lineWidth = 6; c.beginPath(); c.arc(CX, CY, R * 0.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(k)); c.stroke();
              if (moved) { commission++; popup(CX, CY - R * 0.6, 'Dovevi restare fermo', COL.red, 40); api.beep(200, 200); last = null; ph = 'centro'; hold = 0; }
              else if (el > 1.2) { correctStop++; popup(CX, CY - R * 0.6, 'Bravo, fermo!', COL.green, 40); tone(7); ph = 'centro'; hold = 0; }
            } else {
              // freccia e bersaglio luminoso
              const a = cue.dir * Math.PI / 4, pulse = 1 + 0.08 * Math.sin(el * 20);
              c.save(); c.translate(CX, CY); c.rotate(-a); c.fillStyle = COL.gold; c.shadowColor = COL.gold; c.shadowBlur = 30;
              c.beginPath(); c.moveTo(R * 0.05, -26 * pulse); c.lineTo(R * 0.32, -26 * pulse); c.lineTo(R * 0.32, -56 * pulse); c.lineTo(R * 0.48, 0); c.lineTo(R * 0.32, 56 * pulse); c.lineTo(R * 0.32, 26 * pulse); c.lineTo(R * 0.05, 26 * pulse); c.closePath(); c.fill(); c.restore();
              c.save(); c.shadowColor = COL.gold; c.shadowBlur = 40; ring(cue.u, cue.v, rad, COL.gold, 0, 10); c.restore();
              if (rt == null && moved) {
                rt = el;
                const mv = { u: g.u - start.u, v: g.v - start.v }, ang = Math.acos(clamp((mv.u * Math.cos(a) + mv.v * Math.sin(a)) / Math.hypot(mv.u, mv.v), -1, 1));
                if (ang > Math.PI / 3) { wrongDir++; popup(CX, CY - R * 0.6, 'Direzione sbagliata', COL.red, 40); api.beep(200, 200); ph = 'centro'; hold = 0; last = null; }
              }
              if (ph === 'segnale' && g && Math.hypot(g.u - cue.u, g.v - cue.v) < rad) {
                const ms = Math.round((rt ?? el) * 1000), tot2 = Math.round(el * 1000);
                rts.push(ms); (byDir[cue.dir] ??= []).push(ms); last = ms;
                const col = ms < 400 ? COL.green : ms < 600 ? COL.gold : COL.orange;
                burst(sx(cue.u), sy(cue.v), col, 26); popup(sx(cue.u), sy(cue.v) - 50, `${ms} ms`, col, 52); tone(ms < 400 ? 12 : ms < 600 ? 7 : 2);
                ph = 'centro'; hold = 0; void tot2;
              } else if (el > 2.5 && ph === 'segnale') { slow++; popup(CX, CY - R * 0.6, 'Troppo lento', COL.orange, 40); ph = 'centro'; hold = 0; }
            }
          }
          cursor(g, COL.ink);
          drawFx(dt);
          const mean = rts.length ? Math.round(rts.reduce((x, y) => x + y, 0) / rts.length) : null;
          hud(mean ? `Media ${mean} ms` : 'Reazione', `${Math.max(0, Math.ceil(dur - t))} s`, ph === 'centro' ? 'Torna al centro e resta fermo' : ph === 'attesa' ? 'Aspetta il segnale' : cue?.nogo ? 'Non muoverti!' : 'Vai!');
          if (last != null) { c.textAlign = 'left'; c.font = '700 30px Bahnschrift, Segoe UI, sans-serif'; c.fillStyle = COL.dim; c.fillText(`Ultima: ${last} ms · prove ${rts.length}`, 40, 120); }
          return false;
        },
        result() {
          const mean = rts.length ? Math.round(rts.reduce((x, y) => x + y, 0) / rts.length) : 0;
          const best = rts.length ? Math.min(...rts) : 0;
          const avg = {}; for (const [k, v] of Object.entries(byDir)) avg[DIR8[k]] = Math.round(v.reduce((x, y) => x + y, 0) / v.length);
          const slowest = Object.entries(avg).sort((a, b) => b[1] - a[1])[0];
          const errors = falseStart + wrongDir + commission;
          return {
            score: mean, details: { trials: rts.length, best, byDir: avg, falseStart, wrongDir, commission, correctStop, slow },
            lines: [`Prove riuscite ${rts.length} · migliore ${best} ms`, `Errori: ${errors} (partenze anticipate ${falseStart}, direzione sbagliata ${wrongDir}${nogo ? `, mosso sul rosso ${commission}` : ''})`, slowest ? `Direzione più lenta: ${slowest[0]} (${slowest[1]} ms)` : ''],
          };
        },
      };
    },
  };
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
  function followLoad(leftPct) {
    if (!api.simulated()) return;
    const pl = api.placement();
    api.follow({ x: pl.xR - (leftPct / 100) * (pl.xR - pl.xL), y: center.y });
  }

  /* ---------- storico ---------- */
  async function renderHistory() {
    const name = who(), box = $('trHist');
    const list = (await allSessions().catch(() => [])).filter((s) => !name || normName(s.client) === normName(name)).slice(0, 40);
    if (!list.length) { box.textContent = name ? 'Nessun allenamento salvato per questo cliente.' : 'Scegli il cliente in alto per vedere i suoi allenamenti.'; return; }
    const best = {};
    for (const s of list) { const k = `${s.game}|${s.level}`, lower = GAMES.find((g) => g.id === s.game)?.lower; if (lower && !(s.score > 0)) continue; best[k] = best[k] == null ? s.score : lower ? Math.min(best[k], s.score) : Math.max(best[k], s.score); }
    box.innerHTML = `<table><thead><tr><th>Data</th><th>Esercizio</th><th>Livello</th><th>Risultato</th><th></th></tr></thead><tbody>${list.map((s) => `<tr><td>${new Date(s.createdAt).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</td><td>${esc(s.gameName)}${s.details?.target ? ` (${s.details.target}% sin.)` : ''}${s.simulated ? ' <small>(simulato)</small>' : ''}</td><td>${s.level}</td><td>${it(s.score)} ${esc(s.unit)}${s.score === best[`${s.game}|${s.level}`] ? ' <b class="tr-best">record</b>' : ''}</td><td><button type="button" class="quiet" data-del="${s.id}">Elimina</button></td></tr>`).join('')}</tbody></table>`;
    box.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => { if (!confirm('Eliminare questo allenamento?')) return; await deleteSession(Number(b.dataset.del)); renderHistory(); }; });
  }

  // Anteprime delle schede: ogni esercizio gioca qualche secondo da solo, senza suoni, e se ne fotografa un istante.
  (function makeThumbs() {
    const beep = api.beep, say = api.say, presVal = $('trPres').value;
    api.beep = () => {}; api.say = () => {};
    const rnd = Math.random; Math.random = () => 0.5; // anteprime sempre uguali
    const tiny = document.createElement('canvas'); tiny.width = 400; tiny.height = 225; const tc = tiny.getContext('2d');
    const SHOT = { bersagli: 2.2, inseguimento: 3.2, trasferimento: 2.4, prescritto: 3, fermo: 3, palloncini: 1.6, lucciola: 3.4, canoa: 3.6, livella: 4, torre: 6.5, slalom: 6, reazione: 3.0 };
    const pl = api.placement();
    for (const g of GAMES) {
      try {
        resetFx(); center = { x: 0, y: 0 };
        const G = PLAY[g.id](2), end = SHOT[g.id] ?? 3, dt = 1 / 30;
        for (let t = 0; t <= end; t += dt) {
          // un cliente immaginario che oscilla piano attorno al centro, un po' più carico a sinistra
          const u = 0.05 * Math.sin(t * 1.7), v = 0.03 * Math.sin(t * 1.1);
          const pm = { x: (pl.xL + pl.xR) / 2 - 12 + u * 60, y: v * 40, total: 700 };
          G.step(t, dt, { u, v }, pm, 45);
        }
        // i giochi a cerchio si inquadrano al centro, gli altri interi
        const full = ['trasferimento', 'prescritto', 'livella', 'canoa', 'torre'].includes(g.id);
        if (full) tc.drawImage(cv, 0, 0, tiny.width, tiny.height); else tc.drawImage(cv, W * 0.14, H * 0.1, W * 0.72, H * 0.72 * 0.98, 0, 0, tiny.width, tiny.height);
        const img = root.querySelector(`img[data-thumb="${g.id}"]`); if (img) img.src = tiny.toDataURL('image/jpeg', 0.8);
      } catch { /* senza anteprima */ }
    }
    resetFx(); center = { x: 0, y: 0 }; $('trPres').value = presVal;
    api.beep = beep; api.say = say; Math.random = rnd;
  })();
  // anteprima dal vivo quando non si gioca
  (function preview() { requestAnimationFrame(preview); if (!root.hidden && !run && !resultShown && !document.hidden) idle(); })();
  return { show() { refreshInfo(); if (!run) idle(); } };
}
