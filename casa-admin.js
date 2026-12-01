// Pagina di Vittorio: clienti, link da mandare, come stanno lavorando e i loro record.
const $ = (id) => document.getElementById(id);
const app = $('app');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
let cfg = ls.get('casa_admin', { url: '', pin: '' });
let data = null, demo = false;

const flat = /\.html$/.test(location.pathname) && !/\/admin\.html$/.test(location.pathname);
const clientPage = () => new URL(flat ? 'casa.html' : './', location.href).href;
const b64 = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const inviteLink = (c) => clientPage() + '#c=' + b64(JSON.stringify({ n: c.nome, k: c.chiave, u: cfg.url }));
const newKey = () => { const a = new Uint8Array(12); crypto.getRandomValues(a); return Array.from(a, (x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join(''); };

function dayKey(d) { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; }
const fmtDay = (k) => new Date(k + 'T12:00').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' });
function ago(k) {
  if (!k) return 'mai';
  const d = Math.round((new Date(dayKey(new Date()) + 'T12:00') - new Date(k + 'T12:00')) / 864e5);
  return d <= 0 ? 'oggi' : d === 1 ? 'ieri' : `${d} giorni fa`;
}
function lastDays(n) { const out = [], d = new Date(); d.setDate(d.getDate() - n + 1); for (let i = 0; i < n; i++) { out.push(dayKey(d)); d.setDate(d.getDate() + 1); } return out; }

async function call(body) {
  const r = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, pin: cfg.pin }) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || 'errore');
  return j;
}

function normalize(raw) {
  const logs = (raw.logs || []).map((l) => ({
    id: String(l.id), key: l.chiave, day: String(l.giorno).replace(/^'/, '').slice(0, 10), t: l.ora ? new Date(l.ora).getTime() : 0,
    ex: l.esercizio, k: l.chiave_esercizio, mode: l.modo, sets: +l.serie || 0, reps: +l.ripetizioni || 0, hold: +l.tenuta_s || 0,
    effort: +l.fatica || 0, pain: +l.dolore || 0, note: l.note || '', camReps: l.rip_camera === '' ? null : +l.rip_camera, flags: l.da_correggere ? String(l.da_correggere).split(' | ') : [],
  }));
  const programs = Object.fromEntries((raw.programs || []).map((p) => [p.chiave, p]));
  const clients = (raw.clients || []).filter((c) => c.attivo !== 'no').map((c) => {
    const L = logs.filter((l) => l.key === c.chiave).sort((a, b) => a.day.localeCompare(b.day) || a.t - b.t);
    const days = new Set(L.map((l) => l.day));
    const d7 = lastDays(7), d28 = lastDays(28);
    const L7 = L.filter((l) => d7.includes(l.day));
    return {
      ...c, logs: L, program: programs[c.chiave] || null, last: L.at(-1)?.day || null,
      active7: d7.filter((d) => days.has(d)).length, active28: d28.filter((d) => days.has(d)).length,
      effort7: L7.length ? L7.reduce((s, l) => s + l.effort, 0) / L7.length : null,
      pain7: L7.length ? Math.max(...L7.map((l) => l.pain)) : null,
    };
  });
  clients.sort((a, b) => (b.last || '').localeCompare(a.last || '') || a.nome.localeCompare(b.nome));
  return { clients };
}

async function load() {
  if (demo) { data = normalize(demoData()); return; }
  $('sync').textContent = 'Aggiorno…'; $('sync').className = 'sync wait';
  try { data = normalize(await call({ action: 'dump' })); $('sync').textContent = 'Aggiornato'; $('sync').className = 'sync ok'; }
  catch (e) { $('sync').textContent = ''; throw e; }
}

// ---------- Impostazioni ----------
function viewSetup(err) {
  app.innerHTML = `<section class="card">
    <h1>Programmi a casa</h1>
    <p>Qui vedi come lavorano i clienti a casa: esercizi fatti, fatica, dolore, risultati della camera e record. I dati arrivano nel tuo Foglio Google.</p>
    ${err ? `<p class="flags">${esc(err)}</p>` : ''}
    <h2>Collega il Foglio Google (una volta sola)</h2>
    <ol>
      <li>Su <b>vittoriobodrato2001@gmail.com</b> crea un Foglio Google, per esempio “Movement Lab – Programmi a casa”.</li>
      <li>Nel foglio: <b>Estensioni › Apps Script</b>. Cancella quello che c’è e incolla il codice (bottone qui sotto).</li>
      <li>Nel codice cambia <code>CAMBIA-QUESTO-PIN</code> con un PIN tuo. Salva.</li>
      <li>Scegli la funzione <b>prepara</b> e premi <b>Esegui</b>: Google ti chiede di autorizzare il tuo script.</li>
      <li><b>Distribuisci › Nuova distribuzione › App web</b>. Esegui come: <b>Me</b>. Chi ha accesso: <b>Chiunque</b>. Copia l’URL che finisce con <code>/exec</code>.</li>
    </ol>
    <button id="copyCode">Copia il codice per Apps Script</button>
    <form id="cfg">
      <label>URL dell’app web<input id="url" inputmode="url" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(cfg.url)}" required></label>
      <label>PIN<input id="pin" type="password" autocomplete="current-password" value="${esc(cfg.pin)}" required></label>
      <div class="acts"><button class="primary" type="submit">Collega</button><button type="button" id="demo">Guarda con dati di esempio</button></div>
    </form>
  </section>`;
  $('copyCode').onclick = async () => {
    try { const t = await (await fetch('./casa-foglio-google.txt')).text(); await navigator.clipboard.writeText(t); $('copyCode').textContent = 'Codice copiato'; }
    catch { window.open('./casa-foglio-google.txt', '_blank'); }
  };
  $('demo').onclick = () => { demo = true; start(); };
  $('cfg').onsubmit = async (e) => {
    e.preventDefault();
    cfg = { url: $('url').value.trim(), pin: $('pin').value.trim() }; demo = false;
    if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(cfg.url)) { viewSetup('L’URL deve essere quello dell’app web di Apps Script (script.google.com/…/exec).'); return; }
    ls.set('casa_admin', cfg); start();
  };
}

