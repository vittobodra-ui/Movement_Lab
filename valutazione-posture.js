// Valutazione completa: calcoli sulla posa vista da davanti. Modulo puro, senza pagina né camera.
// Coordinate: immagine della camera non specchiata, quindi il lato sinistro della persona sta a destra nell'immagine.
// Unità: altezza dell'immagine = 1 (x moltiplicata per il rapporto larghezza/altezza). Angoli in gradi.
const DEG = 180 / Math.PI;
export const median = (a) => { const v = a.filter(Number.isFinite).sort((p, q) => p - q); if (!v.length) return null; const m = (v.length - 1) / 2; return (v[Math.floor(m)] + v[Math.ceil(m)]) / 2; };
export const quantile = (a, q) => { const v = a.filter(Number.isFinite).sort((p, r) => p - r); if (!v.length) return null; const i = (v.length - 1) * q, l = Math.floor(i), h = Math.ceil(i); return v[l] + (v[h] - v[l]) * (i - l); };
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// Landmark di MediaPipe (0…1) → punti in unità dell'immagine
export function toPoints(lm, aspect) { return lm ? lm.map((p) => ({ x: p.x * aspect, y: p.y, v: p.visibility ?? 1 })) : null; }
const ok = (P, i, v = 0.5) => P[i] && P[i].v >= v;

// Inclinazione di una linea sinistra-destra: positiva se il lato sinistro della persona è più alto.
function tilt(L, R) { return Math.atan2(R.y - L.y, L.x - R.x) * DEG; }
// Angolo tra due vettori (0…180)
function between(u, v) { const d = (u.x * v.x + u.y * v.y) / ((Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y)) || 1); return Math.acos(clamp(d, -1, 1)) * DEG; }

// Misure di un fotogramma. Restituisce null se mancano spalle o anche.
export function frameMeasures(P) {
  if (!P || ![11, 12, 23, 24].every((i) => ok(P, i))) return null;
  const sh = mid(P[11], P[12]), hip = mid(P[23], P[24]), shW = dist(P[11], P[12]);
  const m = { t: 0, shW, sh, hip };
  m.shoulders = tilt(P[11], P[12]);
  m.pelvis = tilt(P[23], P[24]);
  if (ok(P, 7, 0.4) && ok(P, 8, 0.4)) m.head = tilt(P[7], P[8]); else if (ok(P, 2) && ok(P, 5)) m.head = tilt(P[2], P[5]);
  // busto: linea dal centro del bacino al centro delle spalle; positivo = spalle spostate verso la sinistra della persona
  m.trunk = Math.atan2(sh.x - hip.x, hip.y - sh.y) * DEG;
  if (ok(P, 0)) m.headShift = (P[0].x - sh.x) / shW;
  const legs = [25, 26, 27, 28].every((i) => ok(P, i, 0.4));
  m.legs = legs;
  if (legs) {
    const ank = mid(P[27], P[28]);
    m.ankle = ank; m.ankleL = P[27]; m.ankleR = P[28];
    m.legLen = ((P[27].y - P[23].y) + (P[28].y - P[24].y)) / 2;
    m.plumb = sh.x - ank.x; // spostamento delle spalle rispetto al centro dei piedi
    if (ok(P, 0)) m.stature = (Math.max(P[27].y, P[28].y) - P[0].y) / 0.88;
    // ginocchio sul piano frontale: positivo = verso l'interno (valgo), negativo = verso l'esterno (varo)
    for (const [k, h, kn, a, s] of [['L', 23, 25, 27, 1], ['R', 24, 26, 28, -1]]) {
      const H = P[h], K = P[kn], A = P[a], span = A.y - H.y;
      if (span <= 0.02) continue;
      const xl = H.x + ((A.x - H.x) * (K.y - H.y)) / span;
      m[`knee${k}`] = Math.atan2(-s * (K.x - xl), span / 2) * DEG;
      m[`kneeY${k}`] = K.y;
    }
  }
  // braccia: angolo tra braccio e busto sul piano frontale (0 lungo il fianco, 180 in alto)
  const down = { x: hip.x - sh.x, y: hip.y - sh.y };
  for (const [k, s, w] of [['L', 11, 15], ['R', 12, 16]]) if (ok(P, w, 0.4)) m[`arm${k}`] = between({ x: P[w].x - P[s].x, y: P[w].y - P[s].y }, down);
  m.shY = { L: P[11].y, R: P[12].y };
  return m;
}

