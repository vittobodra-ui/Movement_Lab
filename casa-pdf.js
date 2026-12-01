// Lettura del PDF di Physitrack: titoli numerati ("1. Affondo laterale"), parametri ("Serie: 2 • Ripetizioni: 10-20")
// e l'immagine di ogni esercizio. Tutto avviene sul telefono: il PDF non viene inviato da nessuna parte.
const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.4.168/';
let lib = null;
async function pdfjs() {
  if (lib) return lib;
  const base = globalThis.CASA_PDFJS || CDN;
  lib = await import(base + (base.startsWith('/') ? 'pdf.mjs' : 'pdf.min.mjs'));
  if (!base.startsWith('/')) lib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
  return lib;
}

const LABELS = {
  serie: 'sets', sets: 'sets', set: 'sets',
  ripetizioni: 'reps', ripetizione: 'reps', reps: 'reps', repetitions: 'reps', ripeti: 'reps',
  tenute: 'hold', tenuta: 'hold', mantieni: 'hold', hold: 'hold', durata: 'hold', tempo: 'hold', duration: 'hold',
  peso: 'load', carico: 'load', weight: 'load', load: 'load',
  riposo: 'rest', rest: 'rest', lato: 'side', side: 'side', frequenza: 'freq', frequency: 'freq',
};

function range(v) {
  const m = String(v).match(/(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?/);
  if (!m) return null;
  const a = parseFloat(m[1].replace(',', '.')), b = m[2] ? parseFloat(m[2].replace(',', '.')) : a;
  return { min: a, max: b };
}
function seconds(v) {
  const r = range(v); if (!r) return null;
  const mul = /min|'/i.test(v) ? 60 : 1;
  return { min: r.min * mul, max: r.max * mul };
}

// Applica una coppia "etichetta: valore" all'esercizio
function applyParam(ex, label, value) {
  const k = LABELS[label.toLowerCase().replace(/[^a-zà-ù]/g, '')];
  if (!k) return false;
  if (k === 'sets') { const r = range(value); if (r) ex.sets = r.max; }
  else if (k === 'reps') { const r = range(value); if (r) { ex.reps = r.min; ex.repsMax = r.max > r.min ? r.max : null; } }
  else if (k === 'hold') { const r = seconds(value); if (r) ex.hold = r.max; }
  else if (k === 'load') ex.load = value.trim();
  else if (k === 'rest') { const r = seconds(value); if (r) ex.rest = r.max; }
  else if (k === 'side') ex.side = value.trim();
  else if (k === 'freq') ex.freq = value.trim();
  return true;
}

// Frasi libere, per i PDF con un'impaginazione diversa ("Ripeti 10 volte", "Esegui 3 serie", "Hold 30 seconds")
const FREE = [
  [/(?:ripeti|repeat)\s+(\d+(?:\s*[-–]\s*\d+)?)\s+(?:volt|time)/i, 'reps'],
  [/(\d+(?:\s*[-–]\s*\d+)?)\s+(?:ripetizioni|reps|repetitions)/i, 'reps'],
  [/(?:esegui|complete|fai)\s+(\d+)\s+(?:serie|sets?)/i, 'sets'],
  [/(\d+)\s+(?:serie|sets)\b/i, 'sets'],
  [/(?:mantieni|tieni|hold)(?:\s+per|\s+for)?\s+(\d+\s*(?:secondi|second|sec|s|minut\w*|min))/i, 'hold'],
];
function freeParams(ex, text) {
  let hit = false;
  for (const [re, k] of FREE) { const m = text.match(re); if (m) { applyParam(ex, k === 'sets' ? 'serie' : k === 'reps' ? 'ripetizioni' : 'tenute', m[1]); hit = true; } }
  return hit;
}

const JUNK = /physitrack|pagina\s+\d|page\s+\d|stampato il|printed on|www\.|@|^dott\.?|^dr\.?\s/i;

// Righe della pagina: frammenti con la stessa altezza uniti, da sinistra a destra
function rowsOf(items, styles) {
  const rows = [];
  for (const it of items) {
    if (!it.str.trim()) continue;
    const y = it.transform[5], x = it.transform[4];
    const bold = /bold|black|heavy|semibold|f2\b/i.test(it.fontName + ' ' + (styles[it.fontName]?.fontFamily || ''));
    let row = rows.find((r) => Math.abs(r.y - y) < 2.5 && Math.abs(r.x - x) < 260);
    if (!row) rows.push(row = { y, x, parts: [] });
    row.parts.push({ x, s: it.str, bold, h: it.height });
    row.x = Math.min(row.x, x);
  }
  for (const r of rows) {
    r.parts.sort((a, b) => a.x - b.x);
    r.text = r.parts.map((p) => p.s).join(' ').replace(/\s+/g, ' ').replace(/\s+([:.,])/g, '$1').trim();
    r.bold = r.parts.every((p) => p.bold);
    r.h = Math.max(...r.parts.map((p) => p.h));
  }
  rows.sort((a, b) => b.y - a.y || a.x - b.x);
  return rows;
}

// Riquadri delle immagini disegnate sulla pagina, seguendo le trasformazioni
async function imageBoxes(page, OPS) {
  const ops = await page.getOperatorList();
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  let ctm = [1, 0, 0, 1, 0, 0]; const stack = [], boxes = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i], a = ops.argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === OPS.transform) ctm = mul(ctm, a);
    else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintJpegXObject) {
      const xs = [ctm[4], ctm[4] + ctm[0], ctm[4] + ctm[2], ctm[4] + ctm[0] + ctm[2]];
      const ys = [ctm[5], ctm[5] + ctm[1], ctm[5] + ctm[3], ctm[5] + ctm[1] + ctm[3]];
      const b = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
      if (b.x1 - b.x0 > 80 && b.y1 - b.y0 > 50) boxes.push(b);
    }
  }
  return boxes;
}

