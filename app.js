'use strict';
/* Meu Treino — app pessoal de registro de treino. Todos os dados ficam no aparelho (localStorage). */

const KEY = 'meu-treino.v1';
const VERSION = '1.0.0';
const TYPE_LABEL = { warmup: 'Aquec.', feeder: 'Feeder', working: 'Working', cluster: 'Cluster', backoff: 'Back-off', set: 'Série', time: 'Série' };
const TYPE_NAME = { warmup: 'Aquecimento', feeder: 'Feeder', working: 'Working set', cluster: 'Cluster-set', backoff: 'Back-off', set: 'Série', time: 'Série' };
const TYPE_ORDER = { warmup: 0, feeder: 1, working: 2, cluster: 2, backoff: 3, set: 4, time: 4 };
const PROGRESS_TYPES = ['working', 'cluster', 'backoff'];
const CARDIO_TYPES = ['Esteira', 'Bicicleta', 'Elíptico', 'Escada', 'Outro'];
const DAY = 86400000;

let S = load();
let view = { name: 'home' };
let sheet = null; // folha inferior aberta (adicionar série)

/* ================= armazenamento ================= */
function load() {
  try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('Erro ao salvar! Faça um backup.'); }
}

/* ================= utilidades ================= */
const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = v => (v == null || v === '' ? '' : String(Math.round(v * 100) / 100).replace('.', ','));
function parseNum(str) {
  const t = String(str ?? '').trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}
