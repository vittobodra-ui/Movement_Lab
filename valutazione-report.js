// Valutazione completa: prove, archivio, valori di riferimento e referto stampabile.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (v, d = 0) => (v == null || !Number.isFinite(v) ? '–' : (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d }));
const fmtDate = (t) => new Date(t).toLocaleString('it-IT', { dateStyle: 'long', timeStyle: 'short' });
const normName = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('it');
const abs = Math.abs;

/* ---------- prove ---------- */
export const TESTS = [
  { id: 'eo', group: 'Postura in piedi', name: 'In piedi, occhi aperti', hint: '30 s, fermo, sguardo davanti', dur: 30, kind: 'static', voice: 'In piedi, fermo, guarda davanti a te', cue: 'Fermo, braccia lungo i fianchi, sguardo davanti' },
  { id: 'ec', group: 'Postura in piedi', name: 'In piedi, occhi chiusi', hint: '30 s, avviso a voce', dur: 30, kind: 'static', closed: true, simScale: 1.6, voice: 'Ora la stessa prova a occhi chiusi', cue: 'Fermo, braccia lungo i fianchi' },
  { id: 'abd', group: 'Arti superiori', name: 'Braccia di lato fino in alto', hint: '3 volte, lentamente', dur: 15, kind: 'arms', arms: 'both', voice: 'Alza le braccia di lato fino in alto e riabbassale, lentamente, tre volte', cue: 'Braccia di lato fino in alto, 3 volte, lentamente' },
  { id: 'armL', group: 'Arti superiori', name: 'Solo braccio sinistro', hint: '3 volte, lentamente', dur: 15, kind: 'arms', arms: 'L', voice: 'Solo il braccio sinistro, di lato fino in alto, tre volte', cue: 'Braccio sinistro di lato fino in alto, 3 volte' },
  { id: 'armR', group: 'Arti superiori', name: 'Solo braccio destro', hint: '3 volte, lentamente', dur: 15, kind: 'arms', arms: 'R', voice: 'Solo il braccio destro, di lato fino in alto, tre volte', cue: 'Braccio destro di lato fino in alto, 3 volte' },
  { id: 'sq2', group: 'Squat', name: 'Squat', hint: '5 volte, piedi alla larghezza delle spalle, braccia avanti', dur: 25, kind: 'squat2', simScale: 2, voice: 'Squat: scendi e risali cinque volte, lentamente, braccia in avanti', cue: 'Scendi e risali 5 volte, lentamente' },
  { id: 'ohs', group: 'Squat', name: 'Overhead squat', hint: '5 volte, braccia tese sopra la testa', dur: 25, kind: 'squat2', overhead: true, simScale: 2, voice: 'Braccia tese sopra la testa. Scendi e risali cinque volte, lentamente, senza far cadere le braccia', cue: 'Braccia sopra la testa: scendi e risali 5 volte' },
  { id: 'slL', group: 'Monopodalico', name: 'Equilibrio sul piede sinistro', hint: '20 s, mani sui fianchi', dur: 20, kind: 'single', stance: 'L', simScale: 2.4, voice: 'Mani sui fianchi. Alza il piede destro e resta sul sinistro', cue: 'Mani sui fianchi, resta sul piede sinistro' },
  { id: 'slR', group: 'Monopodalico', name: 'Equilibrio sul piede destro', hint: '20 s, mani sui fianchi', dur: 20, kind: 'single', stance: 'R', simScale: 2.4, voice: 'Mani sui fianchi. Alza il piede sinistro e resta sul destro', cue: 'Mani sui fianchi, resta sul piede destro' },
  { id: 'sqL', group: 'Monopodalico', name: 'Squat su una gamba, sinistra', hint: '3 volte, lentamente', dur: 15, kind: 'squat1', stance: 'L', simScale: 3, voice: 'Sul piede sinistro, scendi piegando il ginocchio e risali, tre volte, lentamente', cue: 'Sul piede sinistro: scendi e risali, 3 volte' },
  { id: 'sqR', group: 'Monopodalico', name: 'Squat su una gamba, destra', hint: '3 volte, lentamente', dur: 15, kind: 'squat1', stance: 'R', simScale: 3, voice: 'Sul piede destro, scendi piegando il ginocchio e risali, tre volte, lentamente', cue: 'Sul piede destro: scendi e risali, 3 volte' },
];
const T = Object.fromEntries(TESTS.map((t) => [t.id, t]));