const med = (F, k) => median(F.map((f) => f[k]));
function scaleOf(F, heightCm) {
  const st = median(F.map((f) => f.stature));
  return heightCm > 100 && st ? heightCm / st : null; // centimetri per unità dell'immagine
}

/* ---------- in piedi ---------- */
export function analyzeStanding(F, { heightCm = null } = {}) {
  F = F.filter(Boolean);
  if (F.length < 10) return null;
  const cm = scaleOf(F, heightCm), shW = med(F, 'shW');
  const shX = F.map((f) => f.sh.x), shY = F.map((f) => f.sh.y);
  // oscillazione delle spalle vista dalla camera (percorso medio al secondo)
  let path = 0; for (let i = 1; i < F.length; i++) path += Math.hypot(shX[i] - shX[i - 1], shY[i] - shY[i - 1]);
  const dur = (F.at(-1).t - F[0].t) / 1000 || 1;
  const r = {
    frames: F.length, head: med(F, 'head'), shoulders: med(F, 'shoulders'), pelvis: med(F, 'pelvis'), trunk: med(F, 'trunk'),
    headShift: med(F, 'headShift'), kneeL: med(F, 'kneeL'), kneeR: med(F, 'kneeR'),
    plumb: med(F, 'plumb'), shW, cm,
    camSway: cm ? (path / dur) * cm * 10 : null, // mm/s
    legs: F.filter((f) => f.legs).length / F.length > 0.6,
  };
  r.plumbCm = cm && r.plumb != null ? r.plumb * cm : null;
  r.headShiftCm = cm && r.headShift != null ? r.headShift * shW * cm : null;
  return r;
}

/* ---------- braccia ---------- */
// side: 'both', 'L' o 'R'. Ripetizioni: picchi sopra i 60°.
export function analyzeArms(F, side, base = null) {
  F = F.filter(Boolean);
  if (F.length < 10) return null;
  const arms = side === 'both' ? ['L', 'R'] : [side];
  const start = F.slice(0, Math.max(5, Math.floor(F.length * 0.08)));
  const ref = { trunk: med(start, 'trunk') ?? 0, shL: median(start.map((f) => f.shY.L)), shR: median(start.map((f) => f.shY.R)), shW: med(start, 'shW') };
  const out = { side, arms: {} };
  for (const k of arms) {
    const a = F.map((f) => f[`arm${k}`]);
    const max = quantile(a, 0.97);
    // picchi: momenti oltre il 90% del massimo, separati da discese sotto il 50%
    let reps = 0, up = false; const peaks = [];
    a.forEach((v, i) => { if (!Number.isFinite(v)) return; if (!up && v > Math.max(60, max * 0.85)) { up = true; reps++; peaks.push(i); } else if (up && v < max * 0.5) up = false; });
    const atPeak = F.filter((f) => Number.isFinite(f[`arm${k}`]) && f[`arm${k}`] > max * 0.9);
    out.arms[k] = {
      max, reps,
      trunkLean: atPeak.length ? median(atPeak.map((f) => f.trunk - ref.trunk)) : null,
      // spalla che sale (spalla "alzata" a braccio in alto), in % della larghezza delle spalle
      shrug: atPeak.length ? median(atPeak.map((f) => ((ref[`sh${k}`] - f.shY[k]) / ref.shW) * 100)) : null,
    };
  }
  if (base?.shoulders != null) out.baseShoulders = base.shoulders;
  return out;
}

