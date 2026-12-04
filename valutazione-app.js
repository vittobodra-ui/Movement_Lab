// Valutazione completa: camera frontale e pedana insieme, percorso guidato e referto unico.
import { createPose } from './engine.js';
import { BalanceBoard } from './valutazione-board.js';
import { SimBoard } from './valutazione-sim.js';
import { copOf, rotate, analyzeTrial, manualPlacement, median as med, BOARD_W, BOARD_D } from './valutazione-signal.js';
import { toPoints, frameMeasures, analyzeStanding, analyzeArms, analyzeSingle, analyzeSquat1, analyzeSquat2, copShift, synthPose } from './valutazione-posture.js';
import { TESTS, renderReport, renderArchive, saveExam, testSummary, esc, fmt } from './valutazione-report.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(r));
const SPEED = Math.max(1, Number(window.__vcSpeed) || 1); // solo per i test automatici: prove più brevi
const ls = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* non salvato */ } } };

/* ---------- stato ---------- */
let exam = newExam(), running = false, stopFlag = false, simulated = false;
function newExam() { return { id: Date.now(), kind: 'valutazione', createdAt: Date.now(), tests: {}, simulated: false }; }

/* ---------- suoni ---------- */
let audio = null;
function beep(freq = 880, ms = 150) { try { audio ??= new AudioContext(); audio.resume?.(); const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime; o.frequency.value = freq; g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000); o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + ms / 1000 + 0.02); } catch { /* senza audio */ } }
function say(text) { if (!('speechSynthesis' in window)) return; try { const u = new SpeechSynthesisUtterance(text); u.lang = 'it-IT'; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* senza voce */ } }
const overlay = (big, small = '') => { $('ov').hidden = false; $('ovBig').textContent = big; $('ovSmall').textContent = small; };
const hideOverlay = () => { $('ov').hidden = true; };
const msg = (t, warn = false) => { $('msg').textContent = t; $('msg').classList.toggle('warn', warn); };

/* ---------- camera ---------- */
const cv = $('cv'), c = cv.getContext('2d');
const video = document.createElement('video'); video.muted = true; video.playsInline = true;
let stream = null, pose = null, lastTs = 0, aspect = 16 / 9, lastPose = null, simPose = null;
// Camera girata (per esempio appoggiata in verticale) o specchiata: l'immagine si raddrizza prima dell'analisi.
let rot = Number(ls.get('vc_rot_cam', '0')) || 0, flip = ls.get('vc_flip', '0') === '1';
const frameCv = document.createElement('canvas'), fc = frameCv.getContext('2d');
function setAspect() { const w = video.videoWidth || 16, h = video.videoHeight || 9; aspect = rot % 180 ? h / w : w / h; }
// Fotogramma raddrizzato (al massimo 960 px sul lato lungo: basta al riconoscimento ed è più veloce)
function uprightFrame() {
  const vw = video.videoWidth, vh = video.videoHeight; if (!vw || !vh) return null;
  if (!rot && !flip) return video;
  const k = Math.min(1, 960 / Math.max(vw, vh)), w = Math.round(vw * k), h = Math.round(vh * k);
  const W = rot % 180 ? h : w, H = rot % 180 ? w : h;
  if (frameCv.width !== W || frameCv.height !== H) { frameCv.width = W; frameCv.height = H; }
  fc.save(); fc.setTransform(1, 0, 0, 1, 0, 0); fc.translate(W / 2, H / 2); fc.rotate((rot * Math.PI) / 180); if (flip) fc.scale(-1, 1);
  fc.drawImage(video, -w / 2, -h / 2, w, h); fc.restore();
  return frameCv;
}
let upright = null;
async function listCams() {
  try {
    const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    const sel = $('camSel'), keep = sel.value || ls.get('vc_cam', '');
    sel.innerHTML = '<option value="">Predefinita</option>' + devs.map((d, i) => `<option value="${esc(d.deviceId)}">${esc(d.label || `Camera ${i + 1}`)}</option>`).join('');
    sel.value = devs.some((d) => d.deviceId === keep) ? keep : '';
  } catch { /* elenco non disponibile */ }
}
async function cameraOn() {
  if (simulated) return;
  stopCamera();
  $('camState').textContent = 'Accendo…';
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Il browser non permette di usare la camera da questa pagina.');
    const id = $('camSel').value; ls.set('vc_cam', id);
    const v = { width: { ideal: 1280 }, height: { ideal: 720 } }; if (id) v.deviceId = { exact: id };
    stream = await navigator.mediaDevices.getUserMedia({ video: v, audio: false });
    video.srcObject = stream; await video.play();
    setAspect();
    $('camState').textContent = 'Carico il riconoscimento del corpo…';
    pose ??= await createPose('full');
    $('camState').textContent = 'Attiva'; $('camBtn').textContent = 'Spegni la camera';
    listCams();
  } catch (e) { stopCamera(); $('camState').textContent = 'Non disponibile'; msg(`Camera: ${e.message || 'permesso negato'}`, true); }
  refresh();
}
function stopCamera() { stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; lastPose = null; $('camBtn').textContent = 'Accendi la camera'; if (!simulated) $('camState').textContent = 'Non attiva'; }
const cameraReady = () => simulated || (!!stream && !!pose);
function detect() {
  if (simulated) { lastPose = simPose ? synthPose(simPose(), aspect) : null; return lastPose; }
  if (!stream || !pose || video.readyState < 2) return null;
  let ts = performance.now(); if (ts <= lastTs) ts = lastTs + 1; lastTs = ts;
  upright = uprightFrame(); if (!upright) return null;
  try { lastPose = pose.detect(upright, ts); } catch { lastPose = null; }
  return lastPose;
}