/* ---------- archivio ---------- */
const DB = 'valutazione-completa', STORE = 'sessions';
function openDb() { return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function tx(mode, fn) { const db = await openDb(); return new Promise((res, rej) => { const t = db.transaction(STORE, mode), q = fn(t.objectStore(STORE)); t.oncomplete = () => { db.close(); res(q?.result); }; t.onerror = t.onabort = () => { db.close(); rej(t.error); }; }); }
export const saveExam = (d) => tx('readwrite', (o) => o.put(d));
export const getExam = (id) => tx('readonly', (o) => o.get(Number(id)));
export const deleteExam = (id) => tx('readwrite', (o) => o.delete(Number(id)));
export const allExams = async () => ((await tx('readonly', (o) => o.getAll())) ?? []).sort((a, b) => b.createdAt - a.createdAt);

/* ---------- parole ---------- */
const side = (v, pos, neg) => (v > 0 ? pos : neg);
const tiltWord = (v) => (abs(v) < 0.5 ? 'in asse' : `${fmt(abs(v), 1)}° più alta a ${side(v, 'sinistra', 'destra')}`);
const leanWord = (v) => (abs(v) < 0.5 ? 'in asse' : `${fmt(abs(v), 1)}° verso ${side(v, 'sinistra', 'destra')}`);
const kneeWord = (v) => (v == null ? '–' : abs(v) < 2 ? 'in asse' : `${fmt(abs(v), 1)}° ${v > 0 ? 'verso l’interno' : 'verso l’esterno'}`);

// Breve riassunto mostrato nell'elenco delle prove
export function testSummary(id, r) {
  const k = T[id]?.kind, C = r.cam, B = r.board, bits = [];
  if (k === 'static') {
    if (B?.loads) bits.push(`S ${fmt(B.loads.left)}% · D ${fmt(B.loads.right)}%`);
    if (B) bits.push(`area ${fmt(B.area)} mm²`);
    if (C) bits.push(`spalle ${tiltWord(C.shoulders)}`);
  } else if (k === 'arms') {
    for (const s of Object.keys(C?.arms ?? {})) bits.push(`${s === 'L' ? 'sin' : 'des'} ${fmt(C.arms[s].max)}°`);
    if (B?.shift) bits.push(`carico ${fmt(abs(B.shift.ml))} mm ${side(B.shift.ml, 'a destra', 'a sinistra')}`);
  } else if (k === 'single') {
    if (B) bits.push(`area ${fmt(B.area)} mm²`);
    if (C?.pelvisDrop != null) bits.push(`bacino ${fmt(C.pelvisDrop, 1)}°`);
    if (C) bits.push(`${C.touchdowns} ${C.touchdowns === 1 ? 'appoggio' : 'appoggi'} del piede`);
  } else if (k === 'squat2') {
    if (C) bits.push(`ginocchia S ${fmt(C.valgusL)}° · D ${fmt(C.valgusR)}°`, `${C.reps} ripetizioni`);
    if (C?.armDropL != null) bits.push(`braccia giù S ${fmt(C.armDropL)}° · D ${fmt(C.armDropR)}°`);
    if (B?.loads) bits.push(`carico S ${fmt(B.loads.left)}%`);
  } else if (k === 'squat1') {
    if (C?.valgus != null) bits.push(`ginocchio ${kneeWord(C.valgus)}`);
    if (C) bits.push(`${C.reps} ripetizioni`);
    if (B) bits.push(`oscillazione ${fmt(B.rangeX)} mm`);
  }
  return `<span>${esc(bits.join(' · ') || 'registrata')}</span>`;
}

/* ---------- valori di riferimento ---------- */
// Soglie indicative per segnalare un valore da guardare meglio. Non sono diagnosi.
const LIM = { head: 3, shoulders: 2, pelvis: 2, trunk: 2, plumbCm: 2, knee: 8, loadAsym: 5, rearMin: 40, rearMax: 65, romberg: 2, armMin: 160, armAsym: 10, armLean: 5, shrug: 8, slArea: 1.5, sq2Valgus: 8, sq2KneeAsym: 6, sq2Shift: 12, sq2Lean: 4, sq2Pelvis: 3, sq2Load: 7, ohsArm: 15, slDrop: 5, slLean: 5, sqValgus: 10, sqDrop: 5, sqLean: 7, asym: 1.5 };
export function findings(d) {
  const t = d.tests, out = [];
  const add = (level, text) => out.push({ level, text });
  const E = t.eo?.cam, Eb = t.eo?.board, Cb = t.ec?.board;
  if (E) {
    if (abs(E.head ?? 0) > LIM.head) add('warn', `Testa inclinata: ${tiltWord(E.head).replace('più alta', 'orecchio più alto')}.`);
    if (abs(E.shoulders) > LIM.shoulders) add('warn', `Spalle non allineate: ${tiltWord(E.shoulders)}.`);
    if (abs(E.pelvis) > LIM.pelvis) add('warn', `Bacino non allineato: ${tiltWord(E.pelvis)}.`);
    if (abs(E.trunk) > LIM.trunk) add('warn', `Busto inclinato ${leanWord(E.trunk)}.`);
    if (E.plumbCm != null && abs(E.plumbCm) > LIM.plumbCm) add('warn', `Spalle spostate di ${fmt(abs(E.plumbCm), 1)} cm verso ${side(E.plumbCm, 'sinistra', 'destra')} rispetto al centro dei piedi.`);
    for (const s of ['L', 'R']) { const v = E[`knee${s}`]; if (v != null && abs(v) > LIM.knee) add('warn', `Ginocchio ${s === 'L' ? 'sinistro' : 'destro'} ${kneeWord(v)} da fermo.`); }
  }
  if (Eb?.loads) {
    if (abs(Eb.loads.left - 50) > LIM.loadAsym) add('warn', `Carico non simmetrico: ${fmt(Eb.loads.left)}% a sinistra e ${fmt(Eb.loads.right)}% a destra.`);
    if (Eb.loads.rear < LIM.rearMin) add('info', `Peso spostato in avanti: retropiede ${fmt(Eb.loads.rear)}%.`);
    if (Eb.loads.rear > LIM.rearMax) add('info', `Peso spostato indietro: retropiede ${fmt(Eb.loads.rear)}%.`);
  }
  if (Eb && Cb) { const q = Cb.area / Eb.area; if (q > LIM.romberg) add('warn', `Con gli occhi chiusi l’area di oscillazione è ${fmt(q, 1)} volte quella a occhi aperti: la vista conta molto per l’equilibrio.`); }
  // braccia
  const arm = {};
  for (const id of ['abd', 'armL', 'armR']) for (const [s, v] of Object.entries(t[id]?.cam?.arms ?? {})) { arm[s] = Math.max(arm[s] ?? 0, v.max ?? 0); }
  for (const s of ['L', 'R']) if (arm[s] && arm[s] < LIM.armMin) add('warn', `Elevazione del braccio ${s === 'L' ? 'sinistro' : 'destro'} limitata: ${fmt(arm[s])}°.`);
  if (arm.L && arm.R && abs(arm.L - arm.R) > LIM.armAsym) add('warn', `Differenza di ${fmt(abs(arm.L - arm.R))}° tra le braccia, a favore del ${arm.L > arm.R ? 'sinistro' : 'destro'}.`);
  for (const id of ['armL', 'armR', 'abd']) for (const [s, v] of Object.entries(t[id]?.cam?.arms ?? {})) {
    if (id === 'abd' && s === 'R' && t.armR) continue; if (id === 'abd' && s === 'L' && t.armL) continue;
    if (v.trunkLean != null && abs(v.trunkLean) > LIM.armLean) add('warn', `Alzando il braccio ${s === 'L' ? 'sinistro' : 'destro'} il busto si inclina ${leanWord(v.trunkLean)}: compenso.`);
    if (v.shrug != null && v.shrug > LIM.shrug) add('info', `Alzando il braccio ${s === 'L' ? 'sinistro' : 'destro'} la spalla sale (${fmt(v.shrug)}% della larghezza delle spalle).`);
  }
  // un piede
  // squat a due gambe
  for (const [id, n] of [['sq2', 'Squat'], ['ohs', 'Overhead squat']]) {
    const C = t[id]?.cam, Bd = t[id]?.board; if (!C && !Bd) continue;
    for (const [s, w] of [['L', 'sinistro'], ['R', 'destro']]) { const v = C?.[`valgus${s}`]; if (v != null && v > LIM.sq2Valgus) add('warn', `${n}: il ginocchio ${w} va verso l’interno di ${fmt(v)}°.`); }
    if (C?.valgusL != null && C?.valgusR != null && abs(C.valgusL - C.valgusR) > LIM.sq2KneeAsym) add('info', `${n}: ginocchia asimmetriche, più verso l’interno a ${C.valgusL > C.valgusR ? 'sinistra' : 'destra'}.`);
    if (C?.hipShift != null && abs(C.hipShift) > LIM.sq2Shift) add('warn', `${n}: scendendo il bacino si sposta verso ${side(C.hipShift, 'sinistra', 'destra')} (${fmt(abs(C.hipShift))}% della larghezza delle spalle).`);
    if (C?.trunk != null && abs(C.trunk) > LIM.sq2Lean) add('info', `${n}: il busto si inclina ${leanWord(C.trunk)} in basso.`);
    if (C?.pelvis != null && abs(C.pelvis) > LIM.sq2Pelvis) add('info', `${n}: in basso il bacino è ${tiltWord(C.pelvis)}.`);
    if (Bd?.loads && abs(Bd.loads.left - 50) > LIM.sq2Load) add('warn', `${n}: carico ${fmt(Bd.loads.left)}% a sinistra e ${fmt(Bd.loads.right)}% a destra durante il movimento.`);
    if (id === 'ohs') for (const [s, w] of [['L', 'sinistro'], ['R', 'destro']]) { const v = C?.[`armDrop${s}`]; if (v != null && v > LIM.ohsArm) add('warn', `Overhead squat: il braccio ${w} scende di ${fmt(v)}° in basso (mobilità di spalle o dorsale).`); }
  }
  const sL = t.slL, sR = t.slR;
  if (sL?.board && sR?.board) { const q = Math.max(sL.board.area, sR.board.area) / Math.min(sL.board.area, sR.board.area); if (q > LIM.slArea) add('warn', `Su un piede l’equilibrio è meno stabile a ${sL.board.area > sR.board.area ? 'sinistra' : 'destra'}: area ${fmt(q, 1)} volte quella dell’altro lato.`); }
  for (const [id, n] of [['slL', 'sinistro'], ['slR', 'destro']]) {
    const C = t[id]?.cam; if (!C) continue;
    if (C.pelvisDrop != null && C.pelvisDrop > LIM.slDrop) add('warn', `In appoggio sul ${n} il bacino scende dal lato sollevato di ${fmt(C.pelvisDrop, 1)}°: controlla i glutei (medio) del lato ${n}.`);
    if (C.trunkLean != null && abs(C.trunkLean) > LIM.slLean) add('info', `In appoggio sul ${n} il busto si inclina di ${fmt(abs(C.trunkLean), 1)}° ${C.trunkLean > 0 ? 'verso l’appoggio' : 'verso il lato libero'}.`);
    if (C.touchdowns > 0) add('warn', `In appoggio sul ${n}: ${C.touchdowns} ${C.touchdowns === 1 ? 'volta' : 'volte'} il piede libero ha toccato terra.`);
  }
  for (const [id, n] of [['sqL', 'sinistra'], ['sqR', 'destra']]) {
    const C = t[id]?.cam; if (!C) continue;
    if (C.valgus != null && C.valgus > LIM.sqValgus) add('warn', `Squat su una gamba, ${n}: il ginocchio va verso l’interno di ${fmt(C.valgus)}°.`);
    if (C.pelvisDrop != null && C.pelvisDrop > LIM.sqDrop) add('warn', `Squat su una gamba, ${n}: il bacino scende dal lato libero di ${fmt(C.pelvisDrop, 1)}°.`);
    if (C.trunkLean != null && abs(C.trunkLean) > LIM.sqLean) add('info', `Squat su una gamba, ${n}: il busto si inclina di ${fmt(abs(C.trunkLean), 1)}°.`);
  }
  const qL = t.sqL?.cam, qR = t.sqR?.cam;
  if (qL?.depth && qR?.depth && Math.max(qL.depth, qR.depth) / Math.min(qL.depth, qR.depth) > LIM.asym) add('info', `Squat su una gamba più profondo a ${qL.depth > qR.depth ? 'sinistra' : 'destra'}.`);
  return out;
}

/* ---------- figure ---------- */
const COLS = { L: '#2f5fd0', R: '#d0692f', ink: '#10243a', mute: '#8796a8', line: '#c9d3dd', gold: '#c78a00' };
// Postura media a occhi aperti, vista da davanti (sinistra della persona a destra nel disegno, come la vede chi valuta)
function postureFigure(d) {
  const P = d.tests.eo?.pose, C = d.tests.eo?.cam;
  if (!P) return '';
  const ar = d.tests.eo?.aspect ?? 16 / 9, pts = P.map((p) => ({ x: p.x * ar, y: p.y }));
  const ys = [0, 27, 28].map((i) => pts[i].y), xs = pts.filter((_, i) => [11, 12, 23, 24, 27, 28, 0].includes(i)).map((p) => p.x);
  const top = Math.min(...ys) - 0.08, bot = Math.max(...ys) + 0.05, cx = (Math.min(...xs) + Math.max(...xs)) / 2, h = bot - top;
  const W = 300, H = 440, s = H / h, X = (x) => W / 2 + (x - cx) * s, Y = (y) => (y - top) * s;
  const line = (a, b, col, w = 5) => `<line x1="${X(pts[a].x).toFixed(1)}" y1="${Y(pts[a].y).toFixed(1)}" x2="${X(pts[b].x).toFixed(1)}" y2="${Y(pts[b].y).toFixed(1)}" stroke="${col}" stroke-width="${w}" stroke-linecap="round"/>`;
  const ank = { x: (pts[27].x + pts[28].x) / 2 };
  let g = `<line x1="${X(ank.x)}" y1="4" x2="${X(ank.x)}" y2="${H - 4}" stroke="${COLS.gold}" stroke-dasharray="6 6" stroke-width="1.5"/>`;
  for (const [a, b] of [[11, 23], [12, 24], [11, 12], [23, 24]]) g += line(a, b, COLS.ink, 4);
  for (const [a, b] of [[11, 13], [13, 15], [23, 25], [25, 27]]) g += line(a, b, COLS.L);
  for (const [a, b] of [[12, 14], [14, 16], [24, 26], [26, 28]]) g += line(a, b, COLS.R);
  g += `<circle cx="${X(pts[0].x)}" cy="${Y(pts[0].y)}" r="${0.05 * s}" fill="none" stroke="${COLS.ink}" stroke-width="3"/>`;
  // linee orizzontali con l'inclinazione misurata
  const lab = (a, b, v, name) => {
    const y = (Y(pts[a].y) + Y(pts[b].y)) / 2, x1 = Math.max(X(pts[a].x), X(pts[b].x)) + 14;
    return `<line x1="${X(pts[b].x) - 30}" y1="${Y(pts[b].y)}" x2="${X(pts[a].x) + 30}" y2="${Y(pts[a].y)}" stroke="${COLS.mute}" stroke-width="1"/>` +
      `<text x="${Math.min(W - 4, x1 + 20)}" y="${y + 4}" text-anchor="end" font-size="11" fill="${abs(v) > (LIM[name] ?? 2) ? '#b3261e' : COLS.mute}">${fmt(v, 1)}°</text>`;
  };
  if (C?.shoulders != null) g += lab(11, 12, C.shoulders, 'shoulders');
  if (C?.pelvis != null) g += lab(23, 24, C.pelvis, 'pelvis');
  if (C?.head != null && P[7] && P[8]) g += lab(7, 8, C.head, 'head');
  g += `<text x="12" y="${H - 10}" font-size="13" font-weight="700" fill="${COLS.R}">D</text><text x="${W - 12}" y="${H - 10}" text-anchor="end" font-size="13" font-weight="700" fill="${COLS.L}">S</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" class="vc-fig" role="img" aria-label="Postura media in piedi vista da davanti, con linea a piombo">${g}</svg>`;
}
// Tracce del centro di pressione sulla pedana
// center: ogni traccia centrata sulla propria media (su un piede i due appoggi sono lontani tra loro)
function swayFigure(d, ids, cap, center = false) {
  let tr = ids.map((id) => ({ id, m: d.tests[id]?.board })).filter((x) => x.m?.series);
  if (center) tr = tr.map((x) => ({ id: x.id, m: { ...x.m, series: { ...x.m.series, x: x.m.series.x.map((v) => v - x.m.meanX), y: x.m.series.y.map((v) => v - x.m.meanY) }, meanX: 0, meanY: 0 } }));
  if (!tr.length) return '';
  const all = tr.flatMap((x) => x.m.series.x.map((v, i) => [v, x.m.series.y[i]]));
  const mx = all.reduce((p, q) => p + q[0], 0) / all.length, my = all.reduce((p, q) => p + q[1], 0) / all.length;
  const R = Math.max(20, ...all.map(([x, y]) => Math.max(abs(x - mx), abs(y - my)))) * 1.1;
  const W = 300, s = W / 2 / R, X = (x) => W / 2 + (x - mx) * s, Y = (y) => W / 2 - (y - my) * s;
  const col = ['#2f5fd0', '#0f9d8a', '#d0692f', '#7a4fd3'];
  let g = `<line x1="0" y1="${W / 2}" x2="${W}" y2="${W / 2}" stroke="${COLS.line}"/><line x1="${W / 2}" y1="0" x2="${W / 2}" y2="${W}" stroke="${COLS.line}"/>`;
  tr.forEach((x, k) => {
    const S = x.m.series; g += `<polyline fill="none" stroke="${col[k]}" stroke-width="1.3" opacity=".85" points="${S.x.map((v, i) => `${X(v).toFixed(1)},${Y(S.y[i]).toFixed(1)}`).join(' ')}"/>`;
    const e = x.m.ellipse; if (e) g += `<ellipse cx="${X(x.m.meanX)}" cy="${Y(x.m.meanY)}" rx="${e.a * s}" ry="${e.b * s}" transform="rotate(${(-e.angle * 180) / Math.PI} ${X(x.m.meanX)} ${Y(x.m.meanY)})" fill="none" stroke="${col[k]}" stroke-width="2"/>`;
  });
  const legend = tr.map((x, k) => `<span><i style="background:${col[k]}"></i>${esc(T[x.id].name)}</span>`).join('');
  g += `<text x="4" y="${W / 2 - 4}" font-size="10" fill="${COLS.mute}">S</text><text x="${W - 4}" y="${W / 2 - 4}" font-size="10" text-anchor="end" fill="${COLS.mute}">D</text><text x="${W / 2 + 4}" y="11" font-size="10" fill="${COLS.mute}">avanti</text>`;
  return `<figure class="vc-figbox"><svg viewBox="0 0 ${W} ${W}" class="vc-fig sq" role="img" aria-label="${esc(cap)}">${g}</svg><figcaption><div class="vc-leg">${legend}</div>${esc(cap)} Scala: ${fmt(R * 2)} mm di lato.</figcaption></figure>`;
}
// Barre sinistra/destra per una misura
function bars(rows, unit, max) {
  return `<div class="vc-bars">${rows.map(([name, L, R, ref]) => `<div class="vc-bar"><span class="n">${esc(name)}</span>
    <span class="b"><i class="l" style="width:${Math.min(100, ((L ?? 0) / max) * 100)}%"></i>${ref ? `<em style="left:${(ref / max) * 100}%"></em>` : ''}</span><span class="v">S ${fmt(L)}${unit}</span>
    <span class="b"><i class="r" style="width:${Math.min(100, ((R ?? 0) / max) * 100)}%"></i>${ref ? `<em style="left:${(ref / max) * 100}%"></em>` : ''}</span><span class="v">D ${fmt(R)}${unit}</span></div>`).join('')}</div>`;
}

/* ---------- referto ---------- */
const row = (label, v, prev, flag = false, hint = '') => `<tr class="${flag ? 'flag' : ''}"><th scope="row">${esc(label)}${hint ? `<br><small>${esc(hint)}</small>` : ''}</th><td class="n">${v}</td>${prev !== undefined ? `<td class="n prev">${prev}</td>` : ''}</tr>`;
function tableOf(rows, prevDate) {
  return `<table class="metrics vc-table"><thead><tr><th>Misura</th><th class="n">Oggi</th>${prevDate ? `<th class="n prev">${esc(prevDate)}</th>` : ''}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}
export async function renderReport(root, id, cmpId = null) {
  const d = await getExam(id);
  if (!d) { root.innerHTML = '<p class="empty">Valutazione non trovata.</p>'; return; }
  const all = (await allExams()).filter((x) => x.id !== d.id && normName(x.person) === normName(d.person) && x.createdAt < d.createdAt && (!x.simulated || d.simulated));
  const P = cmpId ? all.find((x) => String(x.id) === String(cmpId)) ?? null : all[0] ?? null;
  const pd = P ? new Date(P.createdAt).toLocaleDateString('it-IT') : null;
  const pv = (fn) => (P ? (() => { try { return fn(P.tests) ?? '–'; } catch { return '–'; } })() : undefined);
  const t = d.tests, fs = findings(d);
  const E = t.eo?.cam, Eb = t.eo?.board, Cb = t.ec?.board;
  const sec = [];
  // postura
  if (t.eo || t.ec) {
    const rows = [];
    if (E) {
      rows.push(row('Testa', tiltWord(E.head ?? 0), pv((q) => tiltWord(q.eo.cam.head ?? 0)), abs(E.head ?? 0) > LIM.head, 'linea delle orecchie'));
      rows.push(row('Spalle', tiltWord(E.shoulders), pv((q) => tiltWord(q.eo.cam.shoulders)), abs(E.shoulders) > LIM.shoulders));
      rows.push(row('Bacino', tiltWord(E.pelvis), pv((q) => tiltWord(q.eo.cam.pelvis)), abs(E.pelvis) > LIM.pelvis, 'stimato dalle anche'));
      rows.push(row('Busto', leanWord(E.trunk), pv((q) => leanWord(q.eo.cam.trunk)), abs(E.trunk) > LIM.trunk, 'dal centro del bacino al centro delle spalle'));
      if (E.plumbCm != null) rows.push(row('Spalle rispetto ai piedi', `${fmt(abs(E.plumbCm), 1)} cm ${abs(E.plumbCm) < 0.3 ? '' : side(E.plumbCm, 'a sinistra', 'a destra')}`, pv((q) => (q.eo.cam.plumbCm != null ? `${fmt(abs(q.eo.cam.plumbCm), 1)} cm` : '–')), abs(E.plumbCm) > LIM.plumbCm, 'linea a piombo dal centro dei piedi'));
      rows.push(row('Ginocchio sinistro', kneeWord(E.kneeL), pv((q) => kneeWord(q.eo.cam.kneeL)), abs(E.kneeL ?? 0) > LIM.knee));
      rows.push(row('Ginocchio destro', kneeWord(E.kneeR), pv((q) => kneeWord(q.eo.cam.kneeR)), abs(E.kneeR ?? 0) > LIM.knee));
    }
    if (Eb) {
      if (Eb.loads) {
        rows.push(row('Carico sinistra / destra', `${fmt(Eb.loads.left)}% / ${fmt(Eb.loads.right)}%`, pv((q) => (q.eo.board.loads ? `${fmt(q.eo.board.loads.left)}% / ${fmt(q.eo.board.loads.right)}%` : '–')), abs(Eb.loads.left - 50) > LIM.loadAsym));
        rows.push(row('Carico avampiede / retropiede', `${fmt(Eb.loads.fore)}% / ${fmt(Eb.loads.rear)}%`, pv((q) => (q.eo.board.loads ? `${fmt(q.eo.board.loads.fore)}% / ${fmt(q.eo.board.loads.rear)}%` : '–')), Eb.loads.rear < LIM.rearMin || Eb.loads.rear > LIM.rearMax));
      }
      rows.push(row('Peso', `${fmt(Eb.weight, 1)} kg`, pv((q) => `${fmt(q.eo.board.weight, 1)} kg`)));
      rows.push(row('Oscillazione, occhi aperti', `${fmt(Eb.area)} mm² · ${fmt(Eb.velocity, 1)} mm/s`, pv((q) => `${fmt(q.eo.board.area)} mm² · ${fmt(q.eo.board.velocity, 1)} mm/s`), false, 'area dell’ellisse al 95% · velocità media'));
    }
    if (Cb) rows.push(row('Oscillazione, occhi chiusi', `${fmt(Cb.area)} mm² · ${fmt(Cb.velocity, 1)} mm/s`, pv((q) => `${fmt(q.ec.board.area)} mm² · ${fmt(q.ec.board.velocity, 1)} mm/s`)));
    if (Eb && Cb) rows.push(row('Romberg (occhi chiusi / aperti)', `area ${fmt(Cb.area / Eb.area, 2)} · velocità ${fmt(Cb.velocity / Eb.velocity, 2)}`, pv((q) => `area ${fmt(q.ec.board.area / q.eo.board.area, 2)}`), Cb.area / Eb.area > LIM.romberg));
    sec.push(`<section class="vc-sec"><h2>Postura in piedi</h2><div class="vc-grid">
      <div class="vc-figs">${postureFigure(d) ? `<figure class="vc-figbox">${postureFigure(d)}<figcaption>Postura media a occhi aperti vista da davanti. Tratteggio: linea a piombo dal centro dei piedi; in rosso le inclinazioni oltre il riferimento.</figcaption></figure>` : ''}
      ${swayFigure(d, ['eo', 'ec'], 'Centro di pressione: traccia ed ellisse al 95%.')}</div>
      <div>${tableOf(rows, pd)}</div></div></section>`);
  }
  // braccia
  if (t.abd || t.armL || t.armR) {
    const rows = [], get = (q, id, s) => q[id]?.cam?.arms?.[s];
    const bothL = get(t, 'abd', 'L'), bothR = get(t, 'abd', 'R'), oneL = get(t, 'armL', 'L'), oneR = get(t, 'armR', 'R');
    const b = [];
    if (bothL || bothR) b.push(['Entrambe le braccia', bothL?.max, bothR?.max, 180]);
    if (oneL || oneR) b.push(['Un braccio per volta', oneL?.max, oneR?.max, 180]);
    for (const [name, v, id, s] of [['Braccio sinistro', oneL ?? bothL, oneL ? 'armL' : 'abd', 'L'], ['Braccio destro', oneR ?? bothR, oneR ? 'armR' : 'abd', 'R']]) {
      if (!v) continue;
      rows.push(row(`${name}: elevazione massima`, `${fmt(v.max)}°`, pv((q) => `${fmt(get(q, id, s)?.max)}°`), v.max < LIM.armMin));
      if (v.trunkLean != null) rows.push(row(`${name}: busto a braccio alto`, leanWord(v.trunkLean), pv((q) => leanWord(get(q, id, s)?.trunkLean ?? 0)), abs(v.trunkLean) > LIM.armLean));
      if (v.shrug != null) rows.push(row(`${name}: spalla che sale`, `${fmt(Math.max(0, v.shrug))}%`, pv((q) => `${fmt(Math.max(0, get(q, id, s)?.shrug ?? 0))}%`), v.shrug > LIM.shrug, 'in % della larghezza delle spalle'));
    }
    for (const id of ['abd', 'armL', 'armR']) { const sh = t[id]?.board?.shift; if (sh) rows.push(row(`Carico durante: ${T[id].name.toLowerCase()}`, `${fmt(abs(sh.ml))} mm ${abs(sh.ml) < 1 ? '' : side(sh.ml, 'a destra', 'a sinistra')} · ${fmt(abs(sh.ap))} mm ${side(sh.ap, 'in avanti', 'indietro')}`, pv((q) => (q[id]?.board?.shift ? `${fmt(abs(q[id].board.shift.ml))} mm` : '–')), false, 'spostamento massimo del centro di pressione')); }
    sec.push(`<section class="vc-sec"><h2>Arti superiori</h2><div class="vc-grid"><div class="vc-figs"><figure class="vc-figbox">${bars(b, '°', 190)}<figcaption>Elevazione laterale massima per lato (riferimento 180°).</figcaption></figure></div><div>${tableOf(rows, pd)}</div></div></section>`);
  }
  // squat
  if (t.sq2 || t.ohs) {
    const rows = [], b = [];
    for (const [id, n] of [['sq2', 'Squat'], ['ohs', 'Overhead squat']]) {
      const C = t[id]?.cam, Bd = t[id]?.board, g = (q) => q[id]?.cam; if (!C && !Bd) continue;
      if (C) {
        rows.push(row(`${n}: profondità`, `${fmt(C.depth)}% · ${C.reps} ripetizioni`, pv((q) => `${fmt(g(q)?.depth)}%`), false, 'discesa del bacino in % della lunghezza della gamba'));
        rows.push(row(`${n}: ginocchia verso l’interno`, `S ${fmt(C.valgusL)}° · D ${fmt(C.valgusR)}°`, pv((q) => `S ${fmt(g(q)?.valgusL)}° · D ${fmt(g(q)?.valgusR)}°`), Math.max(C.valgusL ?? 0, C.valgusR ?? 0) > LIM.sq2Valgus, 'rispetto alla posizione in piedi, al punto più basso'));
        if (C.hipShift != null) rows.push(row(`${n}: spostamento del bacino`, abs(C.hipShift) < 2 ? 'in asse' : `${fmt(abs(C.hipShift))}% verso ${side(C.hipShift, 'sinistra', 'destra')}`, pv((q) => (g(q)?.hipShift != null ? `${fmt(abs(g(q).hipShift))}%` : '–')), abs(C.hipShift) > LIM.sq2Shift, 'in % della larghezza delle spalle'));
        if (C.trunk != null) rows.push(row(`${n}: busto in basso`, leanWord(C.trunk), pv((q) => leanWord(g(q)?.trunk ?? 0)), abs(C.trunk) > LIM.sq2Lean));
        if (C.pelvis != null) rows.push(row(`${n}: bacino in basso`, tiltWord(C.pelvis), pv((q) => tiltWord(g(q)?.pelvis ?? 0)), abs(C.pelvis) > LIM.sq2Pelvis));
        if (id === 'ohs' && C.armDropL != null) rows.push(row('Overhead squat: braccia che scendono', `S ${fmt(C.armDropL)}° · D ${fmt(C.armDropR)}°`, pv((q) => `S ${fmt(g(q)?.armDropL)}° · D ${fmt(g(q)?.armDropR)}°`), Math.max(C.armDropL, C.armDropR ?? 0) > LIM.ohsArm, 'da braccia in alto in piedi al punto più basso'));
        b.push([`${n}: ginocchia verso l’interno`, C.valgusL, C.valgusR, LIM.sq2Valgus]);
      }
      if (Bd?.loads) rows.push(row(`${n}: carico sinistra / destra`, `${fmt(Bd.loads.left)}% / ${fmt(Bd.loads.right)}%`, pv((q) => (q[id]?.board?.loads ? `${fmt(q[id].board.loads.left)}% / ${fmt(q[id].board.loads.right)}%` : '–')), abs(Bd.loads.left - 50) > LIM.sq2Load, 'media durante il movimento'));
      if (Bd?.shift) rows.push(row(`${n}: spostamento del carico`, `${fmt(abs(Bd.shift.ml))} mm ${abs(Bd.shift.ml) < 1 ? '' : side(Bd.shift.ml, 'a destra', 'a sinistra')} · ${fmt(abs(Bd.shift.ap))} mm ${side(Bd.shift.ap, 'in avanti', 'indietro')}`, pv((q) => (q[id]?.board?.shift ? `${fmt(abs(q[id].board.shift.ml))} mm` : '–')), false, 'massimo del centro di pressione'));
    }
    sec.push(`<section class="vc-sec"><h2>Squat e overhead squat</h2><div class="vc-grid"><div class="vc-figs">${b.length ? `<figure class="vc-figbox">${bars(b, '°', 25)}<figcaption>Ginocchia verso l’interno al punto più basso, per lato (linea: riferimento ${LIM.sq2Valgus}°).</figcaption></figure>` : ''}</div><div>${tableOf(rows, pd)}</div></div></section>`);
  }
  // un piede
  if (t.slL || t.slR || t.sqL || t.sqR) {
    const rows = [], two = (label, f, unit, d0, lim, hint) => {
      const L = f(t, 'L'), R = f(t, 'R'); if (L == null && R == null) return;
      const flagged = lim && ((L != null && L > lim) || (R != null && R > lim));
      rows.push(row(label, `S ${fmt(L, d0)}${unit} · D ${fmt(R, d0)}${unit}`, pv((q) => `S ${fmt(f(q, 'L'), d0)} · D ${fmt(f(q, 'R'), d0)}`), flagged, hint));
    };
    two('Equilibrio: area di oscillazione', (q, s) => q[`sl${s}`]?.board?.area, ' mm²', 0);
    two('Equilibrio: velocità', (q, s) => q[`sl${s}`]?.board?.velocity, ' mm/s', 1);
    two('Equilibrio: calo del bacino (lato libero)', (q, s) => q[`sl${s}`]?.cam?.pelvisDrop, '°', 1, LIM.slDrop);
    two('Equilibrio: busto verso l’appoggio', (q, s) => q[`sl${s}`]?.cam?.trunkLean, '°', 1, LIM.slLean);
    two('Equilibrio: appoggi del piede libero', (q, s) => q[`sl${s}`]?.cam?.touchdowns, '', 0, 0.5);
    two('Squat: profondità', (q, s) => q[`sq${s}`]?.cam?.depth, '%', 0, null, 'discesa del bacino in % della lunghezza della gamba');
    two('Squat: ginocchio verso l’interno', (q, s) => q[`sq${s}`]?.cam?.valgus, '°', 0, LIM.sqValgus, 'angolo sul piano frontale, al punto più basso');
    two('Squat: calo del bacino', (q, s) => q[`sq${s}`]?.cam?.pelvisDrop, '°', 1, LIM.sqDrop);
    two('Squat: inclinazione del busto', (q, s) => q[`sq${s}`]?.cam?.trunkLean, '°', 1, LIM.sqLean);
    two('Squat: oscillazione laterale sulla pedana', (q, s) => q[`sq${s}`]?.board?.rangeX, ' mm', 0);
    const fig = swayFigure(d, ['slL', 'slR'], 'Su un piede: centro di pressione a sinistra e a destra, sovrapposti sul proprio centro.', true);
    sec.push(`<section class="vc-sec"><h2>Monopodalico</h2><div class="vc-grid"><div class="vc-figs">${fig}</div><div>${tableOf(rows, pd)}</div></div></section>`);
  }
  root.innerHTML = `<article class="report">
    <header class="rep-head"><div><div class="studio-line">${esc(window.LAB?.studio?.() ?? '')}</div><h1>${esc(d.person || 'Valutazione completa')}</h1>
      <p>Valutazione completa · ${fmtDate(d.createdAt)}${d.height ? ` · ${esc(d.height)} cm` : ''}</p>${d.note ? `<p class="fine">${esc(d.note)}</p>` : ''}</div>
      <div class="rep-actions no-print">${all.length ? `<label>Confronta con <select id="cmp"><option value="">nessuna</option>${all.map((x) => `<option value="${x.id}"${P?.id === x.id ? ' selected' : ''}>${new Date(x.createdAt).toLocaleDateString('it-IT')}</option>`).join('')}</select></label>` : ''}
      <a class="btn" href="#archivio">Archivio</a><button id="print" class="primary">Stampa o salva PDF</button></div></header>
    ${d.simulated ? '<p class="sim-banner">Valutazione simulata: i dati vengono da una persona virtuale.</p>' : ''}
    <section class="vc-sec"><h2>Da segnalare</h2>${fs.length ? `<ul class="vc-find">${fs.map((f) => `<li class="${f.level}">${esc(f.text)}</li>`).join('')}</ul>` : '<p>Nessun valore oltre i riferimenti indicativi.</p>'}</section>
    ${sec.join('')}
    <section class="vc-sec"><h2>Come leggere</h2><p class="fine">Gli angoli sono misurati sull’immagine frontale e sono la mediana dei fotogrammi della prova; le misure sulla pedana derivano dal centro di pressione, filtrato a 10 Hz. Le soglie che segnalano un valore sono indicative e servono a orientare la visita, non a fare diagnosi. Per confrontare due visite servono le stesse condizioni: posizione della camera, distanza tra i piedi, calzature.${d.tared === false ? ' La pedana non era stata azzerata a vuoto: peso e carichi possono essere imprecisi.' : ''}</p></section>
  </article>`;
  root.querySelector('#print').onclick = () => print();
  const sel = root.querySelector('#cmp'); if (sel) sel.onchange = () => { location.hash = `#report/${d.id}${sel.value ? `/${sel.value}` : '/none'}`; };
  if (cmpId === 'none') root.querySelectorAll('.prev').forEach((x) => x.remove());
}

export async function renderArchive(root) {
  const list = await allExams();
  root.innerHTML = `<h1>Archivio delle valutazioni</h1>${list.length ? `<div class="tablewrap"><table class="metrics"><thead><tr><th>Persona</th><th>Data</th><th>Prove</th><th>Da segnalare</th><th></th></tr></thead><tbody>
    ${list.map((d) => `<tr><th scope="row"><a href="#report/${d.id}">${esc(d.person || 'Senza nome')}</a>${d.simulated ? ' <small>(simulata)</small>' : ''}</th><td>${fmtDate(d.createdAt)}</td><td>${Object.keys(d.tests).length}</td><td>${findings(d).filter((f) => f.level === 'warn').length}</td><td><button class="quiet" data-del="${d.id}">Elimina</button></td></tr>`).join('')}</tbody></table></div>`
    : '<p class="empty">Nessuna valutazione salvata.</p>'}<p class="fine">Le valutazioni restano solo in questo browser. Per una copia usa “Esporta tutto” nella pagina iniziale di Movement Lab.</p>`;
  root.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => { if (!confirm('Eliminare questa valutazione?')) return; await deleteExam(b.dataset.del); renderArchive(root); }; });
}
