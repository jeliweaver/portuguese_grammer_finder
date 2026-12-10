{
const E = makeEngine(KB);
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const EX = [['The word como','Where can I learn about the use of the word como?'],['Subjunctive','Where can I find information about the subjunctive?'],['Direct vs indirect objects','What is the difference between indirect and direct object pronouns?'],['Ser vs estar','Ser vs estar'],['Ficar','When do I use ficar?'],['Por or para','Por or para?'],['O que vs qual','O que vs qual'],['lhe','Where is lhe explained?'],['Preterit vs imperfect','Preterit vs imperfect'],['Grammar for the Atonement lesson','What grammar do I need to teach the Atonement?']];
const SRC = {
  pfm:{n:'Portuguese for Missionaries',h:'Brazilian and Continental editions: same pages',c:'var(--pfm)'},
  lg:{n:'Language Guide',h:'Brazil and Continental guides: same pages',c:'var(--lg)'},
  emb:{n:'Embark',h:'TALL Embark app',c:'var(--emb)'},
  seq:{n:'MTC Grammar Sequence',h:'Skill = Embark MTC Task with the same number',c:'var(--seq)'},
  es:{n:'Spanish-edition books',h:'Guía del Idioma Portugués · Vocabulario y frases · Portugués para Misioneros',c:'var(--es)'}
};
let ed = 'all', nat = 'all', last = null, lastQ = '';
try { ed = localStorage.getItem('pgf-ed') || 'all'; nat = localStorage.getItem('pgf-nat') || 'all'; } catch (e) {}
const EYEBROW = {all:'Brazilian and Continental Portuguese', br:'Português do Brasil', pt:'Português europeu e africano'};
function applyTheme() { document.documentElement.dataset.ed = ed; const e = document.getElementById('eyebrow'); if (e) e.textContent = EYEBROW[ed] || EYEBROW.all; }
applyTheme();
const setRadio = (name, v) => { const el = document.querySelector(`input[name=${name}][value=${v}]`); if (el) el.checked = true; };
setRadio('ed', ed); setRadio('nat', nat);

const showEd = e => !e || e === 'all' || ed === 'all' || ed === e;
const pages = p => /[–,\-]/.test(p) ? 'pp.' : 'p.';
const firstNum = p => parseInt(String(p), 10);
const edTag = e => e === 'br' ? '<span class="tag br">Brazil only</span>' : e === 'pt' ? '<span class="tag pt">Continental only</span>' : '';
const isEs = () => nat === 'es';

/* ---- your PDF books: kept in this browser, opened page by page ---- */
const SLOTS = {
  pfmB:{n:'Portuguese for Missionaries', e:'Brazilian edition', short:'Brazilian', long:'Portuguese for Missionaries (Brazilian edition)'},
  pfmC:{n:'Portuguese for Missionaries', e:'Continental edition', short:'Continental', long:'Portuguese for Missionaries (Continental edition)'},
  lgB:{n:'Language Guide', e:'Brazil guide', short:'Brazil guide', long:'Portuguese (Brazil) Language Guide'},
  lgC:{n:'Language Guide', e:'Continental guide', short:'Continental guide', long:'Portuguese Continental Language Guide'},
  lgES:{n:'Guía de Idioma', e:'Spanish to Portuguese', short:'Guía (español)', long:'Guía del Idioma Portugués (Spanish to Portuguese)'},
  vpES:{n:'Vocabulario y frases', e:'Spanish to Portuguese', short:'Vocabulario (español)', long:'Vocabulario y frases para misioneros (Spanish to Portuguese)'}
};
const FALLBACK = {pfmB:{num:9, rom:1}, pfmC:{num:10, rom:0}, lgB:{num:0, rom:0}, lgC:{num:2, rom:0}, lgES:{num:2, rom:0}, vpES:{num:10, rom:2}};
const ROM = ['i','ii','iii','iv','v','vi','vii','viii','ix','x','xi','xii','xiii','xiv','xv'];
const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/';
const BK = {};
let pending = null, dl = null, cur = null;

const IDB = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    try { const r = indexedDB.open('pgf-books', 1); r.onupgradeneeded = () => { r.result.createObjectStore('meta'); r.result.createObjectStore('data'); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }
    catch (e) { rej(e); }
  }));
  const tx = async (st, mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction(st, mode); const r = fn(t.objectStore(st)); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
  return {get:(st, k) => tx(st, 'readonly', s => s.get(k)), put:(st, k, v) => tx(st, 'readwrite', s => s.put(v, k)), del:(st, k) => tx(st, 'readwrite', s => s.delete(k)), keys:st => tx(st, 'readonly', s => s.getAllKeys())};
})();
const metaOf = b => ({name:b.name, n:b.n, map:b.map, est:b.est, shift:b.shift || 0, size:b.size, at:b.at});

const loadScript = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load the PDF reader. Check your internet connection and try again.')); document.head.appendChild(s); });
let pdfjsP = null, libP = null;
const getPdfjs = () => pdfjsP || (pdfjsP = loadScript(CDN + 'pdf.js/3.11.174/pdf.min.js').then(() => loadScript(CDN + 'pdf.js/3.11.174/pdf.worker.min.js')).then(() => window.pdfjsLib).catch(e => { pdfjsP = null; throw e; }));
const getLib = () => libP || (libP = loadScript(CDN + 'pdf-lib/1.17.1/pdf-lib.min.js').then(() => window.PDFLib).catch(e => { libP = null; throw e; }));
const openDoc = async bytes => (await getPdfjs()).getDocument({data: bytes.slice(), isEvalSupported: false}).promise;
const bookBytes = async s => { const b = BK[s]; if (!b.bytes) { const d = await IDB.get('data', s); if (!d) throw new Error('This book is no longer stored in this browser. Add it again under “Your PDF books”.'); b.bytes = new Uint8Array(d); } return b.bytes; };
const bookDoc = async s => { const b = BK[s]; if (!b.doc) b.doc = await openDoc(await bookBytes(s)); return b.doc; };