/* ---------- su un piede ---------- */
// stance: piede d'appoggio. Calo del bacino dal lato sollevato (positivo = il lato libero scende).
export function analyzeSingle(F, stance, base = null) {
  F = F.filter(Boolean);
  if (F.length < 10) return null;
  const free = stance === 'L' ? 'R' : 'L', sgn = stance === 'L' ? 1 : -1;
  const pelvis0 = base?.pelvis ?? 0, trunk0 = base?.trunk ?? 0;
  const legs = F.filter((f) => f.legs);
  // piede sollevato: caviglia libera più alta di quella d'appoggio di almeno il 4% della gamba
  const lift = legs.map((f) => ((f[`ankle${stance}`].y - f[`ankle${free}`].y) / (f.legLen || 0.4)));
  const upMask = lift.map((v) => v > 0.04);
  let touch = 0, firstUp = upMask.indexOf(true), was = false;
  upMask.forEach((u, i) => { if (i > firstUp && firstUp >= 0 && was && !u) touch++; was = u; });
  const up = legs.filter((_, i) => upMask[i]);
  const dur = (F.at(-1).t - F[0].t) / 1000 || 1;
  return {
    frames: F.length,
    pelvisDrop: up.length ? median(up.map((f) => sgn * (f.pelvis - pelvis0))) : null,
    pelvisDropMax: up.length ? quantile(up.map((f) => sgn * (f.pelvis - pelvis0)), 0.95) : null,
    // busto inclinato verso il piede d'appoggio (positivo)
    trunkLean: up.length ? median(up.map((f) => -sgn * (f.trunk - trunk0) * -1)) : null,
    knee: up.length ? median(up.map((f) => f[`knee${stance}`])) : null,
    upPct: legs.length ? (up.length / legs.length) * 100 : null,
    touchdowns: Math.max(0, touch),
    durationS: dur,
  };
}

/* ---------- squat su una gamba ---------- */
export function analyzeSquat1(F, stance, base = null) {
  F = F.filter(Boolean);
  if (F.length < 10) return null;
  const sgn = stance === 'L' ? 1 : -1, pelvis0 = base?.pelvis ?? 0, trunk0 = base?.trunk ?? 0;
  const legs = F.filter((f) => f.legs);
  if (legs.length < 10) return null;
  const hipY = legs.map((f) => f.hip.y), top = quantile(hipY, 0.05), legLen = median(legs.map((f) => f.legLen)) || 0.4;
  const depth = legs.map((f) => (f.hip.y - top) / legLen);
  const dMax = quantile(depth, 0.97);
  let reps = 0, down = false;
  depth.forEach((d) => { if (!down && d > Math.max(0.05, dMax * 0.7)) { down = true; reps++; } else if (down && d < dMax * 0.3) down = false; });
  const deep = legs.filter((_, i) => depth[i] > dMax * 0.75);
  return {
    reps, depth: dMax * 100, // % della lunghezza della gamba
    valgus: deep.length ? quantile(deep.map((f) => f[`knee${stance}`]), 0.9) : null,
    pelvisDrop: deep.length ? quantile(deep.map((f) => sgn * (f.pelvis - pelvis0)), 0.9) : null,
    trunkLean: deep.length ? median(deep.map((f) => sgn * (f.trunk - trunk0))) : null,
  };
}

