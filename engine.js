/* Search engine: question text -> ranked topics, Portuguese-word notes, Grammar-Task Index rows */
function makeEngine(KB) {
  const norm = s => (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const split = s => norm(s).split(/[^a-z0-9]+/).filter(Boolean);
  const stem = t => {
    if (t.length <= 4) return t;
    if (t.endsWith('ies')) return t.slice(0, -3) + 'y';
    if (t.endsWith('sses')) return t.slice(0, -2);
    if (t.endsWith('s') && !/(ss|us|is)$/.test(t)) return t.slice(0, -1);
    return t;
  };
  const STOP = new Set(('a an the of to in on at for from by with about into is are was were be been being am do does did doing done can may might no ending endings end ends ' +
    'i me my we our you your it its this that these those there here and or but if then so than as just also really very much more most some any all each every not ' +
    'use uses used using usage learn learning learned study find finding found information info where what when why how who which whom whose ' +
    'explain explanation explained understand know want need help please tell show give get go see look looking resource resources book books page pages section chapter app ' +
    'word words term terms mean meaning means difference differences different differ between vs versus compare comparison compared contrast portuguese portugues grammar ' +
    'rule rules principle principles topic topics form forms correct correctly right say saying said speak write talk thing things ' +
    // Spanish question words, so Spanish speakers can ask in Spanish (Portuguese grammar words are kept)
    'es el la los las del puedo encontrar aprender cual cuando donde diferencia entre usar uso informacion leccion'
  ).split(' ').map(stem));
  const lev = (a, b) => {
    const m = a.length, n = b.length; if (Math.abs(m - n) > 2) return 9;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  };

  // Pre-index topic keywords
  const topics = KB.T.map(t => {
    const kws = t.k.map(k => {
      const [p, w] = k.split('^');
      return { toks: split(p).map(stem), w: w ? +w : 3 };
    });
    split(t.t).map(stem).filter(x => !STOP.has(x) && x.length > 2).forEach(x => kws.push({ toks: [x], w: 2 }));
    return { t, kws };
  });
  const VOCAB = new Set();
  topics.forEach(({ kws }) => kws.forEach(k => k.toks.forEach(x => VOCAB.add(x))));
  const byId = Object.fromEntries(KB.T.map(t => [t.id, t]));

  // Portuguese word forms
  const forms = {};
  KB.W.forEach(([fs, id, note, w, q]) => fs.forEach(f => {
    const key = split(f).join(' ');
    (forms[key] = forms[key] || []).push({ id, note, w, q: !!q, label: f });
  }));
  const formKeys = Object.keys(forms).sort((a, b) => b.split(' ').length - a.split(' ').length);

  // Grammar-Task Index rows
  const gti = KB.GTI.map(r => ({ r, toks: split(r[0]).map(stem).filter(x => !STOP.has(x) && x.length > 2) }));

  function search(q) {
    const raw = q || '';
    const frame = /\b(where|how|what|when|which|who)\s+(can|could|would|should|will|do|does|did|might)\s+(i|we|you|one|someone|missionaries)\b|\b(can|could|would|will)\s+you\b|\bi\s+(would|could|should|will)\s+(like|want|need|love)\s+to\b/g;
    const all = split(norm(raw).replace(frame, ' '));
    if (!all.length) return { topics: [], words: [], gti: [], compare: false };
    const allS = all.map(stem);
    const quoted = new Set();
    (raw.match(/["“”'‘’«»]([^"“”'‘’«»]{1,40})["“”'‘’«»]/g) || []).forEach(m => quoted.add(split(m).join(' ')));
    const content = allS.filter(t => !STOP.has(t) && (t.length > 1 || quoted.has(t)));
    const contentSet = new Set(content);
    const nq = ' ' + norm(raw) + ' ';
    const compare = /\b(vs|versus|difference|differences|differ|compare|comparison|contrast|between|diferencia|diferenca|entre)\b/.test(nq) ||
      (/\bor\b|\bvs\.?\b|\/| e /.test(nq) && content.length >= 2);

    // 1) Portuguese word hits (longest forms first; a matched phrase consumes its tokens)
    const used = new Array(all.length).fill(false);
    const pending = [];
    for (const key of formKeys) {
      const ft = key.split(' ');
      for (let i = 0; i + ft.length <= all.length; i++) {
        let ok = true;
        for (let j = 0; j < ft.length; j++) if (all[i + j] !== ft[j] || used[i + j]) { ok = false; break; }
        if (!ok) continue;
        pending.push({ key, pos: i, len: ft.length });
        for (let j = 0; j < ft.length; j++) used[i + j] = true;
        break;
      }
    }
    const coveredByForms = new Set();
    pending.forEach(p => all.slice(p.pos, p.pos + p.len).forEach(t => coveredByForms.add(stem(t))));
    const allContentCovered = content.length > 0 && content.every(t => coveredByForms.has(t));
    const wordHits = [];
    pending.forEach(p => {
      const isStop = p.key.split(' ').every(x => STOP.has(x));
      const entries = forms[p.key].filter(e => quoted.has(p.key) || (!e.q && !isStop) || (e.q && allContentCovered && !isStop));
      if (!entries.length) return;
      const rawToks = raw.split(/[^\p{L}\p{N}]+/u).filter(Boolean), n = p.key.split(' ').length;
      let display = p.key;
      for (let i = 0; i + n <= rawToks.length; i++) { const c = rawToks.slice(i, i + n).join(' '); if (split(c).join(' ') === p.key) { display = c.toLowerCase(); break; } }
      wordHits.push({ form: p.key, display, entries });
    });

    // 2) Topic scoring
    const scored = topics.map(({ t, kws }) => {
      const tokBest = {}; const phr = []; const cov = new Set();
      for (const kw of kws) {
        if (kw.toks.length > 1) {
          outer: for (let i = 0; i + kw.toks.length <= allS.length; i++) {
            for (let j = 0; j < kw.toks.length; j++) if (allS[i + j] !== kw.toks[j]) continue outer;
            phr.push(kw.w * (1 + 0.3 * (kw.toks.length - 1)));
            kw.toks.forEach(x => cov.add(x));
            break;
          }
        } else {
          const x = kw.toks[0];
          if (contentSet.has(x)) { tokBest[x] = Math.max(tokBest[x] || 0, kw.w); cov.add(x); }
          else if (x.length >= 5) {
            for (const c of content) {
              if (c.length >= 5 && !VOCAB.has(c) && lev(c, x) <= (x.length >= 8 ? 2 : 1)) { tokBest[c] = Math.max(tokBest[c] || 0, kw.w * 0.7); cov.add(c); break; }
            }
          }
        }
      }
      phr.sort((a, b) => b - a);
      const phrase = phr.length ? phr[0] + 0.3 * phr.slice(1).reduce((a, b) => a + b, 0) : 0;
      let s = phrase + Object.values(tokBest).reduce((a, b) => a + b, 0);
      const notes = [];
      wordHits.forEach(h => h.entries.forEach(e => { if (e.id === t.id) { s += e.w; notes.push(e.note); h.form.split(' ').forEach(x => cov.add(stem(x))); } }));
      if (content.length) {
        const frac = content.filter(c => cov.has(c)).length / content.length;
        s *= 0.5 + 0.5 * frac;
      }
      if (t.type === 'c') s *= compare ? 1.35 : 0.9;
      return { t, s, notes };
    }).filter(x => x.s > 0).sort((a, b) => b.s - a.s);
    const top = scored.length ? scored[0].s : 0;
    const res = scored.filter(x => x.s >= Math.max(3, top * 0.34)).slice(0, 6);
    if (res.length && (res[0].t.type === 'c' || res.length < 3)) {
      const cap = res[0].t.type === 'c' ? 6 : 4;
      (res[0].t.r || []).forEach(id => { if (res.length < cap && !res.some(x => x.t.id === id)) res.push({ t: byId[id], s: 0, notes: [], rel: true }); });
    }

    // 3) Grammar-Task Index rows (lessons and missionary tasks)
    const wantsGrammarFor = /\b(grammar|teach|teaching|lesson|lessons|task|principle|need|needed|study for)\b/.test(nq);
    const TRIG = new Set(['grammar', 'teach', 'teaching', 'lesson', 'task', 'principle', 'need', 'needed', 'study']);
    const gq = content.filter(c => !TRIG.has(c));
    const g = gti.map(({ r, toks }) => {
      const hit = toks.filter(x => gq.includes(x)).length;
      if (!hit) return { r, s: 0 };
      const frac = hit / toks.length, qfrac = gq.filter(c => toks.includes(c)).length / gq.length;
      return { r, s: hit * 3 + qfrac * 4 + frac * 2 + (wantsGrammarFor ? 3 : 0) };
    }).filter(x => x.s >= 7).sort((a, b) => b.s - a.s).slice(0, 3);

    return { topics: res, words: wordHits, gti: g, compare, content };
  }
  return { search, byId, norm };
}
if (typeof module !== 'undefined') module.exports = makeEngine;