/* printed page numbers: read each page's text and line up the numbers printed on it */
const pageCands = items => {
  const out = new Set();
  items.forEach(it => {
    let s = String(it.str || '').trim();
    if (!s) return;
    if (/^[\x13-\x1c]{1,3}$/.test(s)) s = [...s].map(c => String.fromCharCode(c.charCodeAt(0) + 29)).join('');
    const m = s.match(/^(\d{1,3})$/) || s.match(/^(\d{1,3})\s*(?:Language Guide|Gu[ií]a|Portugu[eé]s$)/i) || s.match(/(?:Language Guide|Gu[ií]a del Idioma) Portugu\S* 20\d\d\s*(\d{1,3})$/i) || s.match(/^Portugu[eé]s\s*(\d{1,3})$/i);
    if (m) out.add(+m[1]); else if (/^[ivx]{1,5}$/i.test(s) && ROM.includes(s.toLowerCase())) out.add(s.toLowerCase());
  });
  return [...out];
};
const align = (cands, minV) => {
  const v = {};
  cands.forEach((cs, k) => cs.forEach(c => { const d = k + 1 - c; if (d >= 0) v[d] = (v[d] || 0) + 1; }));
  const dom = new Set(Object.keys(v).map(Number).filter(d => v[d] >= minV));
  const map = {}; let prev = null;
  cands.forEach((cs, k) => {
    let best = null, sc = -1;
    cs.forEach(c => { const d = k + 1 - c; if (!dom.has(d) || c in map) return; const x = (d === prev ? 1e6 : 0) + v[d]; if (x > sc) { sc = x; best = c; } });
    if (best != null) { map[best] = k + 1; prev = k + 1 - best; }
  });
  return map;
};
const fillGaps = (map, max, n) => {
  const used = new Set(Object.values(map)); let est = 0;
  for (let p = 1; p <= max; p++) {
    if (p in map) continue;
    let q = p - 1; while (q >= 1 && !(q in map)) q--;
    let i = q >= 1 ? map[q] + (p - q) : null;
    if (i == null || i > n || used.has(i)) { let r = p + 1; while (r <= max && !(r in map)) r++; i = r <= max ? map[r] - (r - p) : null; }
    if (i >= 1 && i <= n && !used.has(i)) { map[p] = i; used.add(i); est++; }
  }
  return est;
};
const buildMap = (cands, n) => {
  const nums = cands.map(cs => cs.filter(c => typeof c === 'number' && c >= 1 && c <= n));
  const num = align(nums, Math.max(3, Math.floor(n * 0.05)));
  const roms = cands.map((cs, k) => k < 20 ? cs.filter(c => typeof c === 'string').map(c => ROM.indexOf(c) + 1) : []);
  const r = align(roms, 2), rom = {};
  Object.keys(r).forEach(x => { rom[ROM[x - 1]] = r[x]; });
  const ks = Object.keys(num).map(Number);
  const est = ks.length ? fillGaps(num, Math.max(...ks), n) : 0;
  return {map:{num, rom}, est, found: ks.length};
};
const resolve = (s, lab) => {
  const b = BK[s], f = FALLBACK[s];
  let i;
  if (typeof lab === 'number') {
    i = b.map.num[lab];
    if (i == null) { const ks = Object.keys(b.map.num).map(Number); if (ks.length) { const mx = Math.max(...ks); if (lab > mx) i = b.map.num[mx] + lab - mx; } else i = lab + f.num; }
  } else { i = b.map.rom[lab]; if (i == null) i = ROM.indexOf(lab) + 1 + f.rom; }
  if (i == null) return null;
  i += b.shift || 0;
  return i >= 1 && i <= b.n ? i : null;
};
const expand = (pp, plus) => {
  const out = [];
  String(pp).split(/\s*,\s*/).forEach(part => {
    const m = part.match(/^([0-9]+|[ivx]+)\s*[–-]\s*([0-9]+|[ivx]+)$/i);
    if (m) {
      const rom = /^[ivx]/i.test(m[1]), a = rom ? ROM.indexOf(m[1].toLowerCase()) + 1 : +m[1], b = rom ? ROM.indexOf(m[2].toLowerCase()) + 1 : +m[2];
      for (let x = a; x <= b && x - a < 60; x++) out.push(rom ? ROM[x - 1] : x);
    } else if (/^\d+$/.test(part)) { const x = +part; out.push(x); for (let k = 1; k <= (plus || 0); k++) out.push(x + k); }
    else if (ROM.includes(part.toLowerCase())) out.push(part.toLowerCase());
  });
  return out;
};
const identify = (t12, t14, fname) => {
  const f = fname.toLowerCase(), a = t12.toLowerCase(), b = t14.toLowerCase();
  if (/vocabulario\s+y\s+frases/.test(a) || (!/for\s+missionaries|language\s+guide|gu[ií]a/.test(b) && /(^|[^a-z])vp([^a-z]|$)|vocab/.test(f))) return 'vpES';
  if (/gu[ií]a\s+de(l)?\s+(idioma|lenguaje)/.test(b) || /idioma portugu[eé]s/.test(b) || (!/for\s+missionaries|language\s+guide/.test(b) && /spanish|espa[nñ]ol|gu[ií]a/.test(f))) return 'lgES';
  const kind = /for\s+missionaries/.test(b) ? 'pfm' : /language\s+guide/.test(b) ? 'lg' : /missionar/.test(f) ? 'pfm' : /guide/.test(f) ? 'lg' : null;
  if (!kind) return null;
  return kind + (/continental/.test(a) || /continental/.test(f) ? 'C' : 'B');
};

const msg = t => { $('#bk-msg').textContent = t; if (!$('#pv').hidden && cur && cur.loading) $('#pv-body').innerHTML = `<p class="pv-st">${esc(t)}</p>`; };
const sizeTxt = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB';
const relSlots = () => nat === 'es' ? ['lgES', 'vpES'] : nat === 'en' ? ['pfmB', 'pfmC', 'lgB', 'lgC'] : Object.keys(SLOTS);
function renderBooks() {
  const rel = relSlots(), have = rel.filter(s => BK[s]);
  $('#bk-st').textContent = have.length === rel.length ? (rel.length === 2 ? 'Both Spanish books added. Page buttons open straight to the pages.' : `All ${rel.length} added. Page buttons open straight to the pages.`) : have.length ? `${have.length} of ${rel.length} added` : 'Add them once to open any result’s pages with no sign-in';
  $('#bk-list').innerHTML = Object.keys(SLOTS).filter(s => rel.includes(s) || BK[s]).map(s => { const b = BK[s];
    return `<li><b>${esc(SLOTS[s].n)} · ${esc(SLOTS[s].e)}</b>${b ? `<span class="ok">Ready · ${b.n} pages</span><span class="fn">${esc(b.name)} · ${sizeTxt(b.size || 0)}</span><button type="button" data-rm="${s}">Remove from this browser</button>` : '<span class="no">Not added yet</span>'}</li>`; }).join('');
}
function rerender() { if (last) { const st = $('#status').innerHTML; render(last, lastQ, false, lastForce); if (/^Topic:/.test(st)) $('#status').innerHTML = st; } }

async function addFiles(files, want) {
  files = [...files].filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
  if (!files.length) { msg('Those files aren’t PDFs. Choose the PDF books.'); return; }
  const done = [], fail = [];
  try { await getPdfjs(); } catch (e) { msg(e.message); return; }
  for (const f of files) {
    try {
      msg(`Reading ${f.name}…`);
      const bytes = new Uint8Array(await f.arrayBuffer());
      const doc = await openDoc(bytes), n = doc.numPages, cands = [];
      let t12 = '', t14 = '';
      for (let i = 1; i <= n; i++) {
        const pg = await doc.getPage(i), tc = await pg.getTextContent();
        if (i <= 4) { const t = tc.items.map(x => x.str).join(' '); t14 += ' ' + t; if (i <= 2) t12 += ' ' + t; }
        cands.push(pageCands(tc.items)); pg.cleanup();
        if (i % 12 === 0 || i === n) msg(`Finding the page numbers in ${f.name}: page ${i} of ${n}`);
      }
      const s = identify(t12, t14, f.name) || want;
      if (!s) { fail.push(`${f.name} (it doesn’t look like Portuguese for Missionaries, a Language Guide, the Guía de Idioma or Vocabulario y frases)`); doc.destroy(); continue; }
      const m = buildMap(cands, n);
      if (BK[s] && BK[s].doc) BK[s].doc.destroy();
      BK[s] = {name:f.name, n, map:m.map, est:m.est, found:m.found, shift:0, size:bytes.length, at:Date.now(), bytes, doc};
      try { await IDB.put('data', s, bytes.buffer); await IDB.put('meta', s, metaOf(BK[s])); BK[s].saved = true; } catch (e) { BK[s].saved = false; }
      done.push(s);
    } catch (e) { fail.push(`${f.name} (${e && e.message ? e.message : 'could not be read'})`); }
  }
  renderBooks(); rerender();
  const unsaved = done.filter(s => !BK[s].saved);
  msg([done.length ? 'Added: ' + done.map(s => SLOTS[s].long).join(', ') + '.' : '', unsaved.length ? 'This browser wouldn’t store them, so you’ll need to add them again next visit.' : '', fail.length ? 'Not added: ' + fail.join('; ') + '.' : ''].filter(Boolean).join(' '));
  if (pending) {
    const p = pending; pending = null;
    if (BK[p.s]) openPages(p);
    else { if (!$('#pv').hidden) closeViewer(); $('#books').open = true; $('#books').scrollIntoView({behavior:'smooth', block:'start'}); }
  }
}