/* ---------- pedana ---------- */
let board = null, tared = false, rotated = ls.get('vc_rot', '0') === '1', lastSample = null, capture = null, trail = [];
$('rotBtn').setAttribute('aria-pressed', String(rotated));
function bindBoard(b) {
  b.on('sample', (s0) => { const s = rotated ? rotate(s0) : s0; lastSample = s; if (capture) capture.push(s); });
  b.on('connect', () => { boardState(); refresh(); });
  b.on('battery', boardState);
  b.on('disconnect', () => { boardState(); if (running) { stopFlag = true; msg('La pedana si è scollegata: percorso fermato.', true); } refresh(); });
}
function boardState() {
  const st = $('boardState');
  if (!board?.connected) { st.textContent = 'Non collegata'; return; }
  st.textContent = `${board.simulated ? 'Simulata' : 'Collegata'}${board.battery != null ? `, batterie ${board.battery}/4` : ''}${tared ? ', azzerata' : ''}`;
}
async function connectBoard() {
  if (!BalanceBoard.supported) { $('boardInfo').textContent = 'Questo browser non può collegare la pedana: usa Chrome o Edge sul computer.'; return; }
  await board?.close?.(); board = new BalanceBoard(); bindBoard(board); tared = false;
  try { if (!(await board.request())) return; $('boardInfo').textContent = 'Pedana collegata. A pedana vuota, premi “Azzera a vuoto”.'; }
  catch (e) { $('boardInfo').textContent = `Collegamento non riuscito: ${e.message}. Controlla che sia accesa e abbinata.`; }
  boardState(); refresh();
}
const weightNow = () => { const k = lastSample && copOf(lastSample); return k ? k.total : 0; };
async function tare() {
  const saved = board.tare; board.tare = { tl: 0, tr: 0, bl: 0, br: 0 };
  if (board.simulated) board.phase = 'empty';
  await sleep(300); capture = []; await sleep(2000); const smp = capture; capture = null;
  const pick = (k) => med(smp.map((s) => s[k])), vals = { tl: pick('tl'), tr: pick('tr'), bl: pick('bl'), br: pick('br') }, tot = vals.tl + vals.tr + vals.bl + vals.br;
  if (!smp.length || Math.abs(tot) > 8) { board.tare = saved; $('boardInfo').textContent = smp.length ? `Sulla pedana risultano ${fmt(tot, 1)} kg: falla liberare e riprova.` : 'Non arrivano dati dalla pedana.'; }
  else { board.tare = rotated ? { tl: vals.br, tr: vals.bl, bl: vals.tr, br: vals.tl } : vals; tared = true; $('boardInfo').textContent = 'Pedana azzerata: fai salire la persona con i piedi centrati.'; }
  if (board.simulated) board.phase = 'stand';
  boardState(); refresh();
}
const placement = () => manualPlacement(Number($('stance').value) || 20, Number($('foot').value) || 26);

