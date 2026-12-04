// Scheda del cliente: unire e dividere le analisi, e report unico di più analisi (anche di programmi diversi).
import { MODULE_NAMES, saveAnalysisDoc, deleteAnalysisDoc, getAnalysisDoc, assignAnalyses, clientNames } from './data.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dayTime = (ms) => new Date(ms).toLocaleString('it-IT', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const VIEW = { side: 'Vista laterale', front: 'Vista frontale', rear: 'Vista posteriore' };
const VC = { eo: 'In piedi, occhi aperti', ec: 'In piedi, occhi chiusi', abd: 'Braccia di lato', armL: 'Braccio sinistro', armR: 'Braccio destro', sq2: 'Squat', ohs: 'Overhead squat', slL: 'Equilibrio piede sinistro', slR: 'Equilibrio piede destro', sqL: 'Squat una gamba sinistra', sqR: 'Squat una gamba destra' };

/* ---------- le singole prove di ogni analisi ---------- */
// Ogni prova ha una chiave: posizione nell'elenco (Movimento, Stabilometria) o nome (viste, prove della valutazione).
export function unitsOf(mod, doc) {
  if (mod === 'movimento') return (doc.sets ?? []).map((s, i) => ({ key: String(i), label: `${s.name ?? 'Esercizio'}${s.view ? `, ${VIEW[s.view]?.replace('Vista ', 'vista ') ?? s.view}` : ''}` }));
  if (mod === 'stabilometria') return (doc.tests ?? []).map((t, i) => ({ key: String(i), label: t.label ?? `Prova ${i + 1}` }));
  if (mod === 'corsa' || mod === 'bici') return Object.keys(doc.views ?? {}).filter((k) => doc.views[k]).map((k) => ({ key: k, label: VIEW[k] ?? k }));
  if (mod === 'valutazione') return Object.keys(doc.tests ?? {}).map((k) => ({ key: k, label: VC[k] ?? k }));
  return [];
}
const isArrayMod = (mod) => mod === 'movimento' || mod === 'stabilometria';
const field = (mod) => (mod === 'movimento' ? 'sets' : mod === 'corsa' || mod === 'bici' ? 'views' : 'tests');
function pick(mod, doc, keys) {
  const f = field(mod), src = doc[f];
  if (isArrayMod(mod)) return src.filter((_, i) => keys.includes(String(i)));
  return Object.fromEntries(Object.entries(src).filter(([k]) => keys.includes(k)));
}
const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));
function freeId(taken, from) { let id = from; while (taken.has(id)) id++; taken.add(id); return id; }

// Unisce più analisi dello stesso programma nella più vecchia. Se due hanno la stessa prova (stessa vista o
// stessa prova della valutazione) resta quella più recente. Restituisce l'id dell'analisi risultante.
export async function mergeAnalyses(list) {
  const mod = list[0].mod;
  const docs = (await Promise.all(list.map((a) => getAnalysisDoc(mod, a.id)))).filter(Boolean).sort((a, b) => a.createdAt - b.createdAt);
  const base = clone(docs[0]), f = field(mod), replaced = [];
  for (const d of docs.slice(1)) {
    if (isArrayMod(mod)) base[f] = [...(base[f] ?? []), ...clone(d[f] ?? [])];
    else for (const [k, v] of Object.entries(d[f] ?? {})) { if (!v) continue; if (base[f]?.[k]) replaced.push(k); base[f] = { ...(base[f] ?? {}), [k]: clone(v) }; }
    if (d.simulated) base.simulated = true;
  }
  if (mod === 'movimento') base.sets.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  base.mergedFrom = [...(base.mergedFrom ?? []), ...docs.slice(1).map((d) => d.id)];
  await saveAnalysisDoc(mod, base);
  for (const d of docs.slice(1)) await deleteAnalysisDoc(mod, d.id);
  return { id: base.id, replaced: replaced.map((k) => unitsOf(mod, { [f]: { [k]: 1 } })[0]?.label ?? k) };
}