/* ---------- squat a due gambe e overhead squat ---------- */
// Vista frontale: profondità, ginocchia verso l'interno per lato, bacino e busto al punto più basso,
// spostamento laterale del bacino; nell'overhead squat anche le braccia che scendono.
export function analyzeSquat2(F, base = null, overhead = false) {
  F = F.filter(Boolean);
  const legs = F.filter((f) => f.legs);
  if (legs.length < 10) return null;
  const pelvis0 = base?.pelvis ?? 0, trunk0 = base?.trunk ?? 0;
  const hipY = legs.map((f) => f.hip.y), top = quantile(hipY, 0.05), legLen = median(legs.map((f) => f.legLen)) || 0.4;
  const depth = legs.map((f) => (f.hip.y - top) / legLen);
  const dMax = quantile(depth, 0.97);
  let reps = 0, down = false;
  depth.forEach((d) => { if (!down && d > Math.max(0.05, dMax * 0.7)) { down = true; reps++; } else if (down && d < dMax * 0.3) down = false; });
  const up = legs.filter((_, i) => depth[i] < dMax * 0.15), deep = legs.filter((_, i) => depth[i] > dMax * 0.75);
  const shW = median(legs.map((f) => f.shW)) || 0.1;
  const x0 = median(up.map((f) => f.hip.x - f.ankle.x)) ?? 0;
  const knee = (k) => { const v0 = median(up.map((f) => f[`knee${k}`])) ?? 0; return deep.length ? quantile(deep.map((f) => f[`knee${k}`] - v0), 0.9) : null; };
  const r = {
    reps, depth: dMax * 100,
    valgusL: knee('L'), valgusR: knee('R'),
    pelvis: deep.length ? median(deep.map((f) => f.pelvis - pelvis0)) : null,
    trunk: deep.length ? median(deep.map((f) => f.trunk - trunk0)) : null,
    hipShift: deep.length ? (median(deep.map((f) => f.hip.x - f.ankle.x - x0)) / shW) * 100 : null,
  };
  if (overhead) {
    for (const k of ['L', 'R']) {
      const top = median(up.map((f) => f[`arm${k}`])), low = deep.length ? quantile(deep.map((f) => f[`arm${k}`]), 0.1) : null;
      r[`armTop${k}`] = top; r[`armDrop${k}`] = top != null && low != null ? Math.max(0, top - low) : null;
    }
  }
  return r;
}

/* ---------- pedana durante i movimenti ---------- */
// Spostamento del centro di pressione rispetto al primo secondo: massimo laterale e antero-posteriore (mm)
export function copShift(series) {
  if (!series?.x?.length) return null;
  const n0 = Math.max(3, Math.round(series.fs));
  const x0 = median(series.x.slice(0, n0)), y0 = median(series.y.slice(0, n0));
  const dx = series.x.map((v) => v - x0), dy = series.y.map((v) => v - y0);
  const pick = (a) => { const hi = quantile(a, 0.98), lo = quantile(a, 0.02); return Math.abs(hi) > Math.abs(lo) ? hi : lo; };
  return { ml: pick(dx), ap: pick(dy), rangeMl: quantile(dx, 0.98) - quantile(dx, 0.02), rangeAp: quantile(dy, 0.98) - quantile(dy, 0.02) };
}