/* ---------- disegno dal vivo ---------- */
const BONES = [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [7, 8]];
function drawStage() {
  const W = cv.width, H = cv.height;
  c.fillStyle = '#081320'; c.fillRect(0, 0, W, H);
  let vr = { x: 0, y: 0, w: W, h: H };
  if (aspect > W / H) { const h = W / aspect; vr = { x: 0, y: (H - h) / 2, w: W, h }; } else { const w = H * aspect; vr = { x: (W - w) / 2, y: 0, w, h: H }; }
  if (stream && video.readyState >= 2 && !simulated) { c.drawImage(upright ?? uprightFrame() ?? video, vr.x, vr.y, vr.w, vr.h); c.fillStyle = 'rgba(8,19,32,0.35)'; c.fillRect(0, 0, W, H); }
  const L = lastPose;
  if (!L) { if (!cameraReady()) { c.fillStyle = '#8fa3bf'; c.font = '600 26px Bahnschrift, Segoe UI, sans-serif'; c.textAlign = 'center'; c.fillText(simulated ? '' : 'Accendi la camera', W / 2, H / 2); } return; }
  const P = L.map((p) => ({ x: vr.x + p.x * vr.w, y: vr.y + p.y * vr.h, v: p.visibility ?? 1 }));
  // linea a piombo dal centro dei piedi
  if (P[27]?.v > 0.4 && P[28]?.v > 0.4) {
    const ax = (P[27].x + P[28].x) / 2;
    c.setLineDash([10, 10]); c.strokeStyle = 'rgba(255,196,77,0.8)'; c.lineWidth = 2; c.beginPath(); c.moveTo(ax, 20); c.lineTo(ax, H - 10); c.stroke(); c.setLineDash([]);
  }
  c.lineCap = 'round';
  for (const [a, b] of BONES) {
    if (!(P[a]?.v > 0.4 && P[b]?.v > 0.4)) continue;
    const left = [11, 13, 15, 23, 25, 27, 31, 7].includes(a) && [11, 13, 15, 23, 25, 27, 31, 7].includes(b), right = [12, 14, 16, 24, 26, 28, 32, 8].includes(a) && [12, 14, 16, 24, 26, 28, 32, 8].includes(b);
    c.strokeStyle = left ? '#3987e5' : right ? '#f09468' : '#eef3f7'; c.lineWidth = 6;
    c.beginPath(); c.moveTo(P[a].x, P[a].y); c.lineTo(P[b].x, P[b].y); c.stroke();
  }
  // linee orizzontali di riferimento su spalle e bacino
  for (const [a, b] of [[11, 12], [23, 24]]) {
    if (!(P[a]?.v > 0.5 && P[b]?.v > 0.5)) continue;
    const y = (P[a].y + P[b].y) / 2; c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(P[b].x - 60, y); c.lineTo(P[a].x + 60, y); c.stroke();
  }
  c.fillStyle = '#eef3f7'; c.font = '700 22px Bahnschrift, Segoe UI, sans-serif'; c.textAlign = 'center';
  if (P[11]?.v > 0.5) c.fillText('S', P[11].x + 34, P[11].y - 14);
  if (P[12]?.v > 0.5) c.fillText('D', P[12].x - 34, P[12].y - 14);
}
const pc = $('plate').getContext('2d');
function drawPlate() {
  const W = $('plate').width, H = $('plate').height, s = Math.min((W - 40) / BOARD_W, (H - 40) / BOARD_D), cx = W / 2, cy = H / 2;
  pc.clearRect(0, 0, W, H);
  pc.fillStyle = 'rgba(127,140,155,0.16)'; pc.strokeStyle = 'rgba(127,140,155,0.6)'; pc.lineWidth = 2;
  pc.beginPath(); pc.roundRect(cx - (BOARD_W * s) / 2, cy - (BOARD_D * s) / 2, BOARD_W * s, BOARD_D * s, 24); pc.fill(); pc.stroke();
  const pl = placement();
  for (const [x, col] of [[pl.xL, '#2a78d6'], [pl.xR, '#eb6834']]) {
    pc.strokeStyle = col; pc.lineWidth = 2; pc.beginPath(); pc.ellipse(cx + x * s, cy - ((pl.yHeel + pl.yFore) / 2) * s, 26 * s * 1.6, (pl.footLen * s) / 2, 0, 0, Math.PI * 2); pc.stroke();
  }
  pc.fillStyle = '#7d8c9c'; pc.font = '600 22px Bahnschrift, Segoe UI, sans-serif'; pc.textAlign = 'center';
  pc.fillText('S', cx + pl.xL * s, cy + (BOARD_D * s) / 2 - 8); pc.fillText('D', cx + pl.xR * s, cy + (BOARD_D * s) / 2 - 8); pc.fillText('davanti', cx, cy - (BOARD_D * s) / 2 + 18);
  const k = lastSample && copOf(lastSample);
  if (k && k.total > 8) {
    trail.push({ x: k.x, y: k.y }); if (trail.length > 160) trail.shift();
    pc.strokeStyle = 'rgba(214,150,0,0.55)'; pc.lineWidth = 3; pc.beginPath(); trail.forEach((p, i) => (i ? pc.lineTo(cx + p.x * s, cy - p.y * s) : pc.moveTo(cx + p.x * s, cy - p.y * s))); pc.stroke();
    pc.fillStyle = '#d69600'; pc.beginPath(); pc.arc(cx + k.x * s, cy - k.y * s, 12, 0, Math.PI * 2); pc.fill();
    const left = Math.max(0, Math.min(100, ((pl.xR - k.x) / (pl.xR - pl.xL)) * 100));
    const rear = Math.max(0, Math.min(100, ((pl.yFore - k.y) / (pl.yFore - pl.yHeel)) * 100));
    liveBars(k.total, left, rear);
  } else { trail = []; liveBars(null); }
}
function liveBars(kg, left = 50, rear = 50) {
  const on = kg != null;
  $('weight').textContent = on ? fmt(kg, 1) : '–';
  for (const [id, v] of [['lPct', left], ['rPct', 100 - left], ['bPct', rear], ['fPct', 100 - rear]]) $(id).textContent = on ? `${fmt(v)}%` : '–';
  for (const [id, v] of [['lBar', left], ['rBar', 100 - left], ['bBar', rear], ['fBar', 100 - rear]]) $(id).style.width = `${on ? v : 50}%`;
}
(function loop() {
  requestAnimationFrame(loop);
  if ($('home').hidden) return;
  if (!running) detect();
  drawStage(); drawPlate();
})();