// ---------- Elenco clienti ----------
function viewList() {
  const C = data.clients;
  app.innerHTML = `${demo ? '<p class="card fine">Dati di esempio: nulla viene salvato. <a href="#" id="exitDemo">Esci</a></p>' : ''}
  <section class="card"><h2>Nuovo cliente</h2>
    <form id="add" class="form2"><label>Nome<input id="nm" required autocomplete="off" placeholder="Nome e cognome"></label><button class="primary" type="submit">Crea il link</button></form>
    <div id="newLink"></div>
  </section>
  <div class="grid">${C.map((c) => {
    const pill = c.pain7 >= 5 ? `<span class="pill bad">Dolore ${c.pain7}/10</span>` : c.active7 >= 3 ? '<span class="pill good">Costante</span>' : c.last ? '' : '<span class="pill">Non ancora iniziato</span>';
    return `<a class="card cl" href="#c/${encodeURIComponent(c.chiave)}"><b>${esc(c.nome)}</b>${pill}
      <div class="m"><span>Ultimo: ${ago(c.last)}</span><span>${c.active7}/7 giorni</span><span>${c.active28}/28 giorni</span>${c.effort7 != null ? `<span>Fatica media ${c.effort7.toFixed(1)}</span>` : ''}<span>${c.program ? esc(c.program.esercizi.length + ' esercizi') : 'Programma non caricato'}</span></div>
      <div class="cal" style="grid-column:1/-1">${calendar(c)}</div></a>`;
  }).join('') || '<p class="pad">Nessun cliente ancora. Crea il primo link qui sopra.</p>'}</div>
  <p class="fine center"><button class="quiet" id="reset">Impostazioni del foglio</button> <button class="quiet" id="reload">Aggiorna</button></p>`;
  if ($('exitDemo')) $('exitDemo').onclick = (e) => { e.preventDefault(); demo = false; start(); };
  $('reset').onclick = () => viewSetup();
  $('reload').onclick = () => start();
  $('add').onsubmit = async (e) => {
    e.preventDefault();
    const nome = $('nm').value.trim(); if (!nome) return;
    const c = { chiave: newKey(), nome };
    try { if (!demo) await call({ action: 'addClient', key: c.chiave, name: nome }); }
    catch (err) { $('newLink').innerHTML = `<p class="flags">${esc(err.message)}</p>`; return; }
    $('newLink').innerHTML = linkBox(c, true);
    wireLink(c);
    $('nm').value = '';
    if (!demo) { await load(); }
  };
}
function calendar(c) {
  const byDay = {};
  for (const l of c.logs) { const d = (byDay[l.day] ??= { n: 0, pain: 0 }); d.n++; d.pain = Math.max(d.pain, l.pain); }
  return lastDays(28).map((d) => `<i class="${byDay[d] ? (byDay[d].pain >= 5 ? 'pain' : 'on') : ''}" title="${fmtDay(d)}${byDay[d] ? ': ' + byDay[d].n + ' esercizi' : ''}"></i>`).join('');
}
function linkBox(c, fresh) {
  const link = inviteLink(c);
  const msg = `Ciao ${c.nome.split(' ')[0]}, questo è il link per il tuo programma di esercizi a casa. Aprilo dal telefono, poi carica il PDF che ti ho mandato da Physitrack: ${link}`;
  return `<div class="card" style="margin-top:.6rem">${fresh ? `<p><b>Link per ${esc(c.nome)}</b></p>` : ''}
    <div class="linkbox" id="lk">${esc(link)}</div>
    <div class="acts"><button id="cp">Copia il link</button><a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">Manda su WhatsApp</a></div>
    <p class="fine">Il link è personale: chi lo apre segna gli allenamenti a nome di ${esc(c.nome)}.</p></div>`;
}
function wireLink(c) {
  $('cp').onclick = async () => { try { await navigator.clipboard.writeText(inviteLink(c)); $('cp').textContent = 'Copiato'; } catch { getSelection().selectAllChildren($('lk')); } };
}