async function cropImage(page, box) {
  const scale = 480 / (box.x1 - box.x0);
  const vp = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  const [x0, yTop] = vp.convertToViewportPoint(box.x0, box.y1);
  const [x1, yBot] = vp.convertToViewportPoint(box.x1, box.y0);
  const out = document.createElement('canvas');
  out.width = Math.round(x1 - x0); out.height = Math.round(yBot - yTop);
  out.getContext('2d').drawImage(c, x0, yTop, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL('image/jpeg', 0.72);
}

export async function readProgram(file, { images = true } = {}) {
  const { getDocument, OPS } = await pdfjs();
  const doc = await getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const exercises = [];
  let title = '';
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const rows = rowsOf(tc.items, tc.styles);
    if (!title) title = rows.find((r) => r.y > page.view[3] - 40 && !JUNK.test(r.text))?.text || '';
    // 1) Titoli numerati: "3. Arabesque squat in appoggio monopodalico"
    const heads = rows.filter((r) => /^\d{1,2}\s*[.)]\s+\S/.test(r.text) && !JUNK.test(r.text) && r.text.length < 120);
    const pageEx = heads.map((r) => ({ name: r.text.replace(/^\d{1,2}\s*[.)]\s+/, ''), num: parseInt(r.text), y: r.y, x: r.x, page: p, desc: [] }));
    // Parametri: righe con "Etichetta: valore", assegnate al titolo più vicino subito sotto (o sopra)
    for (const r of rows) {
      const pairs = [...r.text.matchAll(/([A-Za-zÀ-ù ]{3,20}):\s*([^•|:]+?)(?=\s*(?:[•|]|$|[A-Za-zÀ-ù ]{3,20}:))/g)];
      const known = pairs.filter((m) => LABELS[m[1].toLowerCase().replace(/[^a-zà-ù]/g, '')]);
      if (!known.length || heads.includes(r)) continue;
      const ex = pageEx.slice().sort((a, b) => Math.abs(a.y - r.y) - Math.abs(b.y - r.y))[0];
      if (!ex || Math.abs(ex.y - r.y) > 60) continue;
      for (const m of known) applyParam(ex, m[1], m[2]);
      r.used = true;
    }
    // Descrizione: righe tra un titolo e il successivo, nella stessa colonna
    for (const r of rows) {
      if (r.used || heads.includes(r) || JUNK.test(r.text) || r.y < 45) continue;
      const ex = pageEx.filter((e) => e.y > r.y && Math.abs(e.x - r.x) < 30).sort((a, b) => a.y - b.y)[0];
      if (ex) { ex.desc.push(r.text); if (!ex.sets && !ex.reps) freeParams(ex, r.text); }
    }
    if (images && pageEx.length) {
      try {
        const boxes = await imageBoxes(page, OPS);
        for (const ex of pageEx) {
          // L'immagine dell'esercizio: quella che si sovrappone in altezza al titolo, nella colonna a fianco
          const near = boxes.filter((b) => b.x1 <= ex.x + 10).map((b) => ({ b, d: Math.abs((b.y1 - 6) - ex.y) + (ex.y > b.y1 + 30 || ex.y < b.y0 ? 200 : 0) })).sort((a, b) => a.d - b.d)[0];
          if (near && near.d < 120) { ex.img = await cropImage(page, near.b); boxes.splice(boxes.indexOf(near.b), 1); }
        }
      } catch { /* senza immagini va bene lo stesso */ }
    }
    exercises.push(...pageEx);
  }
  // 2) PDF senza titoli numerati: blocchi separati dalle frasi con i parametri
  if (!exercises.length) {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      let pending = null, cur = null;
      for (const r of rowsOf(tc.items, tc.styles)) {
        if (JUNK.test(r.text)) continue;
        const probe = {};
        if (freeParams(probe, r.text)) {
          if (!cur) { cur = { name: pending?.text || 'Esercizio', desc: [], page: p }; exercises.push(cur); pending = null; }
          Object.assign(cur, probe);
        } else {
          if (cur) cur = null;
          if (!pending || (r.bold && !pending.bold)) pending = r;
          else if (pending && cur === null) (pending.desc ??= []).push(r.text);
        }
      }
    }
  }
  await doc.destroy?.();
  return {
    title: title.replace(/\s+/g, ' ').trim(),
    exercises: exercises.map((e, i) => ({
      name: e.name.trim(), sets: e.sets ?? null, reps: e.reps ?? null, repsMax: e.repsMax ?? null, hold: e.hold ?? null,
      load: e.load ?? '', rest: e.rest ?? null, side: e.side ?? '', freq: e.freq ?? '',
      desc: (e.desc || []).join(' ').replace(/\s+/g, ' ').trim().slice(0, 900), img: e.img || null, order: i,
    })),
  };
}