/* ---------- elenco delle prove ---------- */
function renderTests() {
  const groups = [...new Set(TESTS.map((t) => t.group))];
  $('testList').innerHTML = groups.map((g) => `<h3 class="vc-group">${esc(g)}</h3><ul class="tests">${TESTS.filter((t) => t.group === g).map((t) => {
    const r = exam.tests[t.id];
    return `<li class="vc-test${r ? ' done' : ''}"><label class="check"><input type="checkbox" data-pick="${t.id}" ${ls.get(`vc_pick_${t.id}`, '1') === '1' ? 'checked' : ''}> <b>${esc(t.name)}</b></label>
      <button type="button" data-run="${t.id}">${r ? 'Ripeti' : 'Avvia'}</button>
      <span class="vc-sum">${r ? testSummary(t.id, r) : esc(t.hint)}</span></li>`;
  }).join('')}</ul>`).join('');
  $('testList').querySelectorAll('[data-pick]').forEach((b) => { b.onchange = () => ls.set(`vc_pick_${b.dataset.pick}`, b.checked ? '1' : '0'); });
  $('testList').querySelectorAll('[data-run]').forEach((b) => { b.onclick = () => runPath([b.dataset.run]); });
  refresh();
}
function refresh() {
  const can = !running && (cameraReady() || board?.connected);
  $('runBtn').disabled = !can; $('simBtn').disabled = running;
  $('testList').querySelectorAll('[data-run]').forEach((b) => { b.disabled = !can; });
  $('tareBtn').disabled = !board?.connected || running; $('rotBtn').disabled = !board?.connected || running;
  $('boardBtn').disabled = running; $('camBtn').disabled = running || simulated;
  $('saveBtn').disabled = running || !Object.keys(exam.tests).length;
  $('stopBtn').hidden = !running;
}