// ---------- Scheda del cliente ----------
function viewClient(key) {
  const c = data.clients.find((x) => x.chiave === key);
  if (!c) { location.hash = ''; return; }
  const ex = c.program?.esercizi || [];
  const keys = new Map(ex.map((e) => [e.k, e]));
  for (const l of c.logs) if (!keys.has(l.k)) keys.set(l.k, { k: l.k, name: l.ex });
  const rows = [...keys.values()].map((e) => {
    const L = c.logs.filter((l) => l.k === e.k);
    const presc = [e.sets ? e.sets + ' serie' : '', e.reps ? e.reps + (e.repsMax ? '–' + e.repsMax : '') + ' rip' : '', e.hold ? e.hold + ' s' : ''].filter(Boolean).join(' × ');
    const best = L.length ? Math.max(...L.map((l) => l.reps)) : 0;
    const vol = L.length ? Math.max(...L.map((l) => l.sets * l.reps)) : 0;
    const hold = L.length ? Math.max(...L.map((l) => l.hold)) : 0;
    const cam = L.filter((l) => l.camReps != null);
    const flags = [...new Set(cam.flatMap((l) => l.flags))];
    const pain = L.length ? Math.max(...L.map((l) => l.pain)) : 0;
    return `<tr><td><b>${esc(e.name)}</b>${e.protocol ? '<br><span class="u">camera</span>' : ''}</td><td>${esc(presc || '–')}</td><td>${L.length}</td><td>${L.length ? ago(L.at(-1).day) : '–'}</td>
      <td>${best || '–'}${vol ? ` <span class="u">(tot ${vol})</span>` : ''}${hold ? `<br>${hold} s` : ''}</td><td>${cam.length ? Math.max(...cam.map((l) => l.camReps)) : '–'}</td>
      <td>${pain ? `<span class="pill ${pain >= 5 ? 'bad' : ''}">${pain}</span>` : '0'}</td><td>${flags.map(esc).join('<br>') || ''}</td></tr>`;
  }).join('');
  app.innerHTML = `<a class="back" href="#">← Tutti i clienti</a>
  <section class="card"><h1>${esc(c.nome)}</h1>
    <p class="fine">${c.program ? `Programma: <b>${esc(c.program.titolo || '–')}</b>, caricato ${c.program.aggiornato ? new Date(c.program.aggiornato).toLocaleDateString('it-IT') : ''}` : 'Non ha ancora caricato il programma.'}</p>
    <div class="recs"><div><b>${ago(c.last)}</b><span>ultimo allenamento</span></div><div><b>${c.active7}/7</b><span>giorni attivi, ultima settimana</span></div><div><b>${c.active28}/28</b><span>giorni attivi, ultime 4 settimane</span></div>
      <div><b>${c.effort7 != null ? c.effort7.toFixed(1) : '–'}</b><span>fatica media (7 giorni)</span></div><div><b>${c.pain7 ?? '–'}</b><span>dolore massimo (7 giorni)</span></div></div>
    <div class="cal">${calendar(c)}</div><p class="fine">Ultime 4 settimane: verde = allenato, rosso = dolore 5 o più.</p>
  </section>
  <section class="card"><h2>Esercizi e record</h2><div class="tw"><table><thead><tr><th>Esercizio</th><th>Assegnato</th><th>Fatto</th><th>Ultima volta</th><th>Record rip.</th><th>Rip. camera</th><th>Dolore max</th><th>Da correggere</th></tr></thead><tbody>${rows || '<tr><td colspan="8">Niente ancora.</td></tr>'}</tbody></table></div></section>
  <section class="card"><h2>Allenamenti</h2><div class="tw"><table><thead><tr><th>Giorno</th><th>Esercizio</th><th>Fatto</th><th>Fatica</th><th>Dolore</th><th>Note</th></tr></thead><tbody>
    ${c.logs.slice().reverse().slice(0, 120).map((l) => `<tr><td>${fmtDay(l.day)}</td><td>${esc(l.ex)}${l.mode === 'camera' ? ' <span class="u">camera</span>' : ''}</td><td>${l.sets}×${l.reps}${l.hold ? ` · ${l.hold} s` : ''}${l.camReps != null ? `<br><span class="u">camera: ${l.camReps} rip</span>` : ''}</td><td>${l.effort}</td><td>${l.pain >= 5 ? `<span class="pill bad">${l.pain}</span>` : l.pain}</td><td>${esc(l.note)}${l.flags.length ? `<br><span class="u">${l.flags.map(esc).join(', ')}</span>` : ''}</td></tr>`).join('') || '<tr><td colspan="6">Niente ancora.</td></tr>'}
  </tbody></table></div></section>
  <section class="card"><h2>Link del cliente</h2>${linkBox(c)}<p><button class="quiet" id="rm" style="color:var(--warn)">Disattiva questo cliente</button></p></section>`;
  wireLink(c);
  $('rm').onclick = async () => {
    if ($('rm').dataset.sure !== '1') { $('rm').dataset.sure = '1'; $('rm').textContent = 'Premi ancora per disattivare: il link smetterà di funzionare'; return; }
    try { if (!demo) await call({ action: 'removeClient', key: c.chiave }); else data.clients = data.clients.filter((x) => x !== c); if (!demo) await load(); location.hash = ''; }
    catch (err) { $('rm').textContent = err.message; }
  };
}