/* ---------- persona simulata ---------- */
// Per provare il programma senza persona: posizione in piedi con piccole asimmetrie note.
export const SIM_PERSON = { shoulders: -2.5, pelvis: 1.5, head: 2, trunk: 1, kneeL: 3, kneeR: 6 };
export function synthPose(p = {}, aspect = 16 / 9) {
  const S = { ...SIM_PERSON, ...p };
  const u = 1, cx = aspect / 2 + (p.dx ?? 0);
  const P = Array.from({ length: 33 }, () => ({ x: cx, y: 0.5, v: 0.99 }));
  const set = (i, x, y) => { P[i] = { x, y, v: 0.99 }; };
  const rad = (d) => d / DEG;
  // persona vista da davanti: la sua sinistra (s = +1) sta a destra nell'immagine
  const sq = clamp(p.squat ?? 0, 0, 1), st = p.stance ?? null; // squat su una gamba: st = 'L' o 'R'
  const pelvisT = S.pelvis + (p.pelvisDrop ?? 0) * (st === 'L' ? 1 : st === 'R' ? -1 : 0);
  const hipC = { x: cx + (p.shift ?? 0) * 0.03, y: 0.49 + sq * 0.13 };
  const trunkT = S.trunk + (p.lean ?? 0);
  const shC = { x: hipC.x + Math.sin(rad(trunkT)) * 0.27, y: hipC.y - Math.cos(rad(trunkT)) * 0.27 };
  const hw = 0.05, sw = 0.085;
  for (const s of [1, -1]) {
    set(s > 0 ? 23 : 24, hipC.x + s * hw * Math.cos(rad(pelvisT)), hipC.y - s * hw * Math.sin(rad(pelvisT)));
    set(s > 0 ? 11 : 12, shC.x + s * sw * Math.cos(rad(S.shoulders)), shC.y - s * sw * Math.sin(rad(S.shoulders)) - (p.shrug?.[s > 0 ? 'L' : 'R'] ?? 0));
  }
  const nose = { x: shC.x + Math.sin(rad(trunkT)) * 0.1, y: shC.y - 0.1 };
  set(0, nose.x, nose.y);
  for (const s of [1, -1]) {
    const ex = nose.x + s * 0.045 * Math.cos(rad(S.head)), ey = nose.y - 0.005 - s * 0.045 * Math.sin(rad(S.head));
    set(s > 0 ? 7 : 8, ex, ey); set(s > 0 ? 2 : 5, nose.x + s * 0.02, nose.y - 0.012); // occhi
    if (s > 0) { set(1, nose.x + 0.012, nose.y - 0.012); set(3, nose.x + 0.028, nose.y - 0.012); set(9, nose.x + 0.012, nose.y + 0.022); }
    else { set(4, nose.x - 0.012, nose.y - 0.012); set(6, nose.x - 0.028, nose.y - 0.012); set(10, nose.x - 0.012, nose.y + 0.022); }
  }
  // gambe
  for (const s of [1, -1]) {
    const L = s > 0, hip = P[L ? 23 : 24], k = L ? 'L' : 'R';
    const free = st && st !== k, lift = (p.lift?.[k] ?? 0) + (free ? 0.6 : 0);
    let ank = { x: cx + s * 0.065, y: 0.92 }, knee;
    const valg = (L ? S.kneeL : S.kneeR) + (st === k ? (p.valgus ?? 0) : 0) + (p.valg?.[k] ?? 0);
    if (lift > 0) { knee = { x: hip.x + s * 0.015, y: hip.y + 0.215 * (1 - lift * 0.15) }; ank = { x: knee.x + s * 0.05 * lift, y: knee.y + 0.21 * (1 - lift * 0.9) }; }
    else {
      if (st === k) ank = { x: cx + s * 0.02, y: 0.92 };
      const span = ank.y - hip.y, ky = hip.y + span * (0.5 - sq * 0.06);
      const xl = hip.x + (ank.x - hip.x) * ((ky - hip.y) / span);
      knee = { x: xl - s * Math.tan(rad(valg)) * span / 2 + s * sq * 0.02, y: ky };
    }
    set(L ? 25 : 26, knee.x, knee.y); set(L ? 27 : 28, ank.x, ank.y);
    set(L ? 29 : 30, ank.x - s * 0.005, ank.y + 0.015); set(L ? 31 : 32, ank.x + s * 0.02, ank.y + 0.03);
    // braccio: angolo rispetto al fianco
    const sh = P[L ? 11 : 12], a = rad(p.arm?.[k] ?? 10), len = 0.3;
    const dir = { x: s * Math.sin(a), y: Math.cos(a) };
    set(L ? 13 : 14, sh.x + dir.x * len * 0.5, sh.y + dir.y * len * 0.5);
    set(L ? 15 : 16, sh.x + dir.x * len * 0.92, sh.y + dir.y * len * 0.92);
    for (const [i, f] of L ? [[17, 0.97], [19, 1], [21, 0.95]] : [[18, 0.97], [20, 1], [22, 0.95]]) set(i, sh.x + dir.x * len * f, sh.y + dir.y * len * f);
  }
  return P.map((q) => ({ x: q.x / aspect, y: q.y, visibility: q.v }));
}