/* ---------- persona simulata ---------- */
// Come si muove la persona simulata in ogni prova (t in secondi dall'inizio della registrazione)
const sin2 = (t, period) => Math.sin((Math.PI * t) / period) ** 2;
function simScript(id) {
  const t0 = performance.now(), T = () => ((performance.now() - t0) / 1000) * SPEED;
  const sway = (k) => ({ dx: Math.sin(T() * 1.3) * 0.002 * k, lean: Math.sin(T() * 0.9) * 0.4 * k });
  switch (id) {
    case 'eo': return () => sway(1);
    case 'ec': return () => sway(1.8);
    case 'abd': return () => { const a = 10 + 158 * sin2(T(), 5); return { ...sway(1), arm: { L: a, R: Math.min(a, 150 + 10 * sin2(T(), 5)) }, lean: 1.5 * sin2(T(), 5), shrug: { R: 0.012 * sin2(T(), 5) } }; };
    case 'armL': return () => { const a = 10 + 160 * sin2(T(), 5); return { ...sway(1), arm: { L: a }, lean: -1.5 * sin2(T(), 5) }; };
    case 'armR': return () => { const a = 10 + 148 * sin2(T(), 5); return { ...sway(1), arm: { R: a }, lean: 4 * sin2(T(), 5), shrug: { R: 0.015 * sin2(T(), 5) } }; };
    case 'slL': return () => ({ stance: 'L', pelvisDrop: 2 + Math.sin(T() * 2) * 0.8, lean: 1.5 + Math.sin(T() * 1.7) * 0.6, dx: Math.sin(T() * 1.1) * 0.004 });
    case 'slR': return () => { const touch = T() > 11 && T() < 11.8; return { stance: touch ? null : 'R', pelvisDrop: 5.5 + Math.sin(T() * 2.3), lean: -3 + Math.sin(T() * 1.9), dx: Math.sin(T() * 1.4) * 0.006 }; };
    case 'sq2': return () => { const q = sin2(T(), 5); return { squat: q * 0.85, valg: { L: 4 * q, R: 20 * q }, lean: 3 * q, shift: 0.25 * q, arm: { L: 10, R: 10 } }; };
    case 'ohs': return () => { const q = sin2(T(), 5); return { squat: q * 0.8, valg: { L: 5 * q, R: 20 * q }, lean: 4 * q, shift: 0.3 * q, arm: { L: 172 - 8 * q, R: 165 - 32 * q } }; };
    case 'sqL': return () => { const q = sin2(T(), 5); return { stance: 'L', squat: q * 0.9, valgus: 6 * q, pelvisDrop: 2 * q, lean: 2 * q }; };
    case 'sqR': return () => { const q = sin2(T(), 5); return { stance: 'R', squat: q * 0.75, valgus: 13 * q, pelvisDrop: 6 * q, lean: -5 * q }; };
    default: return () => ({});
  }
}
function simBoardFor(id) {
  if (!board?.simulated) return;
  const K = TESTS.find((t) => t.id === id);
  board.scale = K.simScale ?? 1;
  board.phase = K.stance === 'L' ? 'liftR' : K.stance === 'R' ? 'liftL' : K.arms || K.kind === 'squat2' ? 'follow' : 'stand';
}
async function startSim() {
  if (running) return;
  simulated = true; stopCamera(); exam = newExam(); exam.simulated = true;
  $('camState').textContent = 'Persona simulata'; simPose = () => ({ dx: Math.sin(performance.now() / 900) * 0.002 });
  await board?.close?.(); board = new SimBoard(); bindBoard(board); await board.request(); tared = true; board.phase = 'stand';
  $('boardInfo').textContent = 'Pedana simulata: i dati vengono da una persona virtuale.';
  if (!$('person').value) $('person').value = 'Persona di prova';
  boardState(); renderTests(); msg('Modalità simulata: avvia il percorso per vedere come funziona.');
}