const rangeLow = rg => { const m = String(rg || '').match(/\d+/); return m ? +m[0] : null; };
const rangeTop = rg => { const m = String(rg || '').match(/\d+/g); return m ? +m[m.length - 1] : null; };
const rgTxt = rg => String(rg || '').replace('-', '–');
function todayStr(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function parseDay(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
function fmtDate(s) {
  if (!s) return '';
  const d = parseDay(s);
  const wd = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d.getDay()];
  return `${wd} ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function fmtSec(sec) {
  if (sec == null) return '';
  const m = Math.floor(sec / 60), s = sec % 60;
  return m ? `${m}:${String(s).padStart(2, '0')}` : `${s}s`;
}
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ================= programa / semanas ================= */
const P = () => S.program;
const exInfo = id => P().exercises[id] || { name: id, variants: [], kind: 'load' };
const phaseInfo = n => P().phases.find(p => p.n === n) || { n, name: '', desc: '' };
const planOf = sess => P().plan[sess.phase][sess.workout];
const totalWeeks = () => Math.max(...P().phases.map(p => p.weeks[1]));
function weekNow() {
  const start = parseDay(S.settings.startDate);
  const today = parseDay(todayStr());
  return Math.max(1, Math.floor((today - start) / DAY / 7) + 1);
}
function expectedPhase(wk) {
  const ph = P().phases.find(p => wk >= p.weeks[0] && wk <= p.weeks[1]);
  return ph ? ph.n : P().phases[P().phases.length - 1].n;
}

/* ================= sessões / histórico ================= */
const sessionsDesc = (excludeId) => S.sessions.filter(s => s.id !== excludeId).sort((a, b) => b.ts - a.ts);
const current = () => S.sessions.find(s => !s.finished);
const byId = id => S.sessions.find(s => s.id === id);
const sessWhen = s => s.imported ? s.imported : fmtDate(s.date);

function lastEntry(ex, excludeId) {
  for (const s of sessionsDesc(excludeId)) {
    const e = s.entries[ex];
    if (e && e.sets.some(x => x.done)) return { s, e };
  }
  return null;
}
function lastOfType(ex, t, excludeId) {
  for (const s of sessionsDesc(excludeId)) {
    const e = s.entries[ex]; if (!e) continue;
    const sets = e.sets.filter(x => x.done && x.t === t);
    if (sets.length) return { s, e, sets };
  }
  return null;
}
function record(ex, excludeId) {
  let m = null;
  for (const s of S.sessions) {
    if (s.id === excludeId) continue;
    const e = s.entries[ex]; if (!e) continue;
    for (const x of e.sets) if (x.done && x.t !== 'warmup' && x.w != null && (m == null || x.w > m)) m = x.w;
  }
  return m;
}
function hitTop(sets) {
  if (!sets.length) return false;
  return sets.every(x => {
    const top = rangeTop(x.rg); if (top == null) return false;
    if (x.t === 'cluster') return x.blocks && x.blocks.length && x.blocks.every(b => b != null && b >= top);
    return x.r != null && x.r >= top;
  });
}
function lastCardio(excludeId) {
  for (const s of sessionsDesc(excludeId)) if (s.cardio && s.cardio.done) return s.cardio;
  return null;
}

function fmtSet(x, kind) {
  if (kind === 'time' || x.t === 'time') return fmtSec(x.sec);
  const w = x.w == null ? '?' : num(x.w);
  if (x.t === 'cluster') return `${w}×${(x.blocks || []).map(b => b == null ? '?' : b).join('+')}`;
  return `${w}×${x.r == null ? '?' : x.r}`;
}
function summary(e, kind) {
  const main = e.sets.filter(x => x.done && x.t !== 'warmup' && x.t !== 'feeder');
  const use = main.length ? main : e.sets.filter(x => x.done);
  return use.map(x => fmtSet(x, kind)).join(' · ');
}

function nextWorkout() {
  const order = P().workoutOrder;
  const last = sessionsDesc()[0];
  if (!last) return order[0];
  return order[(order.indexOf(last.workout) + 1) % order.length];
}
function autoClose() {
  const t = todayStr(); let changed = false;
  for (const s of S.sessions) if (!s.finished && s.date && s.date < t) { s.finished = true; changed = true; }
  if (changed) save();
}
function startSession(wid) {
  const s = { id: uid(), ts: Date.now(), date: todayStr(), workout: wid, phase: S.settings.phase, week: weekNow(), finished: false, entries: {}, cardio: null };
  S.sessions.push(s); save();
  go({ name: 'session', id: s.id });
}

/* ---------- criação das séries (pré-preenchidas com a última vez) ---------- */
function makeSet(sess, ex, slot, k) {
  const kind = exInfo(ex).kind;
  const set = { t: slot.t, rg: slot.rg, done: false };
  if (slot.t === 'cluster') { set.blocks = Array(slot.blocks || 3).fill(null); set.pause = slot.pause; }
  const prev = lastOfType(ex, slot.t, sess.id);
  const p = prev ? (prev.sets[k] || prev.sets[prev.sets.length - 1]) : null;
  if (kind === 'time' || slot.t === 'time') { set.sec = p?.sec ?? (parseInt(slot.rg) || 60); return set; }
  if (p) {
    set.w = p.w ?? null;
    if (slot.t === 'cluster') set.blocks = set.blocks.map((_, i) => p.blocks?.[i] ?? null);
    else set.r = p.r ?? null;
  } else {
    set.w = null; if (slot.t !== 'cluster') set.r = null;
    if (slot.t === 'cluster' || slot.t === 'backoff') {
      const ref = lastOfType(ex, 'working', sess.id);
      if (ref) { set.w = Math.max(...ref.sets.map(x => x.w ?? 0)); set.ref = true; }
    }
  }
  return set;
}
function ensureEntry(sess, item) {
  let e = sess.entries[item.ex];
  if (e) return e;
  const last = lastEntry(item.ex, sess.id);
  e = { variant: last?.e.variant || '', note: '', sets: [] };
  const count = {};
  for (const sl of item.slots.filter(x => !x.opt)) {
    const k = count[sl.t] = (count[sl.t] ?? -1) + 1;
    e.sets.push(makeSet(sess, item.ex, sl, k));
  }
  sess.entries[item.ex] = e; save();
  return e;
}
function addSet(sess, item, t) {
  const e = ensureEntry(sess, item);
  const k = e.sets.filter(x => x.t === t).length;
  const slots = item.slots.filter(x => x.t === t);
  const slot = slots[k] || slots[slots.length - 1] || { t, rg: '' };
  const set = makeSet(sess, item.ex, slot, k);
  let pos = e.sets.length;
  for (let i = e.sets.length - 1; i >= 0; i--) {
    if (TYPE_ORDER[e.sets[i].t] <= TYPE_ORDER[t]) { pos = i + 1; break; }
    pos = i;
  }
  e.sets.splice(pos, 0, set); save();
}
function entryStatus(sess, ex) {
  const e = sess.entries[ex];
  if (!e) return { done: 0, total: 0, st: 'pending' };
  const done = e.sets.filter(x => x.done).length, total = e.sets.length;
  return { done, total, st: done === 0 ? 'pending' : done >= total ? 'done' : 'partial' };
}
function setLabels(sets) {
  const tot = {}, idx = {};
  sets.forEach(x => tot[x.t] = (tot[x.t] || 0) + 1);
  return sets.map(x => { idx[x.t] = (idx[x.t] || 0) + 1; return TYPE_LABEL[x.t] + (tot[x.t] > 1 ? ' ' + idx[x.t] : ''); });
}
function isMissing(x, kind) {
  if (!x.done) return false;
  if (kind === 'time' || x.t === 'time') return x.sec == null;
  if (x.w == null) return true;
  if (x.t === 'cluster') return !x.blocks.length || x.blocks.some(b => b == null);
  return x.r == null;
}

/* ================= navegação ================= */
function go(v) { view = v; sheet = null; history.pushState(v, ''); render(true); }
window.addEventListener('popstate', e => { sheet = null; view = e.state || { name: 'home' }; render(true); });

function render(top) {
  const app = $('#app');
  if (!S) app.innerHTML = vWelcome();
  else {
    autoClose();
    const fn = { home: vHome, session: vSession, exercise: vExercise, settings: vSettings }[view.name] || vHome;
    let html;
    try { html = fn(); } catch (err) { console.error(err); view = { name: 'home' }; html = vHome(); }
    app.innerHTML = html + (sheet ? vSheet() : '');
  }
  if (top) window.scrollTo(0, 0);
}

/* ================= telas ================= */
function vWelcome() {
  return `
  <header class="bar"><div class="title"><b>Meu Treino</b></div></header>
  <main>
    <div class="card">
      <h3>Bem-vindo</h3>
      <p>Para começar, importe o arquivo de dados (<b>meu-treino-dados.json</b>). Ele traz o seu programa de treino e os seus últimos registros.</p>
      <p class="muted">Seus dados ficam guardados só neste celular.</p>
      <button class="btn primary block" data-act="import">Escolher arquivo</button>
    </div>
  </main>`;
}

function vHome() {
  const wk = weekNow(), ph = S.settings.phase, info = phaseInfo(ph), tw = totalWeeks();
  const cur = current();
  const exp = expectedPhase(wk);
  let out = `<header class="bar"><div class="title"><b>Meu Treino</b><small>${esc(P().name)}</small></div>
    <button class="icon-btn" data-act="settings" aria-label="Ajustes">⚙</button></header><main>`;

  if (wk > tw) {
    out += `<div class="banner info"><p><b>Programa concluído!</b> Você passou das ${tw} semanas. Quando tiver o próximo ciclo, é só importar o novo arquivo.</p></div>`;
  } else if (exp > ph && S.settings.dismissedWeek !== wk) {
    const nx = phaseInfo(ph + 1);
    out += `<div class="banner"><p>Você está na <b>semana ${wk}</b>. Passar para a <b>Fase ${nx.n} — ${esc(nx.name)}</b>?<br><small>${esc(nx.desc)}</small></p>
      <div class="row"><button class="btn primary grow" data-act="phase-up">Passar</button><button class="btn grow" data-act="phase-later">Ainda não</button></div></div>`;
  }

  const bars = Array.from({ length: tw }, (_, i) => {
    const w = i + 1, startOfPhase = P().phases.some(p => p.weeks[0] === w && w > 1);
    return `<i class="${w <= wk ? 'on' : ''} ${startOfPhase ? 'ph' : ''}"></i>`;
  }).join('');
  out += `<div class="card hero"><small>Fase ${ph} de ${P().phases.length}</small><b>${esc(info.name)}</b>
    <small>Semana ${Math.min(wk, tw)} de ${tw} · ${esc(info.desc)}</small><div class="progress">${bars}</div></div>`;

  if (cur) {
    const plan = planOf(cur);
    const done = plan.items.filter(it => entryStatus(cur, it.ex).st !== 'pending').length;
    out += `<button class="next-btn" data-act="open-session" data-id="${cur.id}"><small>TREINO EM ANDAMENTO · ${done}/${plan.items.length} exercícios</small>
      <b>${cur.workout} — ${esc(plan.name)}</b></button><div style="height:12px"></div>`;
  } else {
    const nx = nextWorkout();
    out += `<button class="next-btn" data-act="start" data-w="${nx}"><small>PRÓXIMO TREINO</small><b>${nx} — ${esc(P().plan[ph][nx].name)}</b></button>
      <div class="pick">${P().workoutOrder.map(w => `<button data-act="start" data-w="${w}">${w}<small>${esc(P().plan[ph][w].name.replace(' Body', ''))}</small></button>`).join('')}</div>
      <div style="height:12px"></div>`;
  }

  const lb = S.settings.lastBackup;
  const days = lb ? Math.floor((Date.now() - Date.parse(lb)) / DAY) : null;
  const real = S.sessions.filter(s => !s.imported && s.finished).length;
  if (real > 0 && (lb == null || days >= 7)) {
    out += `<div class="banner info"><p>${lb ? `Último backup há <b>${days} dias</b>.` : 'Você ainda não fez nenhum backup.'} Guarde uma cópia no seu Telegram.</p>
      <button class="btn block" data-act="export">Fazer backup agora</button></div>`;
  }

  const hist = sessionsDesc().filter(s => s.finished).slice(0, 10);
  out += `<div class="card"><h3>Últimos treinos</h3>`;
  out += hist.length ? `<div class="hist">${hist.map(s => {
    const n = Object.values(s.entries).filter(e => e.sets.some(x => x.done)).length;
    return `<button data-act="open-session" data-id="${s.id}"><span class="letter">${s.workout}</span>
      <span class="grow"><b>${esc(P().plan[s.phase]?.[s.workout]?.name || '')}</b><br><small>${esc(sessWhen(s))} · Fase ${s.phase} · ${n} exercício${n === 1 ? '' : 's'}</small></span></button>`;
  }).join('')}</div>` : `<div class="empty">Nenhum treino ainda.</div>`;
  out += `</div></main>`;
  return out;
}

function vSession() {
  const s = byId(view.id); if (!s) { view = { name: 'home' }; return vHome(); }
  const plan = planOf(s);
  let out = `<header class="bar"><button class="icon-btn" data-act="home" aria-label="Início">‹</button>
    <div class="title"><b>${s.workout} — ${esc(plan.name)}</b><small>${esc(sessWhen(s) || '')} · Fase ${s.phase} · Semana ${s.week}${s.finished ? ' · finalizado' : ''}</small></div></header><main>`;

  out += `<div class="ex-list">`;
  plan.items.forEach((it, i) => {
    const ex = exInfo(it.ex), st = entryStatus(s, it.ex);
    const cur = s.entries[it.ex];
    let sub;
    if (cur && st.done) sub = 'Hoje: ' + summary(cur, ex.kind);
    else { const l = lastEntry(it.ex, s.id); sub = l ? 'Última: ' + summary(l.e, ex.kind) : 'Sem registro anterior'; }
    const badge = st.st === 'done' ? '✓' : st.st === 'partial' ? `${st.done}/${st.total}` : '';
    out += `<button class="ex-row ${st.st}" data-act="open-ex" data-i="${i}"><span class="letter">${i + 1}</span>
      <span class="grow"><b>${esc(ex.name)}</b><small>${esc(sub)}</small></span><span class="st">${badge}</span></button>`;
  });
  out += `</div><div style="height:12px"></div>`;

  // cardio
  const c = s.cardio || { ...(lastCardio(s.id) || { type: 'Esteira', min: 20, speed: null }), done: false };
  out += `<div class="set ${c.done ? 'done' : ''}" id="cardio">
    <div class="set-h"><span class="tag t-set">Cardio</span><span class="rg">20–30 min após o treino</span>
    <button class="chk" data-act="cardio-done" aria-label="Confirmar cardio">✓</button></div>
    <div class="chips" style="margin-bottom:10px">${CARDIO_TYPES.map(t => `<button class="chip ${c.type === t ? 'on' : ''}" data-act="cardio-type" data-v="${t}">${t}</button>`).join('')}</div>
    <div class="set-b">
      ${stepper('cmin', c.min, 'min', 'cardio')}
      ${stepper('cspeed', c.speed, 'km/h', 'cardio')}
    </div></div>`;

  if (!s.finished) out += `<button class="btn ok block" data-act="finish">Finalizar treino</button><div style="height:8px"></div>`;
  out += `<button class="btn ghost danger block" data-act="delete-session">Excluir este treino</button>`;
  out += `</main>`;
  return out;
}

function stepper(field, val, unit, i, fmt = num) {
  return `<div class="step"><button data-act="dec" data-f="${field}" data-i="${i}" aria-label="Diminuir">−</button>
    <label><input data-f="${field}" data-i="${i}" inputmode="decimal" enterkeyhint="done" value="${esc(fmt(val))}" placeholder="—"><span class="u">${unit}</span></label>
    <button data-act="inc" data-f="${field}" data-i="${i}" aria-label="Aumentar">+</button></div>`;
}

function vExercise() {
  const s = byId(view.id); if (!s) { view = { name: 'home' }; return vHome(); }
  const plan = planOf(s), item = plan.items[view.idx];
  if (!item) { view = { name: 'session', id: s.id }; return vSession(); }
  const ex = exInfo(item.ex), kind = ex.kind;
  const e = ensureEntry(s, item);
  const last = lastEntry(item.ex, s.id);
  const rec = record(item.ex, s.id);

  let out = `<header class="bar"><button class="icon-btn" data-act="to-session" aria-label="Lista">‹</button>
    <div class="title"><small>Treino ${s.workout} · ${view.idx + 1} de ${plan.items.length}</small><b>${esc(ex.name)}</b></div></header><main>`;

  if (ex.variants?.length) {
    out += `<div class="chips" style="margin-bottom:12px">${ex.variants.map(v => `<button class="chip ${e.variant === v ? 'on' : ''}" data-act="variant" data-v="${esc(v)}">${esc(v)}</button>`).join('')}</div>`;
  }

  // prescrição do programa
  const presc = [];
  const opt = item.slots.filter(x => x.opt);
  for (const sl of item.slots.filter(x => !x.opt)) {
    if (sl.t === 'cluster') presc.push(`Cluster ${sl.blocksTxt || sl.blocks} blocos × ${rgTxt(sl.rg)} (pausa ${sl.pause})`);
    else if (sl.t === 'time') { presc.push(P().notes?.[item.ex]?.[s.phase] || '4 séries'); break; }
    else if (sl.t === 'set') { presc.push(`4 × ${rgTxt(sl.rg)} reps`); break; }
    else presc.push(`${TYPE_LABEL[sl.t]} ${rgTxt(sl.rg)}`);
  }
  if (opt.some(x => x.t === 'warmup')) presc[0] = 'Aquec. 2 × 15–20';
  out += `<div class="presc">Programa: ${esc([...new Set(presc)].join(' · '))}</div>`;

  // última vez
  if (last) {
    const types = [...new Set(last.e.sets.filter(x => x.done).map(x => x.t))];
    out += `<div class="last"><div class="h">Última vez · ${esc(sessWhen(last.s))} · Treino ${last.s.workout}${last.e.variant ? ' · ' + esc(last.e.variant) : ''}</div>`;
    for (const t of types) {
      const sets = last.e.sets.filter(x => x.done && x.t === t);
      const up = PROGRESS_TYPES.includes(t) && kind === 'load' && hitTop(sets);
      out += `<div class="l"><span class="tag t-${t}">${TYPE_LABEL[t]}</span>${sets.map(x => esc(fmtSet(x, kind))).join(' · ')}
        ${up ? '<span class="up">↑ subir 2,5–5 kg</span>' : ''}</div>`;
    }
    if (last.e.note) out += `<div class="note">📝 ${esc(last.e.note)}</div>`;
    if (e.variant && last.e.variant && e.variant !== last.e.variant) out += `<div class="note">⚠ Última vez foi com ${esc(last.e.variant)}.</div>`;
    if (rec != null && kind === 'load' && rec > 0) out += `<div class="rec">Recorde: ${num(rec)} kg</div>`;
    out += `</div>`;
  } else {
    out += `<div class="last"><div class="h">Primeira vez neste exercício.</div></div>`;
  }

  // séries
  const labels = setLabels(e.sets);
  e.sets.forEach((x, i) => {
    const sl = item.slots.find(z => z.t === x.t);
    const info = [];
    if (x.t === 'cluster') info.push(`blocos de ${rgTxt(x.rg)} · pausa ${x.pause || sl?.pause || '20 s'}`);
    else if (x.rg) info.push(x.t === 'time' ? `${x.rg} s` : `${rgTxt(x.rg)} reps`);
    if (sl?.rest) info.push('desc. ' + sl.rest);
    const miss = isMissing(x, kind);
    out += `<div class="set ${x.done ? 'done' : ''} ${miss ? 'miss' : ''}" data-set="${i}">
      <div class="set-h"><span class="tag t-${x.t}">${labels[i]}</span><span class="rg">${esc(info.join(' · '))}</span>
      <button class="x" data-act="rm" data-i="${i}" aria-label="Remover série">×</button>
      <button class="chk" data-act="done" data-i="${i}" aria-label="Confirmar série">✓</button></div>`;
    if (kind === 'time' || x.t === 'time') {
      out += `<div class="set-b">${stepper('sec', x.sec, 's', i, v => v == null ? '' : String(v))}</div>`;
    } else if (x.t === 'cluster') {
      out += `<div class="set-b">${stepper('w', x.w, 'kg', i)}</div>
        <div class="blocks">${x.blocks.map((b, j) => `<input class="bl" data-f="b" data-i="${i}" data-j="${j}" inputmode="numeric" enterkeyhint="next" value="${b ?? ''}" placeholder="${rgTxt(x.rg)}">`).join('')}
        <button class="plus" data-act="block-add" data-i="${i}" aria-label="Adicionar bloco">+</button>
        ${x.blocks.length > 1 ? `<button class="plus" data-act="block-rm" data-i="${i}" aria-label="Remover bloco">−</button>` : ''}</div>`;
    } else {
      out += `<div class="set-b">${stepper('w', x.w, 'kg', i)}${stepper('r', x.r, 'reps', i, v => v == null ? '' : String(v))}</div>`;
    }
    const hints = [];
    const prevT = lastOfType(item.ex, x.t, s.id);
    const firstOfType = e.sets.findIndex(z => z.t === x.t) === i;
    if (!x.done && firstOfType && prevT && PROGRESS_TYPES.includes(x.t) && kind === 'load' && hitTop(prevT.sets)) hints.push('↑ Você bateu o topo da faixa na última vez: suba 2,5–5 kg');
    if (x.ref && !x.done) hints.push('Carga sugerida com base no seu working set. Ajuste se precisar.');
    if (x.done && kind === 'load' && x.t !== 'warmup' && x.w != null && rec != null && x.w > rec) hints.push('<span class="pr">🏆 Novo recorde!</span>');
    if (hints.length) out += `<div class="hint">${hints.join('<br>')}</div>`;
    out += `<div class="hint miss-hint">Falta anotar as reps.</div>`;
    out += `</div>`;
  });

  out += `<button class="btn block" data-act="add-sheet">+ Série</button><div style="height:12px"></div>`;
  out += `<div class="card"><h3>Observação</h3><textarea data-f="note" placeholder="Ex.: barra no cross, banco na posição 3...">${esc(e.note)}</textarea></div>`;
  out += `</main><nav class="navbar">
    <button class="btn" data-act="prev" ${view.idx === 0 ? 'disabled' : ''}>‹ Anterior</button>
    <button class="btn" data-act="to-session">Lista</button>
    <button class="btn primary" data-act="next">${view.idx === plan.items.length - 1 ? 'Concluir' : 'Próximo ›'}</button></nav>`;
  return out;
}

function vSheet() {
  const s = byId(view.id), item = planOf(s).items[view.idx];
  const types = [...new Set(item.slots.map(x => x.t))];
  return `<div class="sheet-bg" data-act="close-sheet"><div class="sheet" data-stop="1"><h3>Adicionar série</h3>
    ${types.map(t => { const sl = item.slots.filter(x => x.t === t); const rg = sl[sl.length - 1].rg;
      return `<button class="btn block" data-act="add" data-t="${t}"><span class="tag t-${t}">${TYPE_LABEL[t]}</span> ${esc(TYPE_NAME[t])}${rg ? ' · ' + rgTxt(rg) + (t === 'time' ? ' s' : ' reps') : ''}</button>`; }).join('')}
    <button class="btn ghost block" data-act="close-sheet">Cancelar</button></div></div>`;
}

function vSettings() {
  const lb = S.settings.lastBackup;
  return `<header class="bar"><button class="icon-btn" data-act="home" aria-label="Início">‹</button><div class="title"><b>Ajustes</b></div></header><main>
    <div class="card"><h3>Programa</h3>
      <label class="muted">Início da semana 1</label>
      <input type="date" data-f="startDate" value="${esc(S.settings.startDate)}">
      <div style="height:12px"></div>
      <label class="muted">Fase atual</label>
      <select data-f="phase">${P().phases.map(p => `<option value="${p.n}" ${p.n === S.settings.phase ? 'selected' : ''}>Fase ${p.n} — ${esc(p.name)} (sem. ${p.weeks[0]}–${p.weeks[1]})</option>`).join('')}</select>
      <p class="muted" style="margin:10px 0 0">Hoje: semana ${weekNow()} do programa.</p>
    </div>
    <div class="card"><h3>Backup</h3>
      <p class="muted" style="margin-top:0">${lb ? 'Último backup: ' + new Date(lb).toLocaleString('pt-BR') : 'Nenhum backup feito ainda.'}</p>
      <button class="btn primary block" data-act="export">Fazer backup (enviar para o Telegram)</button><div style="height:8px"></div>
      <button class="btn block" data-act="import">Restaurar backup / importar arquivo</button>
    </div>
    <div class="card"><h3>Sobre</h3><p class="muted" style="margin:0">Meu Treino v${VERSION}. Dados guardados só neste aparelho.<br>${S.sessions.length} treinos registrados.</p></div>
    <button class="btn ghost danger block" data-act="wipe">Apagar todos os dados</button>
  </main>`;
}

/* ================= ações ================= */
function curExercise() {
  const s = byId(view.id), item = planOf(s).items[view.idx];
  return { s, item, e: ensureEntry(s, item), kind: exInfo(item.ex).kind };
}

document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (!el) return;
  if (el.dataset.act === 'close-sheet' && ev.target.closest('[data-stop]') && !ev.target.closest('.btn')) return;
  const a = el.dataset.act, d = el.dataset;
  switch (a) {
    case 'home': go({ name: 'home' }); break;
    case 'settings': go({ name: 'settings' }); break;
    case 'start': {
      const cur = current();
      if (cur) { go({ name: 'session', id: cur.id }); break; }
      startSession(d.w); break;
    }
    case 'open-session': go({ name: 'session', id: d.id }); break;
    case 'open-ex': go({ name: 'exercise', id: view.id, idx: +d.i }); break;
    case 'to-session': go({ name: 'session', id: view.id }); break;
    case 'prev': if (view.idx > 0) go({ ...view, idx: view.idx - 1 }); break;
    case 'next': {
      const n = planOf(byId(view.id)).items.length;
      if (view.idx < n - 1) go({ ...view, idx: view.idx + 1 }); else go({ name: 'session', id: view.id });
      break;
    }
    case 'phase-up': S.settings.phase = Math.min(P().phases.length, S.settings.phase + 1); save(); toast('Fase ' + S.settings.phase + ' ativada'); render(); break;
    case 'phase-later': S.settings.dismissedWeek = weekNow(); save(); render(); break;

    case 'variant': { const { e } = curExercise(); e.variant = e.variant === d.v ? '' : d.v; save(); render(); break; }
    case 'inc': case 'dec': stepValue(d.f, d.i, a === 'inc' ? 1 : -1); break;
    case 'done': {
      const { e } = curExercise(); const x = e.sets[+d.i];
      x.done = !x.done; save(); render(); break;
    }
    case 'rm': {
      const { e } = curExercise(); const x = e.sets[+d.i];
      if (x.done && !confirm('Remover esta série já anotada?')) break;
      e.sets.splice(+d.i, 1); save(); render(); break;
    }
    case 'block-add': { const { e } = curExercise(); e.sets[+d.i].blocks.push(null); save(); render(); break; }
    case 'block-rm': { const { e } = curExercise(); e.sets[+d.i].blocks.pop(); save(); render(); break; }
    case 'add-sheet': sheet = true; render(); break;
    case 'close-sheet': sheet = null; render(); break;
    case 'add': { const { s, item } = curExercise(); addSet(s, item, d.t); sheet = null; render(); break; }

    case 'cardio-type': { const c = cardio(); c.type = d.v; c.done = true; save(); render(); break; }
    case 'cardio-done': { const c = cardio(); c.done = !c.done; save(); render(); break; }
    case 'finish': finish(); break;
    case 'delete-session': {
      if (!confirm('Excluir este treino e tudo o que foi anotado nele?')) break;
      S.sessions = S.sessions.filter(s => s.id !== view.id); save(); go({ name: 'home' }); break;
    }
    case 'export': exportData(); break;
    case 'import': $('#file').click(); break;
    case 'wipe': {
      if (!confirm('Apagar TODOS os dados deste aparelho? Isso não pode ser desfeito.')) break;
      if (!confirm('Tem certeza? Faça um backup antes, se ainda não fez.')) break;
      localStorage.removeItem(KEY); S = null; view = { name: 'home' }; render(true); break;
    }
  }
});

function cardio() {
  const s = byId(view.id);
  if (!s.cardio) s.cardio = { ...(lastCardio(s.id) || { type: 'Esteira', min: 20, speed: null }), done: false };
  return s.cardio;
}

function stepValue(f, i, dir) {
  if (f === 'cmin' || f === 'cspeed') {
    const c = cardio(), k = f === 'cmin' ? 'min' : 'speed', step = f === 'cmin' ? 5 : 0.5;
    if (c[k] == null) c[k] = k === 'speed' ? 5 : 20;
    else c[k] = Math.max(0, Math.round((c[k] + dir * step) * 10) / 10);
    c.done = true;
    save(); render(); return;
  }
  const { e } = curExercise(); const x = e.sets[+i];
  if (f === 'w') x.w = Math.max(0, Math.round(((x.w ?? 0) + dir * 2.5) * 100) / 100);
  else if (f === 'r') x.r = x.r == null ? (dir > 0 ? (rangeLow(x.rg) ?? 1) : null) : Math.max(0, x.r + dir);
  else if (f === 'sec') x.sec = Math.max(0, (x.sec ?? 0) + dir * 15);
  x.done = true; delete x.ref; save(); render();
}

document.addEventListener('input', ev => {
  const el = ev.target, f = el.dataset.f;
  if (!f || !S) return;
  if (f === 'note') { const { e } = curExercise(); e.note = el.value; save(); return; }
  if (f === 'startDate') { if (el.value) { S.settings.startDate = el.value; S.settings.dismissedWeek = null; save(); } return; }
  if (f === 'phase') { S.settings.phase = +el.value; save(); toast('Fase ' + el.value + ' ativada'); return; }
  if (f === 'cmin' || f === 'cspeed') {
    const c = cardio(); c[f === 'cmin' ? 'min' : 'speed'] = parseNum(el.value); c.done = true; save();
    $('#cardio')?.classList.add('done'); return;
  }
  const { e, kind } = curExercise(); const x = e.sets[+el.dataset.i]; if (!x) return;
  if (f === 'w') x.w = parseNum(el.value);
  else if (f === 'r') x.r = parseNum(el.value);
  else if (f === 'sec') x.sec = parseNum(el.value);
  else if (f === 'b') x.blocks[+el.dataset.j] = parseNum(el.value);
  x.done = true; delete x.ref; save();
  const card = el.closest('.set');
  if (card) { card.classList.add('done'); card.classList.toggle('miss', isMissing(x, kind)); }
});
// Campos numéricos não redesenham a tela ao sair (o card já é atualizado na hora pelo 'input'),
// para não perder o cursor nem "engolir" um toque no ✓ logo depois de digitar.
document.addEventListener('change', ev => {
  const f = ev.target.dataset.f;
  if (f === 'phase' || f === 'startDate') render();
});
// seleciona o conteúdo ao tocar num número (mais fácil de digitar por cima)
document.addEventListener('focusin', ev => {
  if (ev.target.matches('.step input, .bl')) setTimeout(() => ev.target.select(), 0);
});

function finish() {
  const s = byId(view.id), plan = planOf(s);
  const pending = plan.items.filter(it => entryStatus(s, it.ex).st === 'pending').map(it => exInfo(it.ex).name);
  let unconf = 0, miss = 0;
  for (const it of plan.items) {
    const e = s.entries[it.ex]; if (!e || !e.sets.some(x => x.done)) continue;
    unconf += e.sets.filter(x => !x.done).length;
    miss += e.sets.filter(x => isMissing(x, exInfo(it.ex).kind)).length;
  }
  const warn = [];
  if (pending.length) warn.push(`${pending.length} exercício(s) sem registro: ${pending.join(', ')}`);
  if (unconf) warn.push(`${unconf} série(s) não confirmada(s) — não serão contadas`);
  if (miss) warn.push(`${miss} série(s) sem reps anotadas`);
  if (warn.length && !confirm('Atenção:\n\n• ' + warn.join('\n• ') + '\n\nFinalizar mesmo assim?')) return;
  s.finished = true; save(); toast('Treino finalizado 💪'); go({ name: 'home' });
}

/* ================= backup ================= */
async function exportData() {
  const stamp = todayStr();
  S.settings.lastBackup = new Date().toISOString();
  const json = JSON.stringify({ app: 'meu-treino', format: 1, exportedAt: S.settings.lastBackup, ...S });
  save();
  const share = new File([json], `meu-treino-backup-${stamp}.txt`, { type: 'text/plain' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [share] })) {
      await navigator.share({ files: [share], title: 'Backup Meu Treino' });
      toast('Backup enviado'); render(); return;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') { toast('Backup cancelado'); return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  a.download = `meu-treino-backup-${stamp}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Backup salvo em Downloads'); render();
}

$('#file').addEventListener('change', async ev => {
  const file = ev.target.files[0]; ev.target.value = '';
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch { alert('Arquivo inválido.'); return; }
  if (data.app !== 'meu-treino' || !data.program || !data.settings) { alert('Este arquivo não é do Meu Treino.'); return; }
  if (!Array.isArray(data.sessions)) {
    // arquivo só com programa novo (troca de ciclo): mantém o histórico
    if (!S) { S = { program: data.program, settings: data.settings, sessions: [] }; }
    else if (!confirm('Importar o novo programa? Seu histórico será mantido.')) return;
    else { S.program = data.program; S.settings = { ...S.settings, ...data.settings, lastBackup: S.settings.lastBackup }; }
  } else {
    if (S && !confirm(`Substituir os dados atuais por este arquivo?\n(${data.sessions.length} treinos no arquivo)`)) return;
    S = { program: data.program, settings: data.settings, sessions: data.sessions };
  }
  save(); view = { name: 'home' }; history.replaceState(view, ''); render(true); toast('Dados importados');
});

/* ================= início ================= */
history.replaceState(view, '');
render(true);
if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