// Sposta le prove scelte in una nuova analisi, con la stessa data e la stessa persona.
export async function splitAnalysis(a, keys, takenIds) {
  const mod = a.mod, doc = await getAnalysisDoc(mod, a.id); if (!doc) throw new Error('Analisi non trovata');
  const all = unitsOf(mod, doc).map((u) => u.key), stay = all.filter((k) => !keys.includes(k));
  if (!keys.length || !stay.length) throw new Error('Lascia almeno una prova in ciascuna delle due analisi.');
  if (mod === 'bici') throw new Error('Le analisi della bici non si dividono: la vista laterale serve a entrambe.');
  const f = field(mod), out = clone(doc);
  out.id = freeId(takenIds, doc.id + 1); out[f] = clone(pick(mod, doc, keys)); out.splitFrom = doc.id;
  doc[f] = pick(mod, doc, stay);
  await saveAnalysisDoc(mod, doc); await saveAnalysisDoc(mod, out);
  return out.id;
}

/* ---------- pannello nella scheda ---------- */
export function manageHtml(list, title = 'Unisci, dividi, assegna, report unico') {
  if (!list.length) return '';
  return `<section class="sheet-sec no-print manage" id="manage"><h2>${esc(title)}</h2>
    <p class="fine">Spunta le analisi. <b>Report unico</b>: un solo PDF con i report scelti, anche di programmi diversi. <b>Unisci</b>: più analisi dello stesso programma diventano una. <b>Dividi</b>: sposti alcune prove di un’analisi in una nuova. <b>Assegna a un cliente</b>: sposti le analisi a un altro cliente, anche nuovo.</p>
    <div class="tablewrap"><table class="metrics"><thead><tr><th></th><th>Data</th><th>Programma</th><th>Prove</th></tr></thead><tbody>
    ${list.map((a) => `<tr><td><input type="checkbox" class="mg-pick" data-k="${a.mod}:${a.id}" aria-label="Scegli ${esc(MODULE_NAMES[a.mod])} del ${dayTime(a.at)}"></td><td class="nowrap">${dayTime(a.at)}</td><td>${esc(MODULE_NAMES[a.mod])}</td><td class="fine">${unitsOf(a.mod, a.doc).map((u) => esc(u.label)).join(' · ')}</td></tr>`).join('')}
    </tbody></table></div>
    <div class="rep-actions mg-actions"><button type="button" id="mgReport" class="primary" disabled>Report unico</button><button type="button" id="mgMerge" disabled>Unisci</button><button type="button" id="mgSplit" disabled>Dividi</button><button type="button" id="mgAssign" disabled>Assegna a un cliente</button><span class="fine" id="mgMsg" aria-live="polite"></span></div>
    <div id="mgSplitBox"></div></section>`;
}
export function bindManage(root, list, reload) {
  const box = root.querySelector('#manage'); if (!box) return;
  const msg = (t) => { box.querySelector('#mgMsg').textContent = t; };
  const chosen = () => [...box.querySelectorAll('.mg-pick:checked')].map((x) => list.find((a) => `${a.mod}:${a.id}` === x.dataset.k)).filter(Boolean);
  const upd = () => {
    const c = chosen(), same = c.length >= 2 && c.every((a) => a.mod === c[0].mod);
    box.querySelector('#mgReport').disabled = c.length < 1;
    box.querySelector('#mgAssign').disabled = c.length < 1;
    box.querySelector('#mgMerge').disabled = !same;
    box.querySelector('#mgSplit').disabled = !(c.length === 1 && unitsOf(c[0].mod, c[0].doc).length >= 2 && c[0].mod !== 'bici');
    box.querySelector('#mgReport').textContent = c.length > 1 ? `Report unico (${c.length})` : 'Report unico';
    msg(c.length >= 2 && !same ? 'Si possono unire solo analisi dello stesso programma.' : c.length === 1 && c[0].mod === 'bici' ? 'Le analisi della bici non si dividono.' : '');
    box.querySelector('#mgSplitBox').innerHTML = '';
  };
  box.querySelectorAll('.mg-pick').forEach((x) => { x.onchange = upd; });
  box.querySelector('#mgAssign').onclick = async () => {
    const c = chosen(), names = await clientNames().catch(() => []);
    box.querySelector('#mgSplitBox').innerHTML = `<form class="mg-split" id="mgAssignForm" autocomplete="off"><p><b>A quale cliente assegno ${c.length === 1 ? 'l’analisi' : `le ${c.length} analisi`}?</b> Scrivi un nome nuovo per creare il cliente.</p>
      <div class="mg-assign"><label>Nome e cognome <input id="mgName" list="mgNames" required></label><datalist id="mgNames">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <label>Anno di nascita <input id="mgBirth" type="number" inputmode="numeric"></label><label>Altezza cm <input id="mgHeight" type="number" inputmode="numeric"></label></div>
      <div class="rep-actions"><button class="primary">Assegna</button></div></form>`;
    const f = box.querySelector('#mgAssignForm'); f.querySelector('#mgName').focus();
    f.onsubmit = async (e) => {
      e.preventDefault();
      try { const n = await assignAnalyses(c, f.querySelector('#mgName').value, { birth: f.querySelector('#mgBirth').value, height: f.querySelector('#mgHeight').value }); location.hash = `#cliente/${encodeURIComponent(n)}`; }
      catch (err) { msg(err.message); }
    };
  };
  box.querySelector('#mgReport').onclick = () => { const c = chosen().sort((a, b) => a.at - b.at); location.hash = `#unico/${c.map((a) => `${a.mod}:${a.id}`).join(',')}`; };
  box.querySelector('#mgMerge').onclick = async (e) => {
    const c = chosen(), b = e.currentTarget;
    if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = `Conferma: unisci ${c.length} analisi`; msg('Le analisi diventano una sola, con la data della più vecchia.'); return; }
    try { const r = await mergeAnalyses(c); await reload(); const m = root.querySelector('#mgMsg'); if (m) m.textContent = r.replaced.length ? `Unite. Prove presenti due volte, tenuta la più recente: ${r.replaced.join(', ')}.` : 'Analisi unite.'; }
    catch (err) { msg(`Non riuscito: ${err.message}`); }
  };
  box.querySelector('#mgSplit').onclick = () => {
    const a = chosen()[0], units = unitsOf(a.mod, a.doc);
    box.querySelector('#mgSplitBox').innerHTML = `<div class="mg-split"><p><b>Quali prove sposto in una nuova analisi?</b></p>${units.map((u) => `<label class="mg-unit"><input type="checkbox" value="${esc(u.key)}"> ${esc(u.label)}</label>`).join('')}
      <div class="rep-actions"><button type="button" id="mgDoSplit" class="primary">Sposta in una nuova analisi</button><button type="button" id="mgEach">Una analisi per ogni prova</button></div></div>`;
    const go = async (keysList) => {
      try { const taken = new Set(list.filter((x) => x.mod === a.mod).map((x) => x.id)); let cur = { ...a }; for (const keys of keysList) await splitAnalysis(cur, keys, taken); await reload(); const m = root.querySelector('#mgMsg'); if (m) m.textContent = 'Analisi divisa.'; }
      catch (err) { msg(err.message); }
    };
    box.querySelector('#mgDoSplit').onclick = () => go([[...box.querySelectorAll('.mg-unit input:checked')].map((x) => x.value)]);
    // una per prova: si sposta una prova alla volta finché nell'originale ne resta una
    box.querySelector('#mgEach').onclick = async () => {
      try {
        const taken = new Set(list.filter((x) => x.mod === a.mod).map((x) => x.id));
        for (;;) { const d = await getAnalysisDoc(a.mod, a.id), u = unitsOf(a.mod, d); if (u.length < 2) break; await splitAnalysis(a, [u.at(-1).key], taken); }
        await reload(); const m = root.querySelector('#mgMsg'); if (m) m.textContent = 'Una analisi per ogni prova.';
      } catch (err) { msg(err.message); }
    };
  };
}