/* ---------- registrazione di una prova ---------- */
async function countdown(n, big, small) { for (let i = n; i > 0; i--) { if (stopFlag) return false; overlay(String(i), small ? `${big}. ${small}` : big); if (i <= 3) beep(660, 90); await sleep(1000 / SPEED); } return !stopFlag; }
async function runTest(K) {
  const useCam = cameraReady(), useBoard = !!board?.connected;
  if (useBoard && weightNow() < 15 && !board.simulated) { overlay('Sali sulla pedana', 'Piedi centrati, braccia lungo i fianchi'); for (let i = 0; i < 40 && weightNow() < 15; i++) { if (stopFlag) return null; await sleep(250); } if (weightNow() < 15) { msg('La persona non è sulla pedana: prova saltata.', true); return null; } }
  if (simulated) { simPose = () => ({}); simBoardFor('eo'); }
  say(K.voice); overlay(K.name, K.cue);
  await sleep((simulated ? 1200 : 3500) / SPEED); if (stopFlag) return null;
  if (!(await countdown(K.closed ? 5 : 3, K.name, K.closed ? 'Al segnale chiudi gli occhi' : K.cue))) return null;
  if (K.closed) say('Chiudi gli occhi');
  beep(1100, 260);
  if (simulated) { simPose = simScript(K.id); simBoardFor(K.id); }
  const frames = [], lmKeep = [], t0 = performance.now(), dur = (K.dur * 1000) / SPEED; capture = useBoard ? [] : null;
  while (performance.now() - t0 < dur) {
    if (stopFlag) { capture = null; return null; }
    await frame();
    const L = useCam ? detect() : null;
    if (L) { const m = frameMeasures(toPoints(L, aspect)); if (m) { m.t = performance.now() - t0; frames.push(m); if (K.id === 'eo' && frames.length % 3 === 0) lmKeep.push(L); } }
    if (simulated && board?.simulated && K.kind === 'squat2') { const p = simPose(); board.follow = { x: -(p.shift ?? 0) * 60, y: -(p.squat ?? 0) * 12 }; }
    if (simulated && board?.simulated && K.arms) { const p = simPose(), a = Math.max(p.arm?.L ?? 0, p.arm?.R ?? 0) / 170; board.follow = { x: (p.arm?.R && !p.arm?.L ? 1 : p.arm?.L && !p.arm?.R ? -1 : 0.3) * 9 * a + 6, y: 20 * a - 5 }; }
    const left = Math.ceil((dur - (performance.now() - t0)) / 1000);
    overlay(String(left), K.name); $('ov').classList.add('clear');
  }
  $('ov').classList.remove('clear');
  let samples = capture ?? []; capture = null;
  // su un piede si scarta il primo secondo e mezzo: è il passaggio dall'appoggio su due piedi a uno
  if (K.kind === 'single') { const cut = 1500 / SPEED; samples = samples.filter((s) => s.t - t0 >= cut); frames.splice(0, frames.findIndex((f) => f.t >= cut)); }
  beep(800, 400); if (K.closed) say('Riapri gli occhi');
  if (simulated) { simPose = () => ({}); simBoardFor('eo'); }
  // analisi
  const res = { at: Date.now(), cam: null, board: null };
  const base = exam.tests.eo?.cam ?? null;
  if (frames.length >= 10) {
    const h = Number($('height').value) || null;
    res.cam = K.kind === 'static' ? analyzeStanding(frames, { heightCm: h })
      : K.kind === 'arms' ? analyzeArms(frames, K.arms, base)
      : K.kind === 'single' ? analyzeSingle(frames, K.stance, base)
      : K.kind === 'squat2' ? analyzeSquat2(frames, base, !!K.overhead)
      : analyzeSquat1(frames, K.stance, base);
    if (K.id === 'eo' && lmKeep.length) { res.pose = averagePose(lmKeep); res.aspect = aspect; }
  }
  if (samples.length > 50) {
    const m = analyzeTrial(samples, { placement: placement(), singleLeg: !!K.stance });
    if (m) { const { raw, ...keep } = m; res.board = keep; if (K.kind !== 'static' && K.kind !== 'single') res.board.shift = copShift(m.series); }
  }
  if (!res.cam && !res.board) { msg(`${K.name}: dati insufficienti, prova non salvata.`, true); return null; }
  return res;
}
function averagePose(list) {
  return list[0].map((_, i) => ({ x: +med(list.map((L) => L[i].x)).toFixed(4), y: +med(list.map((L) => L[i].y)).toFixed(4), visibility: +med(list.map((L) => L[i].visibility ?? 1)).toFixed(2) }));
}
async function runPath(ids = null) {
  if (running) return;
  const list = ids ?? TESTS.filter((t) => ls.get(`vc_pick_${t.id}`, '1') === '1').map((t) => t.id);
  if (!list.length) { msg('Scegli almeno una prova.', true); return; }
  if (board?.connected && !tared) msg('La pedana non è stata azzerata: i chili e i carichi possono essere imprecisi.', true); else msg('');
  running = true; stopFlag = false; refresh();
  for (const id of list) {
    const K = TESTS.find((t) => t.id === id);
    const r = await runTest(K);
    if (stopFlag) break;
    if (r) { exam.tests[id] = r; renderTests(); running = true; refresh(); }
    if (list.length > 1 && id !== list.at(-1)) { overlay('Riposo', 'Tra poco la prova successiva'); say('Riposo'); await sleep((simulated ? 1500 : 4000) / SPEED); }
  }
  hideOverlay(); running = false; stopFlag = false;
  if (simulated) { simPose = () => ({ dx: Math.sin(performance.now() / 900) * 0.002 }); simBoardFor('eo'); }
  if (Object.keys(exam.tests).length) msg('Prove registrate. Puoi ripeterne una o salvare il referto.');
  refresh();
}