// Quale analisi del movimento si adatta all'esercizio (null = niente camera, si segnano le serie)
const MAP = [
  [/bulgar/, 'bulgarian'], [/split\s*squat/, 'split'],
  [/stacco.*(una gamba|monopodal)|single.?leg.*(rdl|deadlift)|(rdl|deadlift).*single/, 'slrdl'],
  [/stacco\s*rumeno|romanian|\brdl\b/, 'rdl'], [/gambe tese|stiff/, 'stiff'], [/stacco|deadlift/, 'deadlift'],
  [/goblet/, 'goblet'], [/front\s*squat/, 'frontsquat'], [/overhead\s*squat/, 'overhead'], [/sumo/, 'sumo'], [/box\s*squat/, 'box'],
  [/squat.*(monopodal|una gamba|single)|(monopodal|single.?leg).*squat|pistol/, 'single'],
  [/squat|accosciat/, 'squat'],
  [/affond(?!.*lateral)|lunge(?!.*lateral)/, 'lunge'],
  [/piegament|push.?up|flession[ei] sulle braccia/, 'pushup'],
  [/trazion|pull.?up|chin.?up/, 'pullup'], [/lat\s*machine|lat\s*pull/, 'latpull'],
  [/remat|\brow\b/, 'row'], [/panca|bench/, 'bench'],
  [/rotazion\w* (esterna|interna).*spall|spall.*rotazion|(external|internal) rotation/, 'rot0'],
  [/abduzion\w* (di |della )?spall|shoulder abduction/, 'abd'],
  [/flession\w* (di |della )?spall|shoulder flexion/, 'flex'],
  [/estension\w* (di |della )?spall|shoulder extension/, 'ext'],
  [/military|lento avanti|shoulder press|overhead press|\bpress\b/, 'press'],
  [/curl(?!.*(hamstring|femoral|towel|gamb|leg))|bicip|gomito/, 'elbow'],
];
export function guessProtocol(name) {
  const n = name.toLowerCase();
  for (const [re, id] of MAP) if (re.test(n)) return id;
  return null;
}