// ---------- Dati di esempio ----------
function demoData() {
  const names = [['Cliente di prova A', 'demoaaaaaaaaaaaa'], ['Cliente di prova B', 'demobbbbbbbbbbbb'], ['Cliente di prova C', 'democcccccccccccc']];
  const exs = [
    { k: 'affondo-laterale', name: 'Affondo laterale', sets: 2, reps: 10, repsMax: 20 },
    { k: 'squat', name: 'Da squat con kettlebell a overhead press', sets: 2, reps: 10, repsMax: 20, protocol: 'squat' },
    { k: 'bird-dog', name: 'Bird dog', sets: 2, reps: 10, repsMax: 20 },
    { k: 'affondo-punte', name: 'Affondo sulle punte', sets: 2, reps: 10, repsMax: 20, protocol: 'lunge' },
  ];
  const logs = []; let id = 0;
  const pattern = [[1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 0, 1], [0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0]];
  lastDays(28).forEach((d, i) => pattern.forEach((p, ci) => {
    if (!p[i]) return;
    exs.forEach((e, j) => {
      if (ci === 1 && j > 1) return;
      const reps = 10 + Math.min(10, Math.floor(i / 3)) - ci * 2;
      const cam = e.protocol && i % 3 === 0;
      logs.push({ id: 'd' + id++, chiave: names[ci][1], giorno: d, ora: new Date(d + 'T18:30').toISOString(), esercizio: e.name, chiave_esercizio: e.k, modo: cam ? 'camera' : 'manuale',
        serie: 2, ripetizioni: reps, tenuta_s: 0, fatica: 4 + (j % 3), dolore: ci === 1 && i > 24 ? 6 : j === 0 && ci === 0 && i === 26 ? 2 : 0, note: ci === 1 && i > 24 ? 'Fastidio al ginocchio destro' : '',
        rip_camera: cam ? reps : '', da_correggere: cam && i % 2 ? 'Ginocchio verso l’interno' : '' });
    });
  }));
  return {
    clients: names.map(([nome, chiave]) => ({ chiave, nome, creato: new Date().toISOString(), attivo: 'sì' })),
    logs,
    programs: names.slice(0, 2).map(([nome, chiave]) => ({ chiave, cliente: nome, titolo: 'Programma Anche & Braccia', aggiornato: new Date().toISOString(), esercizi: exs })),
  };
}

async function start() {
  if (!cfg.url && !demo) { viewSetup(); return; }
  app.innerHTML = '<section class="card center"><div class="spin"></div><p>Carico i dati dal foglio…</p></section>';
  try { await load(); route(); }
  catch (e) { viewSetup('Non riesco a leggere il foglio: ' + e.message); }
}
function route() {
  if (!data) return;
  const h = location.hash.slice(1);
  if (h.startsWith('c/')) viewClient(decodeURIComponent(h.slice(2)));
  else viewList();
  scrollTo(0, 0);
}
addEventListener('hashchange', route);
start();