/* ---------- report unico ---------- */
// Ogni report viene aperto dal suo programma in una cornice nascosta, poi copiato nella pagina dentro un
// contenitore isolato con i suoi stili, così i programmi non si disturbano a vicenda.
const cssCache = new Map();
async function cssOf(href) {
  if (!cssCache.has(href)) cssCache.set(href, fetch(href).then((r) => r.text()).then((t) => t.replace(/:root\b/g, ':host').replace(/(^|[\s,}])(html|body)(?=[\s,{.:[])/g, '$1:host')).catch(() => ''));
  return cssCache.get(href);
}
function waitFor(test, ms = 20000) { return new Promise((res) => { const t0 = performance.now(); (function f() { let ok = false; try { ok = test(); } catch { ok = false; } if (ok || performance.now() - t0 > ms) res(ok); else setTimeout(f, 150); })(); }); }
async function capture(host, mod, id, frames) {
  const fr = document.createElement('iframe');
  fr.setAttribute('aria-hidden', 'true'); fr.tabIndex = -1;
  fr.style.cssText = 'position:absolute;left:-12000px;top:0;width:1200px;height:1600px;border:0;';
  fr.src = `${mod}.html#report/${id}`; document.body.append(fr); frames.push(fr);
  await new Promise((r) => { fr.onload = r; });
  const doc = () => fr.contentDocument;
  const ready = await waitFor(() => { const r = doc().getElementById('report'); return r && !r.hidden && r.children.length && r.textContent.trim().length > 60 && !/Caricamento/.test(r.textContent.slice(0, 80)); });
  if (!ready) { host.innerHTML = `<p class="empty">Report non disponibile.</p>`; return; }
  await new Promise((r) => setTimeout(r, 1200)); // grafici e immagini
  const src = doc().getElementById('report');
  const copy = src.cloneNode(true);
  // i disegni su canvas non si copiano: diventano immagini
  const a = src.querySelectorAll('canvas'), b = copy.querySelectorAll('canvas');
  a.forEach((cv, i) => { try { const img = document.createElement('img'); img.src = cv.toDataURL('image/png'); img.className = cv.className; img.style.cssText = cv.style.cssText; img.style.maxWidth = '100%'; img.alt = ''; b[i].replaceWith(img); } catch { /* lasciato com'è */ } });
  copy.querySelectorAll('img').forEach((im) => { if (/^blob:/.test(im.src)) { const o = src.querySelector(`img[src="${im.getAttribute('src')}"]`); try { const c = document.createElement('canvas'); c.width = o.naturalWidth; c.height = o.naturalHeight; c.getContext('2d').drawImage(o, 0, 0); im.src = c.toDataURL('image/jpeg', 0.88); } catch { /* resta */ } } });
  copy.querySelectorAll('.no-print, .rep-actions, script, video, select, button').forEach((x) => x.remove());
  copy.removeAttribute('hidden'); copy.removeAttribute('id');
  const hrefs = [...doc().querySelectorAll('link[rel="stylesheet"]')].map((l) => l.href).filter((h) => !/suitebar\.css/.test(h));
  const styles = (await Promise.all(hrefs.map(cssOf))).join('\n');
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>${styles}\n:host{display:block;background:var(--paper);color:var(--ink)} .page{display:block!important;padding:0!important;max-width:none!important} .report{margin:0;max-width:none} @media print{:host{background:#fff}}</style>`;
  shadow.append(copy);
}
export async function renderUnico(root, arg, { studio = '', person = '' } = {}) {
  const items = String(arg ?? '').split(',').map((s) => { const [mod, id] = decodeURIComponent(s).split(':'); return { mod, id: Number(id) }; }).filter((x) => MODULE_NAMES[x.mod] && x.id);
  if (!items.length) { root.innerHTML = '<p class="empty">Nessuna analisi scelta.</p>'; return; }
  const docs = await Promise.all(items.map((x) => getAnalysisDoc(x.mod, x.id).catch(() => null)));
  const who = person || docs.map((d) => d?.person ?? d?.client?.name).find(Boolean) || '';
  root.innerHTML = `<div class="wide unico">
    <div class="rep-actions no-print"><a class="btn" href="javascript:history.back()">Indietro</a><button id="uPrint" class="primary" disabled>Preparo il report…</button></div>
    <header class="rep-head"><div><div class="studio-line">${esc(studio)}</div><h1>${esc(who || 'Report unico')}</h1>
      <p>Report unico: ${items.map((x, i) => `${esc(MODULE_NAMES[x.mod])}${docs[i] ? `, ${dayTime(docs[i].createdAt)}` : ''}`).join(' · ')}</p></div></header>
    ${items.map((x, i) => `<section class="unico-part"><h2 class="unico-title">${i + 1}. ${esc(MODULE_NAMES[x.mod])}${docs[i] ? ` · ${dayTime(docs[i].createdAt)}` : ''}</h2><div class="unico-host" id="u${i}"><p class="fine">Carico…</p></div></section>`).join('')}
  </div>`;
  const frames = [];
  for (let i = 0; i < items.length; i++) { const h = root.querySelector(`#u${i}`); h.innerHTML = ''; await capture(h, items[i].mod, items[i].id, frames); }
  // le cornici restano aperte: tengono valide le immagini che ancora vi rimandano
  const b = root.querySelector('#uPrint'); b.disabled = false; b.textContent = 'Stampa o salva PDF'; b.onclick = () => print();
}