/* ---------- salvataggio ---------- */
async function save() {
  const cl = window.LAB?.client?.() ?? {};
  Object.assign(exam, {
    person: $('person').value.trim(), birth: $('birth').value || cl.birth || '', height: $('height').value || cl.height || '', note: $('note').value.trim(),
    placement: placement(), rotated, tared, createdAt: exam.createdAt, simulated: exam.simulated || simulated,
  });
  try { await saveExam(exam); } catch (e) { msg(`Non salvato: ${e.message}`, true); return; }
  const id = exam.id; exam = newExam(); exam.simulated = simulated; renderTests(); msg('');
  location.hash = `#report/${id}`;
}

/* ---------- comandi ---------- */
$('camBtn').onclick = () => (stream ? (stopCamera(), refresh()) : cameraOn());
$('camSel').onchange = () => { if (stream) cameraOn(); };
$('camRot').value = String(rot); $('camFlip').checked = flip;
$('camRot').onchange = () => { rot = Number($('camRot').value) || 0; ls.set('vc_rot_cam', String(rot)); setAspect(); lastPose = null; };
$('camFlip').onchange = () => { flip = $('camFlip').checked; ls.set('vc_flip', flip ? '1' : '0'); lastPose = null; };
$('boardBtn').onclick = () => { simulated = false; connectBoard(); };
$('tareBtn').onclick = () => tare();
$('rotBtn').onclick = () => { rotated = !rotated; ls.set('vc_rot', rotated ? '1' : '0'); $('rotBtn').setAttribute('aria-pressed', String(rotated)); tared = false; boardState(); $('boardInfo').textContent = 'Verso cambiato: azzera di nuovo a pedana vuota.'; };
$('simBtn').onclick = () => startSim();
$('runBtn').onclick = () => runPath();
$('stopBtn').onclick = () => { stopFlag = true; say(''); hideOverlay(); };
$('saveBtn').onclick = () => save();
$('fullBtn').onclick = () => { const a = $('vcCenter'); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else a.requestFullscreen?.().catch(() => {}); };
document.addEventListener('fullscreenchange', () => { const on = !!document.fullscreenElement; $('fullBtn').textContent = on ? 'Esci da schermo intero' : 'Schermo intero'; $('fullBtn').setAttribute('aria-pressed', String(on)); });
for (const id of ['stance', 'foot']) $(id).addEventListener('change', () => ls.set(`vc_${id}`, $(id).value));
$('stance').value = ls.get('vc_stance', '20'); $('foot').value = ls.get('vc_foot', '26');

async function route() {
  const [page, a, b] = (location.hash.slice(1) || 'home').split('/');
  const pages = ['home', 'report', 'archivio', 'guida'];
  for (const id of pages) $(id).hidden = id !== page;
  document.querySelectorAll('.subnav a').forEach((x) => x.toggleAttribute('aria-current', x.getAttribute('href') === `#${page}`));
  if (page === 'report') await renderReport($('report'), a, b);
  if (page === 'archivio') await renderArchive($('archivio'));
  if (!pages.includes(page)) location.hash = '#home';
}
addEventListener('hashchange', route);
addEventListener('beforeunload', () => { stopCamera(); });
window.LAB?.attach?.({ name: 'person', birth: 'birth', height: 'height', datalist: 'people', busy: () => running });
navigator.mediaDevices?.addEventListener?.('devicechange', listCams);
listCams(); renderTests(); route();
