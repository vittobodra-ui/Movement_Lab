// Il mio programma: versione leggera per lo smartphone del cliente.
// Programma dal PDF di Physitrack, analisi con la camera (modulo Movimento) oppure serie segnate a mano,
// record e invio dei dati al foglio Google di Vittorio.
import { readProgram, guessProtocol } from './casa-pdf.js';

const $ = (id) => document.getElementById(id);
const app = $('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

export const PROTOCOLS = {
  squat: 'Squat a corpo libero', highbar: 'Back squat, barra alta', lowbar: 'Back squat, barra bassa', frontsquat: 'Front squat',
  goblet: 'Goblet squat', sumo: 'Sumo squat', box: 'Box squat', overhead: 'Overhead squat', single: 'Squat monopodalico',
  split: 'Split squat', bulgarian: 'Bulgarian split squat', lunge: 'Affondo',
  flex: 'Flessione di spalla', ext: 'Estensione di spalla', abd: 'Abduzione di spalla', rot0: 'Rotazione di spalla, braccio lungo il corpo',
  rot90: 'Rotazione di spalla a 90°', elbow: 'Flessione di gomito', press: 'Press sopra la testa',
  deadlift: 'Stacco da terra', rdl: 'Stacco rumeno', stiff: 'Stacco a gambe tese', slrdl: 'Stacco rumeno su una gamba',
  bench: 'Panca piana', pushup: 'Piegamenti sulle braccia', pullup: 'Trazioni', latpull: 'Lat machine', row: 'Rematore',
};

// ---------- Stato ----------
const S = {
  profile: ls.get('casa_profile', null),          // { name, key, url, consent, local }
  program: ls.get('casa_program', null),          // { title, at, exercises: [...] }
  logs: ls.get('casa_logs', []),                  // allenamenti segnati
};
const saveProfile = () => ls.set('casa_profile', S.profile);
const saveLogs = () => ls.set('casa_logs', S.logs);
function saveProgram() {
  if (ls.set('casa_program', S.program)) return;
  // Spazio finito: si tengono gli esercizi senza le immagini
  ls.set('casa_program', { ...S.program, exercises: S.program.exercises.map((e) => ({ ...e, img: null })) });
}

const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => dayKey(new Date());
function dayKey(d) { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }
const fmtDay = (k) => new Date(k + 'T12:00').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });

function prescription(e) {
  const p = [];
  if (e.sets) p.push(`${e.sets} serie`);
  if (e.reps) p.push(`${e.reps}${e.repsMax ? '–' + e.repsMax : ''} ripetizioni`);
  if (e.hold) p.push(`tenuta ${e.hold} s`);
  if (e.load) p.push(e.load);
  return p.join(' · ') || 'Come indicato';
}