/* page viewer */
let lastFocus = null, renderTok = 0;
function closeViewer() { $('#pv').hidden = true; document.body.style.overflow = ''; renderTok++; cur = null; if (lastFocus) lastFocus.focus(); }
async function openPages(o) {
  const b = BK[o.s];
  if (!$('#pv').hidden) renderTok++; else lastFocus = document.activeElement;
  cur = {s:o.s, pp:o.pp, plus:o.plus, w:o.w, loading:true, idx:[]};
  $('#pv-k').textContent = `${SLOTS[o.s].n} · ${SLOTS[o.s].e}`;
  $('#pv-t').textContent = `${o.w ? o.w + ' · ' : ''}${pages(o.pp)} ${o.pp}`;
  $('#pv').hidden = false; document.body.style.overflow = 'hidden'; $('#pv-x').focus();
  $('#pv-save').hidden = !dl; $('#pv-save').textContent = 'Save these pages (PDF)';
  $('#pv-foot').hidden = !b;
  if (!b) { $('#pv-body').innerHTML = '<p class="pv-st">Waiting for the PDF…</p>'; return; }
  const tok = ++renderTok, labs = expand(o.pp, o.plus), pairs = [];
  labs.forEach(l => { const i = resolve(o.s, l); if (i && !pairs.some(x => x[1] === i)) pairs.push([l, i]); });
  cur.idx = pairs.map(x => x[1]);
  $('#pv-info').textContent = pairs.length ? `PDF page${pairs.length > 1 ? 's' : ''} ${pairs[0][1]}${pairs.length > 1 ? '–' + pairs[pairs.length - 1][1] : ''} of ${b.n}` : '';
  if (!pairs.length) { $('#pv-body').innerHTML = `<p class="pv-st">This copy doesn’t have printed page ${esc(o.pp)}. If it’s the wrong book, remove it under “Your PDF books” and add the right one.</p>`; cur.loading = false; return; }
  $('#pv-body').innerHTML = '<p class="pv-st">Opening the pages…</p>';
  let doc;
  try { doc = await bookDoc(o.s); } catch (e) { if (tok === renderTok) $('#pv-body').innerHTML = `<p class="pv-st">${esc(e.message || 'Could not open this PDF.')}</p>`; return; }
  if (tok !== renderTok) return;
  cur.loading = false;
  $('#pv-body').innerHTML = pairs.map(([l, i], k) => `<figure><div class="pv-ph" data-k="${k}">Loading page ${esc(l)}…</div><figcaption>Printed page ${esc(l)}</figcaption></figure>`).join('');
  const w = Math.min($('#pv-body').clientWidth - 32, 860), dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cv = document.createElement('canvas');
  for (let k = 0; k < pairs.length; k++) {
    if (tok !== renderTok) return;
    try {
      const pg = await doc.getPage(pairs[k][1]), vp1 = pg.getViewport({scale:1}), vp = pg.getViewport({scale: w * dpr / vp1.width});
      cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      await pg.render({canvasContext: ctx, viewport: vp}).promise;
      const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.88));
      if (tok !== renderTok) return;
      const ph = $('#pv-body').querySelector(`[data-k="${k}"]`);
      if (ph && blob) { const img = new Image(); img.alt = `Printed page ${pairs[k][0]}`; img.width = vp.width / dpr; img.height = vp.height / dpr; img.src = URL.createObjectURL(blob); ph.replaceWith(img); }
      pg.cleanup();
    } catch (e) { const ph = $('#pv-body').querySelector(`[data-k="${k}"]`); if (ph) ph.textContent = 'This page could not be drawn.'; }
  }
}
async function savePages() {
  if (!cur || !cur.idx.length || !dl) return;
  const btn = $('#pv-save'), s = cur.s, b = BK[s];
  btn.textContent = 'Making the PDF…';
  try {
    const L = await getLib();
    if (!b.lib) b.lib = await L.PDFDocument.load(await bookBytes(s), {ignoreEncryption: true});
    const out = await L.PDFDocument.create();
    (await out.copyPages(b.lib, cur.idx.map(i => i - 1))).forEach(p => out.addPage(p));
    out.setTitle(`${SLOTS[s].long}, ${pages(cur.pp)} ${cur.pp}`);
    const data = await out.save();
    const name = `${SLOTS[s].long} ${pages(cur.pp)} ${cur.pp}`.replace(/[()]/g, '').replace(/[–,]/g, '-').replace(/[^\p{L}\p{N} .\-]/gu, '').replace(/\s+/g, ' ').trim() + '.pdf';
    await dl.save({filename: name, data: new Blob([data], {type: 'application/pdf'})});
    btn.textContent = 'Saved';
  } catch (e) {
    btn.textContent = e && e.code === 'declined' ? 'Not saved' : e && (e.code === 'unavailable' || e.code === 'host_unavailable') ? 'Saving isn’t available here' : 'Couldn’t save';
    if (e && e.code === 'unavailable') { dl = null; }
  }
  setTimeout(() => { if (!$('#pv').hidden) btn.textContent = 'Save these pages (PDF)'; }, 2400);
}
async function shiftBook(d) {
  if (!cur || !BK[cur.s]) return;
  const b = BK[cur.s]; b.shift = (b.shift || 0) + d;
  try { await IDB.put('meta', cur.s, metaOf(b)); } catch (e) {}
  openPages({s:cur.s, pp:cur.pp, plus:cur.plus, w:cur.w});
}
async function removeBook(s) {
  const b = BK[s]; if (b && b.doc) b.doc.destroy();
  delete BK[s];
  try { await IDB.del('data', s); await IDB.del('meta', s); } catch (e) {}
  renderBooks(); rerender(); msg(`Removed ${SLOTS[s].long} from this browser.`);
}
(async () => {
  try { const ks = await IDB.keys('meta'); for (const s of ks) { if (!SLOTS[s]) continue; const m = await IDB.get('meta', s); if (m) BK[s] = Object.assign({}, m); } } catch (e) {}
  renderBooks(); if (Object.keys(BK).length) rerender();
})();
/* Saving: a normal browser download (the Claude-only downloads call is not needed on a website). */
dl = {
  save: async ({filename, data}) => {
    const url = URL.createObjectURL(data), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
};

/* ---- links ---- */
const SP = 'https://churchofjesuschrist.sharepoint.com/sites/MIS_MTCLanguageResources/';
const DOC = id => SP + '_layouts/15/DocIdRedir.aspx?ID=JD2TPRJSEZEQ-177336014-' + id;
const BOOK = {pfmB: SP + 'Language%20Content/Portuguese%20for%20Missionaries%20Brazilian%202019.pdf', pfmC: SP + 'Language%20Content/Portuguese%20for%20Missionaries%20Continental%20BK%26CV%20TALL%20Large%202019.pdf', lgB: DOC(384), lgC: DOC(886)};
const PFMB = {4:1352,5:1354,11:1358,13:1361,15:1362,19:1366,20:1368,21:1370,22:1369,24:1372,25:1373,31:1381,32:1381,36:1384,38:1385};
const PFMC = {4:1398,5:1399,8:1401,10:1403,11:1404,13:1407,15:1406,19:1413,20:1412,21:1415,22:1414,24:1418,25:1417,31:1424,32:1424,36:1428,38:1432};
const LGB = {20:378,22:395,24:403,28:368,30:377,32:398,34:389,40:404,42:367,46:379,50:387,60:402,62:394,64:369,72:380,74:390,76:405,78:399};
const LGC = {20:856,22:858,24:860,26:862,28:864,30:866,32:868,34:870,40:871,42:874,46:876,50:878,60:881,62:882,64:885,72:884,74:844,76:847,78:848};
const EMB = 'https://embark.churchofjesuschrist.org/embark/#/';
const EP = {pt:{gv:'home/collection/18', pfm:'home/collection/20', lg:'home/collection/21', vp:'home/collection/22'}, br:{gv:'home/collection/12', pfm:'home/collection/13', lg:'home/mediaItem/906', vp:'home/collection/16'}};
const SIGN = 'Church account sign-in';
const lgDoc = (map, p) => { const n = firstNum(p); return map[n] || map[n - 1]; };
const pfmLinks = c => {
  const L = [];
  if (ed !== 'pt') L.push(PFMB[c] ? ['Brazilian edition, ch. ' + c, DOC(PFMB[c])] : ['Brazilian edition (whole book)', BOOK.pfmB]);
  if (ed !== 'br') L.push(PFMC[c] ? ['Continental edition, ch. ' + c, DOC(PFMC[c])] : ['Continental edition (whole book)', BOOK.pfmC]);
  return L;
};
const lgLinks = (p, only) => {
  const L = [];
  if (ed !== 'pt' && only !== 'pt') { const d = lgDoc(LGB, p); L.push(d ? ['Brazil guide, this page', DOC(d)] : ['Brazil guide (whole book)', BOOK.lgB]); }
  if (ed !== 'br' && only !== 'br') { const d = lgDoc(LGC, p); L.push(d ? ['Continental guide, this page', DOC(d)] : ['Continental guide (whole book)', BOOK.lgC]); }
  return L;
};
const embLinks = k => {
  const L = [];
  if (ed !== 'br') L.push(['Portuguese (from English) program', EMB + EP.pt[k]]);
  if (ed !== 'pt') L.push(['Portuguese (Brazil) (from English) program', EMB + EP.br[k]]);
  return L;
};
const TABL = [[/^(Basics|Básico)/, 'home/learn?taskGroup=2'], [/^(MTC Tasks|Tareas Del CCM)/, 'home/learn?taskGroup=387724'], [/^(Daily Life|Vida Cotidiana)/, 'home/learn?taskGroup=4'], [/^(Teaching|Enseñanza)/, 'home/learn?taskGroup=3'], [/^(For You|Para Tí)/, 'home/learn'], [/Learning Strategies/, 'home/collection/-1'], [/^(Search|Buscar)/, 'home/search']];
const SET = {t:'Change programs here:', l:[['Embark Settings → Languages', EMB + 'home/settings/languages']]};

/* ---- step-by-step directions ---- */
const OPEN = {t:'Open Embark (or the TALL Embark app) and sign in with your Church account:', l:[['embark.churchofjesuschrist.org', EMB + 'home/learn']]};
const engProg = () => ed === 'br' ? '“Portuguese (Brazil) (from English)”' : ed === 'pt' ? '“Portuguese (from English)”' : '“Portuguese (from English)” (Continental) or “Portuguese (Brazil) (from English)” (Brazil)';
const switchTo = p => ({t:`Switch programs to ${p}: Settings (bottom right) → Languages → choose it → Change language. If it isn’t listed, tap “Add another language” first.`, l:[['Open Settings → Languages', EMB + 'home/settings/languages']]});
const esWarn = () => isEs() ? ['This resource is only in the from-English programs. Spanish speakers can add one of them alongside their Spanish program (same steps), then switch back afterwards.'] : [];
const appProg = () => isEs()
  ? (ed === 'pt' ? '“Portuguese (from Español)”' : ed === 'br' ? '“Portuguese (Brazil) (from Español)”' : 'your Portuguese (from Español) or Portuguese (Brazil) (from Español)')
  : engProg();
const tabs = s => isEs() ? s.replace(/\bFor You\b/g, 'Para Tí').replace(/\bBasics( tab)?\b/g, 'Básico$1').replace(/\bMTC Tasks\b/g, 'Tareas Del CCM').replace(/\bDaily Life\b/g, 'Vida Cotidiana').replace(/\bTeaching\b/g, 'Enseñanza').replace(/\bResources\b/g, 'Recursos').replace(/\bSearch tab\b/g, 'Buscar tab') : s;
const grpOf = c => (KB.PFMGRP.find(g => c <= g[0]) || [0, ''])[1];
const bookSteps = (book, p, extra) => {
  const m = String(p).match(/^([0-9ivx]+)\s*[–-]\s*([0-9ivx]+)$/);
  const turn = m ? `Turn to page ${m[1]} (the section runs through page ${m[2]}).` : /,/.test(p) ? `Turn to any of pages ${p}.` : `Turn to page ${p}.`;
  return [`Open ${book}.`, turn].concat(extra || []);
};
const lgEmbark = only => {
  const s = [];
  if (ed !== 'br' && only !== 'br') s.push('In Embark’s “Portuguese (from English)” program: Resources → Portuguese Language Guide.');
  if (ed !== 'pt' && only !== 'pt') s.push('In Embark’s “Portuguese (Brazil) (from English)” program: Resources → Reference → Portuguese Language Guide.');
  const L = [];
  if (ed !== 'br' && only !== 'br') L.push(['Continental guide in Embark', EMB + EP.pt.lg]);
  if (ed !== 'pt' && only !== 'pt') L.push(['Brazil guide in Embark', EMB + EP.br.lg]);
  return {t:'Or: ' + s.join(' Or '), l: L};
};
const pdfStep = (p, off) => isNaN(firstNum(p)) ? `Go to printed page ${p}.` : `Go to printed page ${firstNum(p)}. The app’s PDF viewer counts the cover pages too, so type ${firstNum(p) + off} in its page box.`;
const pfmPg = pp => [ed !== 'pt' ? {s:'pfmB', pp} : null, ed !== 'br' ? {s:'pfmC', pp} : null].filter(Boolean);
const lgPg = (pp, only, plus) => [ed !== 'pt' && only !== 'pt' ? {s:'lgB', pp, plus} : null, ed !== 'br' && only !== 'br' ? {s:'lgC', pp, plus} : null].filter(Boolean);
const ICO_PG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 1.5h5.5L13 5v9.5H4z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9.5 1.5V5H13" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>';
const ICO_ADD = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const pgBtn = (o, what) => {
  const have = !!BK[o.s], lab = SLOTS[o.s].short;
  const txt = have ? `${pages(o.pp)} ${o.pp} · ${lab}` : `${lab} · add PDF`;
  const tip = have ? `Open ${pages(o.pp)} ${o.pp} from your ${SLOTS[o.s].long}` : `Add your ${SLOTS[o.s].long} PDF to open ${pages(o.pp)} ${o.pp}`;
  return `<button type="button" class="pgb${o.s === 'lgES' || o.s === 'vpES' ? ' es' : o.s.startsWith('lg') ? ' lg' : ''}${have ? '' : ' need'}" data-pg="${o.s}" data-pp="${esc(o.pp)}" data-plus="${o.plus || 0}" data-w="${esc(what)}" title="${esc(tip)}">${have ? ICO_PG : ICO_ADD}${esc(txt)}</button>`;
};
const esBook = (name, p, off, id) => [{t:'Or in Embark: open Embark (or the TALL Embark app) and sign in with your Church account:', l:OPEN.l}, switchTo('“Portuguese (Brazil) (from Español)”'), {t:`Tap Recursos (bottom bar), then Referencia, then “${name}”. Or jump straight there once that program is active:`, l:[[name, EMB + 'home/mediaItem/' + id]]}, pdfStep(p, off)];

const esVp = p => [`Open Vocabulario y frases para misioneros (Spanish to Portuguese, 2011) and turn to ${pages(p)} ${p}.`, 'No paper copy? Tap the page button above: it shows just these pages from your PDF copy (add it once under “Your PDF books”).'].concat(esBook('Vocabulario y frases en español-portugués', p, 10, 787));
function rowsFor(t) {
  const G = {pfm:[], lg:[], emb:[], seq:[], es:[]};
  const chs = [];
  const es = isEs();
  (es ? [] : t.pfm || []).filter(p => showEd(p.ed)).forEach(p => {
    const ch = p.c ? KB.CH[p.c] : null;
    if (ch && !chs.includes(p.c)) chs.push(p.c);
    const meta = [p.x ? 'Sections ' + p.x : '', ch && ch[3] ? 'Answers ' + pages(ch[3]) + ' ' + ch[3] : ''].filter(Boolean).join(' · ');
    const extra = [];
    if (ch) extra.push(`Chapter ${p.c} (${ch[0]}) runs pp. ${ch[1]}–${ch[2]}.`);
    if (p.x) extra.push(`Look for the small section labels ${p.x.replace(/([0-9]+)([A-Z])/g, (m, a, b) => a + b.toLowerCase())} printed in the page margins.`);
    if (ch && ch[3]) extra.push(`Check your answers on ${pages(ch[3])} ${ch[3]}.`);
    if (/^[ivx]/.test(p.p)) extra.splice(0, 0, 'These are the Roman-numeral pages at the front of the book, before page 1.');
    G.pfm.push({big:p.p, pre:pages(p.p), what: ch ? `Ch. ${p.c} · ${ch[0]}` : p.d, det: ch ? (p.d || (p.p === `${ch[1]}–${ch[2]}` ? 'Whole chapter' : '')) : '', meta, tag: edTag(p.ed),
      pg: pfmPg(p.p),
      how: bookSteps('Portuguese for Missionaries (the Brazilian and Continental editions have the same page numbers)', p.p, extra.concat(['No paper copy? Tap a page button above: it shows just these pages from your PDF copy (add the books once under “Your PDF books”).', {t:'Signed in to your Church account? Online copy:', l: ch ? pfmLinks(p.c) : [['Brazilian edition', BOOK.pfmB], ['Continental edition', BOOK.pfmC]].filter((x, i) => i === 0 ? ed !== 'pt' : ed !== 'br')}])),
      txt:`Portuguese for Missionaries ${ch ? 'ch. ' + p.c + ' ' + ch[0] + ', ' : ''}${pages(p.p)} ${p.p}${p.d && ch ? ' (' + p.d + ')' : ch ? '' : ' (' + p.d + ')'}`});
  });
  (es ? [] : t.lg || []).filter(l => showEd(l[3])).forEach(l => {
    const book = l[3] === 'br' ? 'the Portuguese (Brazil) Language Guide (this page is only in the Brazil guide)' : l[3] === 'pt' ? 'the Portuguese Continental Language Guide' : 'the Language Guide (Brazil and Continental guides have the same page numbers here)';
    const extra = /board display/i.test(l[0]) && !/[–,]/.test(l[1]) ? ['The page after the board display has its application activity.'] : [];
    G.lg.push({big:l[1], pre:pages(l[1]), what:l[0], det:l[2] || '', tag: edTag(l[3]), pg: lgPg(l[1], l[3], extra.length ? 1 : 0), how: bookSteps(book, l[1], extra.concat(['No paper copy? Tap a page button above: it shows just these pages from your PDF copy (add the books once under “Your PDF books”).', {t:'Signed in to your Church account? Online copy:', l: lgLinks(l[1], l[3])}, lgEmbark(l[3])])), txt:`Language Guide ${pages(l[1])} ${l[1]}: ${l[0]}`});
  });
  (es ? [] : t.gl || []).forEach(k => {
    const [title, pt, br] = KB.GL[k];
    let big, tag = '', pos;
    if (ed === 'br') { if (!br) return; big = '#' + br; pos = `lesson ${br}`; }
    else if (ed === 'pt') { if (!pt) return; big = '#' + pt; pos = `lesson ${pt}`; }
    else if (pt && br) { big = pt === br ? '#' + pt : `#${pt} / #${br}`; pos = pt === br ? `lesson ${pt}` : `lesson ${pt} in the Continental program or lesson ${br} in the Brazil program`; }
    else { big = '#' + (pt || br); pos = `lesson ${pt || br}`; tag = pt ? '<span class="tag pt">Continental program only</span>' : '<span class="tag br">Brazil program only</span>'; }
    G.emb.push({big, pre:'', what:'Grammar Lesson: ' + title, det:'Resources → Grammar Lessons', tag, eng:1,
      open: [['Grammar Lessons in Embark', EMB + 'home/grammar']],
      how: esWarn().concat([OPEN, switchTo(engProg()), {t:'Tap Resources (bottom bar), then Grammar Lessons. Shortcut once the program is active:', l:[['Grammar Lessons', EMB + 'home/grammar']]}, `Scroll to ${pos}, “${title}”. The lessons are listed in this order.`]),
      txt:`Embark Grammar Lesson ${big}: ${title}`});
  });
  const vids = [];
  (es ? [] : t.gv || []).forEach(v => {
    const s = String(v), ch = s.replace(/[a-z]$/, ''), list = KB.GV[ch] || [];
    (s === ch ? list : list.filter(f => f.startsWith(s + '_'))).forEach(f => { if (!vids.includes(f)) vids.push(f); });
  });
  if (vids.length) G.emb.push({big:'▶ ' + vids.length, sym:1, what:`Grammar Video${vids.length > 1 ? 's' : ''}`, det:'Resources → Grammar Videos (numbered by Portuguese for Missionaries chapter)', vids, eng:1,
    open: embLinks('gv'),
    how: esWarn().concat([OPEN, switchTo(engProg()), {t:'Tap Resources (bottom bar), then Grammar Videos. Shortcut once the program is active:', l: embLinks('gv')}, `Scroll to the video${vids.length > 1 ? 's' : ''} named above. The number at the start matches the chapter in Portuguese for Missionaries.`]),
    txt:'Embark Grammar Videos: ' + vids.join(', ')});
  if (chs.length) {
    const files = chs.map(c => KB.CH[c][4]);
    G.emb.push({big:'PDF', sym:1, what:'Portuguese for Missionaries in the app', det:'Resources → Portuguese for Missionaries', vids:files, eng:1,
      open: embLinks('pfm'),
      how: esWarn().concat([OPEN, switchTo(engProg()), {t:'Tap Resources (bottom bar), then Portuguese for Missionaries. Shortcut once the program is active:', l: embLinks('pfm')}]).concat(chs.map(c => `Under the heading “${grpOf(c)}”, open ${KB.CH[c][4]}. The file right after it (${c}a_Answers…) has the answers.`)),
      txt:'Embark Portuguese for Missionaries files: ' + files.join(', ')});
  }
  (es ? [] : t.vp || []).forEach(v => G.emb.push({big:'Book', sym:1, what:'Vocabulary & Phrases book: ' + v, det:'Resources → Vocabulary & Phrases (Reference)', eng:1,
    open: embLinks('vp'),
    how: esWarn().concat([OPEN, switchTo(engProg()), {t:'Tap Resources (bottom bar), then Vocabulary & Phrases (Reference). Shortcut once the program is active:', l: embLinks('vp')}, `Open ${v.replace(/ → /g, ', then ')}.`]), txt:'Embark Vocabulary & Phrases book: ' + v}));
  (t.emb || []).filter(v => !(es && /English programs/.test(v))).forEach(v => {
    const path = /→|tab/.test(v);
    let how = null;
    if (path) {
      const where = tabs(v.replace(/ \(.*\)$/, ''));
      const start = /^(Resources|Recursos)/.test(where) ? `Tap ${where.split(' → ')[0]} at the bottom, then ${where.split(' → ').slice(1).join(', then ')}.`
        : /^(Search|Buscar)/.test(where) ? `Tap ${isEs() ? 'Buscar' : 'Search'} at the bottom and type the word.`
        : `On the Home screen, tap ${where.replace(/ → /g, ', then ')}.`;
      const tl = TABL.find(x => x[0].test(where));
      how = [OPEN, `Use ${appProg()} program (any of your Portuguese programs has this).`, tl ? {t:start + ' Shortcut:', l:[[where.split(' → ')[0], EMB + tl[1]]]} : start];
      if (/English programs/.test(v) && isEs()) how.unshift('This part is only in the from-English programs.');
    }
    const tl2 = path ? TABL.find(x => x[0].test(tabs(v))) : null;
    G.emb.push({big:'App', sym:1, what:tabs(v), det:'', how, open: tl2 ? [['Open in Embark', EMB + tl2[1]]] : null, txt:'Embark: ' + v});
  });
  (t.seq || []).forEach(code => {
    const [task, gp, prac, fix] = KB.SEQ[code], es = KB.SEQES[code];
    const how = [`In class: this is skill ${code} in the MTC Grammar Sequence your teachers follow.`];
    if (nat !== 'es') how.push(`In Embark (from-English programs): Home → MTC Tasks tab → open “${task}”. Today’s Focus numbers it ${code}.`);
    if (nat !== 'en') how.push(es[0] ? `In Embark (from-Español programs): Hogar → Tareas Del CCM → section “${es[0]}” → “${es[1]}”.` : 'In Embark (from-Español programs): ' + es[1]);
    G.seq.push({big:code, pre:'Skill', what:`Skill ${code} · ${task}`, det:`${gp} · practice ${prac}`, warn: fix, how, txt:`Grammar Sequence skill ${code} (${task}): ${gp}${fix ? ' — ' + fix : ''}`});
  });
  if (nat !== 'en' && (ed !== 'pt' || es)) {
    const brTag = ed === 'pt' ? '<span class="tag br">Brazilian Portuguese</span>' : '';
    (t.es || []).forEach(x => {
      const n = +x[1], plus = /^\d+$/.test(x[1]) && n >= 12 && n <= 64 && n % 2 === 0 ? 1 : 0;
      G.es.push({big:x[1], pre:pages(x[1]), what:x[0], det:'Guía del Idioma Portugués (Spanish to Portuguese)', tag:brTag, pg:[{s:'lgES', pp:x[1], plus}],
        how: [`Open the Guía del Idioma Portugués (2013).`, `Turn to page ${String(x[1]).replace(/[–-].*/, '')}${/[–-]/.test(x[1]) ? ` (the section runs through page ${String(x[1]).replace(/.*[–-]/, '')})` : ''}.`].concat(plus ? [`Page ${n} is the board display; its application activity is on page ${n + 1}.`] : [], ['No paper copy? Tap the page button above: it shows just these pages from your PDF copy (add it once under “Your PDF books”).'], esBook('Guía de Idioma Español-Portugués', x[1], 2, 786)),
        txt:`Guía del Idioma Portugués ${pages(x[1])} ${x[1]}: ${x[0]}`});
    });
    (t.pmes || []).forEach(x => G.es.push({big:x[1], pre:pages(x[1]), what:'Portugués para Misioneros: ' + x[0], det:`Spanish-language edition of Portuguese for Missionaries. The Guía sends you here on ${pages(x[2])} ${x[2]}.`, tag:brTag,
      how: [`Open Portugués para Misioneros (the Spanish-language edition).`, `Turn to ${pages(x[1])} ${x[1]} (${x[0]}).`, 'These page numbers are the ones the 2013 Guía gives. If your copy is a different printing, look up “' + x[0] + '” in its table of contents.'],
      txt:`Portugués para Misioneros ${pages(x[1])} ${x[1]}: ${x[0]}`}));
    (t.vpes || []).forEach(x => G.es.push({big:x[1], pre:pages(x[1]), what:x[0], det:'Vocabulario y frases para misioneros (Spanish to Portuguese)', tag:brTag, pg:[{s:'vpES', pp:x[1]}], open: [['Open in Embark', EMB + 'home/mediaItem/787']], how: esVp(x[1]), txt:`Vocabulario y frases (español) ${pages(x[1])} ${x[1]}: ${x[0]}`}));
  }
  return G;
}

function rowHTML(r) {
  const big = String(r.big);
  const cls = r.sym ? 'big sym' : big.length > 9 ? 'big long' : 'big';
  const engTag = r.eng && isEs() ? '<span class="tag">English-speaker programs only</span>' : '';
  const keep = L => (L || []).filter(([, u]) => !u.startsWith(EMB));
  const lk = L => keep(L).map(([l, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}<span aria-hidden="true"> ↗</span></a>`).join(' · ');
  const step = s => {
    if (typeof s === 'string') return esc(s);
    if (keep(s.l).length) return esc(s.t) + ' ' + lk(s.l);
    return esc(s.t.replace(/\s*(Shortcut[^:]*|Or jump straight there once that program is active):$/, '').replace(/:$/, '.').replace(/([^.])$/, '$1.'));
  };
  const how = r.how && r.how.length ? `<details class="how"><summary>How to get there</summary><ol>${r.how.map(step).filter(x => x.trim()).map(x => `<li>${x}</li>`).join('')}</ol></details>` : '';
  const open = r.pg && r.pg.length ? `<div class="pgs">${r.pg.map(o => pgBtn(o, r.what)).join('')}</div>` : '';
  return `<div class="row${r.eng && isEs() ? ' dim' : ''}"><div class="${cls}">${r.pre && !r.sym ? '<small>' + esc(r.pre) + '</small>' : ''}${esc(big)}</div><div>
    <div class="what">${esc(r.what)}${r.tag || ''}${engTag}</div>${r.det ? `<div class="det">${esc(r.det)}</div>` : ''}${r.meta ? `<div class="det">${esc(r.meta)}</div>` : ''}
    ${r.vids ? `<div class="vids">${r.vids.map(v => `<code>${esc(v)}</code>`).join('')}</div>` : ''}${r.warn ? `<div class="warn">Correction: ${esc(r.warn)}</div>` : ''}${open}${how}</div></div>`;
}

function cardHTML(x, i) {
  const t = x.t, G = rowsFor(t);
  const kind = x.rel ? 'Also look at' : i === 0 ? 'Best match' : 'Also relevant';
  const groups = Object.keys(SRC).filter(k => G[k].length).map(k => `<div class="grp"><div class="gname"><i class="sq" style="background:${SRC[k].c}"></i><strong>${SRC[k].n}</strong><span>${esc(SRC[k].h)}</span></div>${G[k].map(rowHTML).join('')}</div>`).join('');
  const notes = (t.n || []).filter(n => showEd(n[0])).map(n => `<li>${n[0] === 'br' ? '<span class="tag br">Brazil</span> ' : n[0] === 'pt' ? '<span class="tag pt">Continental</span> ' : ''}${esc(n[1])}</li>`).join('');
  const rel = (t.r || []).map(id => E.byId[id]).filter(Boolean).map(r => `<button class="pill" data-topic="${esc(r.id)}">${esc(r.t)}</button>`).join('');
  return `<article class="card" id="t-${esc(t.id)}"><div class="chead"><div><span class="kind">${kind}</span><h2>${esc(t.t)}</h2></div><button class="copy" data-copy="${esc(t.id)}" type="button">Copy</button></div>
    <p class="summ">${esc(t.s)}</p>${groups}${notes ? `<ul class="notes">${notes}</ul>` : ''}${rel ? `<div class="rel"><span>Related</span>${rel}</div>` : ''}</article>`;
}

function gtiHTML(g) {
  const [name, grp, basic, add, vpes] = g.r;
  const chips = s => s.split(';').map(x => x.trim()).filter(Boolean).map(n => KB.GN[n] ? `<button class="pill" data-topic="${KB.GN[n]}">${esc(n)}</button>` : `<span class="pill">${esc(n)}</span>`).join('');
  const front = 'These are the Roman-numeral pages at the front of the book, before page 1. Find “' + name + '” in the table and study the grammar listed beside it.';
  const pRow = [], es0 = isEs();
  if (es0) {
    const esRow = vpes ? rowHTML({big:vpes, pre:pages(vpes), what:'Vocabulario y frases para misioneros', det:'Same principle or task: phrases and a vocabulary table, Spanish edition', pg:[{s:'vpES', pp:vpes}], open: [['Open in Embark', EMB + 'home/mediaItem/787']], how: esVp(vpes)}) : '';
    return `<article class="card"><div class="chead"><div><span class="kind">Grammar to study for · ${esc(grp)}</span><h2>${esc(name)}</h2></div></div>
    <div class="grp"><div class="gname"><strong>Basic grammar</strong></div><div class="rel" style="border:0;padding:2px 0 8px">${chips(basic)}</div>
    ${add ? `<div class="gname"><strong>Additional grammar</strong></div><div class="rel" style="border:0;padding:2px 0 8px">${chips(add)}</div>` : ''}</div>
    <div class="grp"><div class="gname"><i class="sq" style="background:var(--es)"></i><strong>Spanish-edition books</strong></div>${esRow}</div></article>`;
  }
  if (ed !== 'pt') pRow.push(rowHTML({big:'v–vii', pre:'pp.', what:'Grammar-Task Index (Brazilian edition)', det:'Lists basic and additional grammar for this ' + (grp === 'Missionary task' ? 'task' : 'principle'), pg: [{s:'pfmB', pp:'v–vii'}], how: bookSteps('Portuguese for Missionaries, Brazilian edition', 'v', [front, 'No paper copy? Tap a page button above: it shows just these pages from your PDF copy (add the books once under “Your PDF books”).', {t:'Signed in to your Church account? Online copy:', l:[['Brazilian edition', BOOK.pfmB]]}])}));
  if (ed !== 'br') pRow.push(rowHTML({big:'vii–ix', pre:'pp.', what:'Grammar-Task Index (Continental edition)', det:'Same list, Continental page numbers', pg: [{s:'pfmC', pp:'vii–ix'}], how: bookSteps('Portuguese for Missionaries, Continental edition', 'vii', [front, 'No paper copy? Tap a page button above: it shows just these pages from your PDF copy (add the books once under “Your PDF books”).', {t:'Signed in to your Church account? Online copy:', l:[['Continental edition', BOOK.pfmC]]}])}));
  const sec = grp === 'Missionary task' ? 'Missionary Tasks' : 'Gospel Principles';
  const vp = rowHTML({big:'Book', sym:1, what:`Vocabulary & Phrases book: ${sec} → ${name}`, det:'Resources → Vocabulary & Phrases (Reference)', eng:1,
    open: embLinks('vp'), how: esWarn().concat([OPEN, switchTo(engProg()), {t:'Tap Resources (bottom bar), then Vocabulary & Phrases (Reference). Shortcut once the program is active:', l: embLinks('vp')}, `Under “${sec}”, open “${name}”.`])});
  const es = nat !== 'en' && ed !== 'pt' && vpes ? rowHTML({big:vpes, pre:pages(vpes), what:'Vocabulario y frases para misioneros', det:'Same principle or task: phrases and a vocabulary table, Spanish edition', pg:[{s:'vpES', pp:vpes}], open: [['Open in Embark', EMB + 'home/mediaItem/787']], how: esVp(vpes)}) : '';
  return `<article class="card"><div class="chead"><div><span class="kind">Grammar to study for · ${esc(grp)}</span><h2>${esc(name)}</h2></div></div>
    <div class="grp"><div class="gname"><strong>Basic grammar</strong></div><div class="rel" style="border:0;padding:2px 0 8px">${chips(basic)}</div>
    ${add ? `<div class="gname"><strong>Additional grammar</strong></div><div class="rel" style="border:0;padding:2px 0 8px">${chips(add)}</div>` : ''}</div>
    <div class="grp"><div class="gname"><i class="sq" style="background:var(--pfm)"></i><strong>Portuguese for Missionaries</strong></div>${pRow.join('')}</div>
    <div class="grp"><div class="gname"><i class="sq" style="background:var(--emb)"></i><strong>Embark</strong></div>${vp}</div>
    ${es ? `<div class="grp"><div class="gname"><i class="sq" style="background:var(--es)"></i><strong>Spanish-edition books</strong></div>${es}</div>` : ''}</article>`;
}

const viewing = () => {
  const a = ed === 'br' ? 'Brazilian Portuguese' : ed === 'pt' ? 'Continental Portuguese' : '';
  const b = nat === 'es' ? 'a Spanish speaker: only Spanish-to-Portuguese resources are shown' : nat === 'en' ? 'an English speaker: the Spanish-edition books are hidden' : '';
  return a || b ? `<span class="view">Showing results for ${[a ? 'someone learning ' + a : '', b ? (a ? 'as ' : '') + b : ''].filter(Boolean).join(' ')}.</span>` : '';
};

let lastForce = false;
const hasEs = x => { const G = rowsFor(x.t); return G.es.length > 0 || G.emb.length > 0; };
function render(r, q, example, forceEn) {
  last = r; lastQ = q; lastForce = !!forceEn;
  const st = $('#status'), qk = $('#quick'), out = $('#results');
  if (!q.trim()) { st.textContent = 'Type a question, pick an example, or browse the topics below.'; qk.innerHTML = ''; out.innerHTML = ''; return; }
  if (!r.topics.length && !r.gti.length) {
    st.textContent = '';
    qk.innerHTML = '';
    out.innerHTML = `<div class="empty"><h2>Nothing matched “${esc(q)}”</h2><p>Try a grammar term (subjunctive, preterit, por vs para), a Portuguese word (lhe, como, cujo), or browse every topic below.</p></div>`;
    return;
  }
  const saved = nat, spanish = nat === 'es';
  if (spanish && forceEn) nat = 'en';
  try {
    let topics = r.topics, gti = r.gti, bar = '', more = '';
    if (spanish && !forceEn) {
      topics = r.topics.filter(hasEs); gti = r.gti.filter(g => g.r[4]);
      const dropped = r.topics.filter(x => !x.rel).length - topics.filter(x => !x.rel).length + r.gti.length - gti.length;
      if (!topics.length && !gti.length) {
        bar = `<div class="nores" role="status"><h2>No Spanish-to-Portuguese resources for this</h2><p>The Guía del Idioma Portugués, Vocabulario y frases and the from-Español Embark programs don’t cover “${esc(q)}”. The English-speaker books do.</p><button type="button" data-en="1">See the English resources for this question</button></div>`;
      } else if (dropped > 0) more = `<div class="more"><span>${dropped} more matching topic${dropped > 1 ? 's have' : ' has'} resources only for English speakers.</span><button type="button" data-en="1">Show the English resources</button></div>`;
    }
    if (spanish && forceEn) bar = `<div class="nores" role="status"><h2>Showing the English-speaker resources</h2><p>These books and Embark programs are in English. Nothing for Spanish speakers covers every part of this question.</p><button type="button" data-en="0">Back to Spanish resources only</button></div>`;
    const n = topics.filter(x => !x.rel).length + gti.length;
    st.innerHTML = (example ? 'Example search. Type your own question above.' : n ? `<b>${n}</b> ${n === 1 ? 'topic matches' : 'topics match'} “${esc(q)}”` : '') + (forceEn && spanish ? '<span class="view">Showing English-speaker resources.</span>' : viewing());
    if (r.words.length) {
      const items = [];
      r.words.forEach(w => w.entries.forEach(e => items.push(`<li><a href="#t-${esc(e.id)}">${esc(e.note)}</a></li>`)));
      qk.innerHTML = `<div class="quick"><h2>The word ${r.words.map(w => `<mark>${esc(w.display)}</mark>`).join(' and ')}</h2><ul>${items.join('')}</ul></div>`;
    } else qk.innerHTML = '';
    out.innerHTML = bar + gti.map(gtiHTML).join('') + topics.map((x, i) => cardHTML(x, i)).join('') + more;
  } finally { nat = saved; }
}

function run(example) { const q = $('#q').value; render(E.search(q), q, example); }
function showTopic(id) {
  const t = E.byId[id]; if (!t) return;
  $('#q').value = t.t;
  render({topics:[{t, s:1, notes:[]}], words:[], gti:[]}, t.t);
  $('#status').innerHTML = 'Topic: <b>' + esc(t.t) + '</b>' + viewing();
  window.scrollTo({top: $('#status').getBoundingClientRect().top + window.scrollY - 12, behavior: 'smooth'});
}

function copyText(id) {
  const saved = nat; if (nat === 'es' && lastForce) nat = 'en';
  const t = E.byId[id], G = rowsFor(t); nat = saved;
  const lines = [t.t];
  Object.keys(SRC).forEach(k => G[k].forEach(r => lines.push('• ' + r.txt)));
  (t.n || []).filter(n => showEd(n[0])).forEach(n => lines.push('Note: ' + n[1]));
  return lines.join('\n');
}

$('#chips').innerHTML = EX.map((x, i) => `<button class="chip" type="button" data-ex="${i}">${esc(x[0])}</button>`).join('');
$('#chips').addEventListener('click', e => { const b = e.target.closest('.chip'); if (!b) return; $('#q').value = EX[+b.dataset.ex][1]; run(); });
$('#f').addEventListener('submit', e => { e.preventDefault(); run(); });
let timer = 0;
$('#q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { if ($('#q').value.trim().length > 1 || !$('#q').value.trim()) run(); }, 220); });
document.addEventListener('click', async e => {
  const pb = e.target.closest('[data-pg]');
  if (pb) {
    const o = {s:pb.dataset.pg, pp:pb.dataset.pp, plus:+pb.dataset.plus || 0, w:pb.dataset.w};
    if (BK[o.s]) openPages(o);
    else { pending = o; $('#bk-file').click(); }
    return;
  }
  const eb = e.target.closest('[data-en]');
  if (eb) { render(last, lastQ, false, eb.dataset.en === '1'); window.scrollTo({top: $('#status').getBoundingClientRect().top + window.scrollY - 12, behavior: 'smooth'}); return; }
  const tb = e.target.closest('[data-topic]');
  if (tb) { showTopic(tb.dataset.topic); return; }
  const cb = e.target.closest('[data-copy]');
  if (cb) {
    try { await navigator.clipboard.writeText(copyText(cb.dataset.copy)); cb.textContent = 'Copied'; }
    catch (err) { cb.textContent = 'Copy blocked'; }
    setTimeout(() => { cb.textContent = 'Copy'; }, 1600);
  }
});
document.querySelectorAll('.seg input').forEach(i => i.addEventListener('change', () => {
  if (i.name === 'ed') { ed = i.value; applyTheme(); } else nat = i.value;
  try { localStorage.setItem('pgf-ed', ed); localStorage.setItem('pgf-nat', nat); } catch (e) {}
  renderBooks();
  if (last) render(last, lastQ, false);
}));

$('#bk-add').addEventListener('click', () => { pending = null; $('#bk-file').click(); });
$('#bk-file').addEventListener('change', e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) { if (pending) openPages(pending); else $('#books').open = true; addFiles(fs, pending && pending.s); } });
$('#bk-list').addEventListener('click', e => { const r = e.target.closest('[data-rm]'); if (r) removeBook(r.dataset.rm); });
$('#pv-x').addEventListener('click', closeViewer);
$('#pv-save').addEventListener('click', savePages);
$('#pv-foot').addEventListener('click', e => { const b = e.target.closest('[data-shift]'); if (b) shiftBook(+b.dataset.shift); });
$('#pv').addEventListener('click', e => { if (e.target === $('#pv')) closeViewer(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#pv').hidden) closeViewer(); });

const groups = [];
KB.T.forEach(t => { let g = groups.find(x => x.g === t.g); if (!g) groups.push(g = {g:t.g, items:[]}); g.items.push(t); });
$('#bgrid').innerHTML = groups.map(g => `<div><h3>${esc(g.g)}</h3><ul>${g.items.map(t => `<li><button type="button" data-topic="${esc(t.id)}">${esc(t.t)}</button></li>`).join('')}</ul></div>`).join('');

$('#q').value = '';
run();
}