// ---------- Profilo dal link di Vittorio ----------
function b64dec(s) { return decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))); }
function readInvite() {
  const m = location.hash.match(/[#&]c=([\w-]+)/);
  if (!m) return null;
  try { const o = JSON.parse(b64dec(m[1])); if (o.n && o.k) return { name: o.n, key: o.k, url: o.u || '' }; } catch {}
  return null;
}

// ---------- Record e costanza ----------
function statsFor(k) {
  const L = S.logs.filter((l) => l.k === k);
  const best = { reps: 0, volume: 0, hold: 0, cam: 0 };
  for (const l of L) {
    best.reps = Math.max(best.reps, l.reps || 0);
    best.volume = Math.max(best.volume, (l.sets || 0) * (l.reps || 0));
    best.hold = Math.max(best.hold, l.hold || 0);
    best.cam = Math.max(best.cam, l.cam?.reps || 0);
  }
  return { count: L.length, last: L.at(-1), best, logs: L };
}
function streak() {
  const days = new Set(S.logs.map((l) => l.day));
  let n = 0; const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function weekDays() {
  const out = []; const d = new Date(); d.setDate(d.getDate() - 6);
  for (let i = 0; i < 7; i++) { out.push(dayKey(d)); d.setDate(d.getDate() + 1); }
  return out;
}

// ---------- Invio al foglio Google ----------
let syncing = false;
function syncState() {
  const pend = S.logs.filter((l) => !l.synced).length + (S.program && !S.program.synced ? 1 : 0);
  const el = $('sync');
  if (!S.profile?.url) { el.textContent = ''; return; }
  el.textContent = pend ? `${pend} da inviare` : 'Inviato';
  el.className = 'sync' + (pend ? ' wait' : ' ok');
}
async function post(body) {
  const r = await fetch(S.profile.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'errore');
  return j;
}
export async function sync() {
  if (syncing || !S.profile?.url || !S.profile.consent || !navigator.onLine) { syncState(); return; }
  syncing = true;
  try {
    if (S.program && !S.program.synced) {
      await post({ action: 'program', key: S.profile.key, title: S.program.title,
        exercises: S.program.exercises.map(({ k, name, sets, reps, repsMax, hold, load, protocol }) => ({ k, name, sets, reps, repsMax, hold, load, protocol })) });
      S.program.synced = true; saveProgram();
    }
    const pend = S.logs.filter((l) => !l.synced);
    if (pend.length) {
      await post({ action: 'log', key: S.profile.key, entries: pend.map(({ synced, ...l }) => l) });
      for (const l of pend) l.synced = true;
      saveLogs();
    }
    const del = ls.get('casa_deleted', []);
    if (del.length) { await post({ action: 'delete', key: S.profile.key, ids: del }); ls.del('casa_deleted'); }
  } catch { /* si riprova più tardi */ }
  syncing = false;
  syncState();
}
addEventListener('online', sync);

// ---------- Schermate ----------
function header() {
  $('who').textContent = S.profile?.name ? ' · ' + S.profile.name : '';
}

function viewWelcome(invite) {
  if (invite) {
    app.innerHTML = `<section class="card hero">
      <h1>Ciao ${esc(invite.name)}</h1>
      <p>Qui trovi il programma di esercizi che ti ha dato Vittorio. Puoi segnare le serie fatte e, per alcuni esercizi, farti analizzare il movimento con la camera.</p>
      <h2>Cosa vede Vittorio</h2>
      <ul class="plain">
        <li>Gli esercizi che segni: serie, ripetizioni, fatica e dolore.</li>
        <li>Il risultato dell’analisi con la camera (ripetizioni e cose da correggere).</li>
        <li>I video e le immagini della camera <b>restano sul tuo telefono</b>: non vengono inviati.</li>
      </ul>
      <label class="check"><input type="checkbox" id="consent"> Va bene, Vittorio può vedere questi dati</label>
      <button class="primary big" id="start" disabled>Inizia</button>
    </section>`;
    $('consent').onchange = (e) => { $('start').disabled = !e.target.checked; };
    $('start').onclick = () => {
      S.profile = { ...invite, consent: true, at: Date.now() };
      saveProfile();
      if (S.program) S.program.synced = false;
      history.replaceState(null, '', location.pathname + location.search + '#home');
      route(); sync();
    };
    return;
  }
  app.innerHTML = `<section class="card hero">
    <h1>Il mio programma</h1>
    <p>Apri il link che ti ha mandato Vittorio: così il programma e i tuoi progressi arrivano anche a lui.</p>
    <p class="fine">Non hai un link? Puoi usare l’app solo sul telefono.</p>
    <label>Il tuo nome<input id="nm" autocomplete="given-name"></label>
    <button class="big" id="solo">Usa solo sul telefono</button>
  </section>`;
  $('solo').onclick = () => {
    const name = $('nm').value.trim();
    if (!name) { $('nm').focus(); return; }
    S.profile = { name, key: '', url: '', consent: false, local: true, at: Date.now() };
    saveProfile(); location.hash = '#home';
  };
}

function viewHome() {
  const P = S.program;
  const done = new Set(S.logs.filter((l) => l.day === today()).map((l) => l.k));
  const week = weekDays(), active = new Set(S.logs.map((l) => l.day));
  const st = streak();
  let html = `<section class="card stats">
    <div><b>${st}</b><span>${st === 1 ? 'giorno di fila' : 'giorni di fila'}</span></div>
    <div><b>${week.filter((d) => active.has(d)).length}/7</b><span>giorni questa settimana</span></div>
    <div><b>${S.logs.length}</b><span>esercizi segnati</span></div>
    <ol class="week" aria-label="Ultimi 7 giorni">${week.map((d) => `<li class="${active.has(d) ? 'on' : ''}${d === today() ? ' now' : ''}" title="${fmtDay(d)}">${new Date(d + 'T12:00').toLocaleDateString('it-IT', { weekday: 'narrow' })}</li>`).join('')}</ol>
  </section>`;
  if (!P?.exercises?.length) {
    html += `<section class="card empty">
      <h2>Carica il tuo programma</h2>
      <p>Scegli il PDF del programma che ti è arrivato da Physitrack: gli esercizi vengono letti sul telefono e messi qui.</p>
      <button class="primary big" id="pick">Scegli il PDF</button>
    </section>`;
  } else {
    const n = P.exercises.filter((e) => done.has(e.k)).length;
    html += `<section class="today">
      <div class="row"><h2>${esc(P.title || 'Programma')}</h2><span class="u">${n}/${P.exercises.length} oggi</span></div>
      <div class="bar"><i style="width:${(100 * n) / P.exercises.length}%"></i></div>
      <ul class="exlist">${P.exercises.map((e, i) => `<li><a href="#ex/${i}" class="ex ${done.has(e.k) ? 'done' : ''}">
        ${e.img ? `<img src="${e.img}" alt="">` : `<span class="noimg">${i + 1}</span>`}
        <span class="t"><b>${esc(e.name)}</b><small>${esc(prescription(e))}</small>${e.protocol ? '<em class="cam">Analisi con la camera</em>' : ''}</span>
        <span class="tick" aria-label="${done.has(e.k) ? 'Fatto oggi' : 'Da fare'}">${done.has(e.k) ? '✓' : ''}</span></a></li>`).join('')}</ul>
    </section>
    <nav class="links"><a href="#record">I miei record</a><a href="#storico">Storico</a><button class="quiet" id="pick">Nuovo PDF</button></nav>`;
  }
  if (S.profile?.local) html += `<p class="fine center">Stai usando l’app solo sul telefono: Vittorio non vede i tuoi dati.</p>`;
  html += `<input type="file" id="file" accept="application/pdf,.pdf" hidden>`;
  app.innerHTML = html;
  $('pick').onclick = () => $('file').click();
  $('file').onchange = async (e) => { const f = e.target.files[0]; if (f) await importPdf(f); };
}

let draft = null;
async function importPdf(file) {
  app.innerHTML = `<section class="card center"><div class="spin"></div><p>Leggo il programma…</p></section>`;
  try {
    const r = await readProgram(file);
    if (!r.exercises.length) throw new Error('vuoto');
    draft = { title: r.title, exercises: r.exercises.map((e) => ({ ...e, k: slug(e.name), protocol: guessProtocol(e.name) })) };
    location.hash = '#import';
    if (location.hash === '#import') viewImport();
  } catch (err) {
    app.innerHTML = `<section class="card"><h2>Non riesco a leggere questo PDF</h2>
      <p>Controlla che sia il PDF del programma di Physitrack. Se il problema resta, chiedi a Vittorio di mandartelo di nuovo.</p>
      <a class="btn" href="#home">Indietro</a></section>`;
    console.warn(err);
  }
}

function protocolOptions(sel) {
  return `<option value="">Senza camera: segno le serie</option>` +
    Object.entries(PROTOCOLS).map(([id, n]) => `<option value="${id}" ${id === sel ? 'selected' : ''}>Camera: ${esc(n)}</option>`).join('');
}

function viewImport() {
  if (!draft) { location.hash = '#home'; return; }
  app.innerHTML = `<section class="card">
    <h1>Controlla gli esercizi</h1>
    <p class="fine">Ho trovato ${draft.exercises.length} esercizi. Puoi correggere i numeri e scegliere quali analizzare con la camera.</p>
    <label>Nome del programma<input id="ptitle" value="${esc(draft.title)}"></label>
  </section>
  <ol class="imp">${draft.exercises.map((e, i) => `<li class="card">
    <div class="imp-h">${e.img ? `<img src="${e.img}" alt="">` : ''}<input data-i="${i}" data-f="name" value="${esc(e.name)}" aria-label="Nome esercizio"></div>
    <div class="grid3">
      <label>Serie<input type="number" inputmode="numeric" min="0" data-i="${i}" data-f="sets" value="${e.sets ?? ''}"></label>
      <label>Ripetizioni<input type="number" inputmode="numeric" min="0" data-i="${i}" data-f="reps" value="${e.reps ?? ''}"></label>
      <label>Tenuta (s)<input type="number" inputmode="numeric" min="0" data-i="${i}" data-f="hold" value="${e.hold ?? ''}"></label>
    </div>
    <label>Come lo controllo<select data-i="${i}" data-f="protocol">${protocolOptions(e.protocol)}</select></label>
    <button class="quiet del" data-del="${i}">Togli</button>
  </li>`).join('')}</ol>
  <div class="sticky"><a class="btn" href="#home">Annulla</a><button class="primary" id="save">Salva il programma</button></div>`;
  app.querySelectorAll('[data-f]').forEach((el) => el.addEventListener('change', () => {
    const e = draft.exercises[el.dataset.i], f = el.dataset.f;
    e[f] = ['sets', 'reps', 'hold'].includes(f) ? (el.value === '' ? null : Number(el.value)) : el.value || (f === 'protocol' ? null : '');
    if (f === 'reps') e.repsMax = null;
    if (f === 'name') e.k = slug(e.name);
  }));
  app.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => { draft.exercises.splice(Number(b.dataset.del), 1); viewImport(); });
  $('save').onclick = () => {
    draft.title = $('ptitle').value.trim();
    const seen = new Set();
    for (const e of draft.exercises) { let k = e.k || 'esercizio'; while (seen.has(k)) k += '-2'; e.k = k; seen.add(k); }
    S.program = { title: draft.title, at: Date.now(), exercises: draft.exercises, synced: false };
    saveProgram(); draft = null;
    location.hash = '#home'; sync();
  };
}

function movimentoUrl(protocol) {
  const flat = /\.html$/.test(location.pathname);
  return (flat ? 'movimento.html' : '..' + '/movimento/') + '#capture/' + protocol;
}

function viewExercise(i, fromCam) {
  const e = S.program?.exercises?.[i];
  if (!e) { location.hash = '#home'; return; }
  const st = statsFor(e.k);
  const cam = fromCam && fromCam.key === e.k && Date.now() - fromCam.at < 3 * 3600e3 ? fromCam : null;
  const sets = e.sets || 1;
  const repsDef = cam?.reps ? Math.max(1, Math.round(cam.reps)) : (e.reps || '');
  app.innerHTML = `<a class="back" href="#home">← Programma</a>
  <section class="card">
    ${e.img ? `<img class="big-img" src="${e.img}" alt="Come si esegue: ${esc(e.name)}">` : ''}
    <h1>${esc(e.name)}</h1>
    <p class="presc">${esc(prescription(e))}</p>
    ${e.desc ? `<details><summary>Come si esegue</summary><p>${esc(e.desc)}</p></details>` : ''}
  </section>
  ${e.protocol ? `<section class="card camcard">
    <h2>Analisi con la camera</h2>
    <p class="fine">Appoggia il telefono a 2–3 metri, con tutto il corpo nell’inquadratura. La camera conta le ripetizioni e ti dice cosa correggere.</p>
    <button class="primary big" id="cam">Apri la camera</button>
  </section>` : ''}
  ${cam ? `<section class="card camres"><h2>Risultato della camera</h2>
    <p><b>${cam.reps}</b> ripetizioni in ${cam.durationS} s${cam.simulated ? ' (prova)' : ''}</p>
    ${cam.flags?.length ? `<ul class="flags">${cam.flags.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : '<p class="ok">Nessun errore evidente. Bene così.</p>'}
  </section>` : ''}
  <section class="card">
    <h2>${cam ? 'Completa e salva' : 'Segna quello che hai fatto'}</h2>
    <div class="grid3">
      ${stepper('sets', 'Serie', cam ? 1 : sets)}
      ${stepper('reps', e.hold && !e.reps ? 'Ripetizioni' : 'Ripetizioni per serie', repsDef)}
      ${e.hold ? stepper('hold', 'Tenuta (s)', e.hold) : ''}
    </div>
    ${scale('effort', 'Fatica', 'Per niente', 'Massima', 5)}
    ${scale('pain', 'Dolore', 'Nessuno', 'Fortissimo', 0)}
    <label>Note per Vittorio<textarea id="note" rows="2" placeholder="Facoltative"></textarea></label>
    <button class="primary big" id="saveLog">Salva</button>
  </section>
  <section class="card"><h2>I tuoi numeri</h2>${recordBlock(st, e)}
    ${st.logs.length ? `<ul class="hist">${st.logs.slice(-6).reverse().map(logLine).join('')}</ul>` : ''}</section>`;
  wireSteppers();
  if ($('cam')) $('cam').onclick = () => {
    ls.set('casa_ret', { key: e.k, i, back: location.href.split('#')[0] + '#ex/' + i, t: Date.now(), person: S.profile?.name || '' });
    location.href = movimentoUrl(e.protocol);
  };
  $('saveLog').onclick = () => {
    const v = (id) => { const x = $(id); return x ? Number(x.value) || 0 : 0; };
    const before = statsFor(e.k).best;
    const entry = { id: uid(), k: e.k, ex: e.name, day: today(), t: Date.now(), mode: cam ? 'camera' : 'manuale',
      sets: v('sets'), reps: v('reps'), hold: v('hold'), effort: v('effort'), pain: v('pain'), note: $('note').value.trim().slice(0, 500) };
    if (cam) entry.cam = { reps: cam.reps, durationS: cam.durationS, flags: cam.flags || [], simulated: !!cam.simulated };
    S.logs.push(entry); saveLogs(); ls.del('casa_result');
    const recs = [];
    if (st.count && entry.reps > before.reps) recs.push(`ripetizioni in una serie: ${entry.reps}`);
    if (st.count && entry.sets * entry.reps > before.volume && entry.sets > 1) recs.push(`ripetizioni totali: ${entry.sets * entry.reps}`);
    if (st.count && entry.hold > before.hold) recs.push(`tenuta: ${entry.hold} s`);
    if (st.count && entry.cam?.reps > before.cam) recs.push(`ripetizioni con la camera: ${entry.cam.reps}`);
    toast(recs.length ? `Nuovo record! ${recs.join(', ')}` : 'Salvato', recs.length ? 'rec' : '');
    sync();
    const next = S.program.exercises.findIndex((x, j) => j > i && !S.logs.some((l) => l.k === x.k && l.day === today()));
    location.hash = next >= 0 ? '#ex/' + next : '#home';
  };
}

function stepper(id, label, val) {
  return `<label class="step">${label}<span><button type="button" data-s="${id}" data-d="-1" aria-label="Meno">−</button><input id="${id}" type="number" inputmode="numeric" min="0" value="${val}"><button type="button" data-s="${id}" data-d="1" aria-label="Più">+</button></span></label>`;
}
function scale(id, label, lo, hi, val) {
  return `<fieldset class="scale"><legend>${label} <output id="${id}-o">${val}</output>/10</legend>
    <input type="range" id="${id}" min="0" max="10" step="1" value="${val}" aria-label="${label} da 0 a 10">
    <div class="ends"><span>${lo}</span><span>${hi}</span></div></fieldset>`;
}
function wireSteppers() {
  app.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { const x = $(b.dataset.s); x.value = Math.max(0, (Number(x.value) || 0) + Number(b.dataset.d)); });
  app.querySelectorAll('input[type=range]').forEach((r) => { const o = $(r.id + '-o'); r.oninput = () => { o.textContent = r.value; r.dataset.v = r.value; }; r.dataset.v = r.value; });
}
function recordBlock(st, e) {
  if (!st.count) return '<p class="fine">Ancora nessun allenamento segnato.</p>';
  const b = st.best, items = [];
  if (b.reps) items.push(`<div><b>${b.reps}</b><span>ripetizioni in una serie</span></div>`);
  if (b.volume) items.push(`<div><b>${b.volume}</b><span>ripetizioni totali</span></div>`);
  if (b.hold) items.push(`<div><b>${b.hold} s</b><span>tenuta più lunga</span></div>`);
  if (b.cam) items.push(`<div><b>${b.cam}</b><span>ripetizioni con la camera</span></div>`);
  items.push(`<div><b>${st.count}</b><span>volte fatto</span></div>`);
  return `<div class="recs">${items.join('')}</div>`;
}
function logLine(l) {
  const bits = [`${l.sets}×${l.reps}`];
  if (l.hold) bits.push(`${l.hold} s`);
  bits.push(`fatica ${l.effort}`);
  if (l.pain) bits.push(`dolore ${l.pain}`);
  return `<li><span>${fmtDay(l.day)}</span><span>${bits.join(' · ')}${l.mode === 'camera' ? ' · camera' : ''}</span>${l.pain >= 5 ? '<i class="warn">!</i>' : ''}</li>`;
}

function viewRecords() {
  const ex = S.program?.exercises || [];
  app.innerHTML = `<a class="back" href="#home">← Programma</a><h1 class="pad">I miei record</h1>` +
    (ex.map((e, i) => { const st = statsFor(e.k); return `<section class="card"><a href="#ex/${i}" class="rech"><b>${esc(e.name)}</b><span>›</span></a>${recordBlock(st, e)}</section>`; }).join('') || '<p class="pad">Carica prima il programma.</p>');
}

function viewHistory() {
  const byDay = {};
  for (const l of S.logs) (byDay[l.day] ??= []).push(l);
  const days = Object.keys(byDay).sort().reverse();
  app.innerHTML = `<a class="back" href="#home">← Programma</a><h1 class="pad">Storico</h1>` +
    (days.map((d) => `<section class="card"><h2>${fmtDay(d)}</h2><ul class="hist">${byDay[d].slice().reverse().map((l) => `<li><span>${esc(l.ex)}</span><span>${logLine(l).replace(/<li><span>[^<]*<\/span>/, '').replace('</li>', '')}</span><button class="quiet x" data-id="${l.id}" aria-label="Elimina">×</button></li>`).join('')}</ul></section>`).join('') || '<p class="pad">Ancora niente.</p>');
  app.querySelectorAll('[data-id]').forEach((b) => b.onclick = () => {
    const i = S.logs.findIndex((l) => l.id === b.dataset.id); if (i < 0) return;
    const [l] = S.logs.splice(i, 1); saveLogs();
    if (l.synced) { const d = ls.get('casa_deleted', []); d.push(l.id); ls.set('casa_deleted', d); }
    viewHistory(); sync();
  });
}

let toastT = 0;
function toast(msg, cls = '') {
  let t = $('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.className = 'toast show ' + cls;
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), cls ? 4200 : 1800);
}

// ---------- Navigazione ----------
function route() {
  header(); syncState();
  const invite = readInvite();
  if (invite && (!S.profile || S.profile.key !== invite.key)) { viewWelcome(invite); return; }
  if (invite) history.replaceState(null, '', location.pathname + location.search + '#home');
  if (!S.profile) { viewWelcome(null); return; }
  // Ritorno dall'analisi con la camera
  const res = ls.get('casa_result', null);
  const ret = ls.get('casa_ret', null);
  if (res && ret && res.key === ret.key && Date.now() - res.at < 3 * 3600e3) {
    ls.del('casa_ret');
    const i = S.program?.exercises?.findIndex((e) => e.k === res.key) ?? -1;
    if (i >= 0) { history.replaceState(null, '', '#ex/' + i); viewExercise(i, res); window.scrollTo(0, 0); return; }
  }
  const h = location.hash.slice(1);
  window.scrollTo(0, 0);
  if (h.startsWith('ex/')) return viewExercise(Number(h.slice(3)), ls.get('casa_result', null));
  if (h === 'import') return viewImport();
  if (h === 'record') return viewRecords();
  if (h === 'storico') return viewHistory();
  viewHome();
}
addEventListener('hashchange', route);
route();
sync();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register(new URL(/\.html$/.test(location.pathname) ? 'sw.js' : '..' + '/sw.js', location.href)).catch(() => {});
