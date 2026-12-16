/* Sagrado · Portal y Tareas de cocina (usa las utilidades de app.js) */
const LV = { 3: 'Difícil', 2: 'Media', 1: 'Fácil' };
const K = { view: null, date: null, week: null, tasks: [], workers: [], rests: [], day: null, dts: [], drafts: {}, hist: null, lv: 0, q: '' };

/* ---------- fechas (texto AAAA-MM-DD, hora de Lima) ---------- */
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dowOf = (d) => new Date(d + 'T12:00:00Z').getUTCDay();
const mondayOf = (d) => addDays(d, -((dowOf(d) + 6) % 7));
const dm = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);
const dayLabel = (d) => `${DAYS_L[dowOf(d)]} ${dm(d)}`;
const plain = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- reparto ---------- */
/* tasks: [{id, task_id, level}] · wids: trabajadores · base: {wid:{1,2,3}} ya asignadas · hist: {pts:{wid}, seen:{wid:{task_id:peso}}} */
function distribute(tasks, wids, base = {}, hist = { pts: {}, seen: {} }, rnd = Math.random) {
  if (!wids.length) return {};
  const add = {}, jit = {};
  wids.forEach((w) => { add[w] = { 1: 0, 2: 0, 3: 0 }; jit[w] = rnd(); });
  const cnt = (w, l) => (base[w]?.[l] || 0) + add[w][l];
  const pts = (w) => cnt(w, 1) + 2 * cnt(w, 2) + 3 * cnt(w, 3);
  const past = (w) => hist.pts[w] || 0;
  // 1) de difícil a fácil, siempre a quien lleva menos puntos
  [3, 2, 1].forEach((l) => tasks.filter((t) => t.level === l).forEach(() => {
    const w = wids.slice().sort((a, b) => pts(a) - pts(b) || cnt(a, l) - cnt(b, l) || past(a) - past(b) || jit[a] - jit[b])[0];
    add[w][l]++;
  }));
  // 2) mejora: mover o intercambiar mientras el reparto quede más parejo
  const score = () => {
    const v = (f) => { const a = wids.map(f); const m = a.reduce((x, y) => x + y, 0) / a.length; return a.reduce((x, y) => x + (y - m) ** 2, 0); };
    return v(pts) + 0.25 * [1, 2, 3].reduce((s, l) => s + v((w) => cnt(w, l)), 0);
  };
  for (let guard = 0; guard < 300; guard++) {
    let best = score() - 1e-9, act = null;
    for (const a of wids) for (const b of wids) if (a !== b) for (const l of [1, 2, 3]) if (add[a][l]) for (const g of [0, 1, 2, 3]) {
      if (g === l || (g && !add[b][g])) continue;
      const mv = (s) => { add[a][l] -= s; add[b][l] += s; if (g) { add[b][g] -= s; add[a][g] += s; } };
      mv(1); const sc = score(); if (sc < best) { best = sc; act = mv; } mv(-1);
    }
    if (!act) break; act(1);
  }
  // 3) qué tarea le toca a cada quien: evitar que repita las de días pasados
  const out = {};
  [3, 2, 1].forEach((l) => {
    const ts = tasks.filter((t) => t.level === l).map((t) => [rnd(), t]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    const slots = wids.flatMap((w) => Array(add[w][l]).fill(w));
    const c = (t, w) => hist.seen[w]?.[t.task_id] || 0;
    for (let moved = true, g = 0; moved && g < 50; g++) {
      moved = false;
      for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) {
        if (c(ts[i], slots[j]) + c(ts[j], slots[i]) < c(ts[i], slots[i]) + c(ts[j], slots[j]) - 1e-9) { [slots[i], slots[j]] = [slots[j], slots[i]]; moved = true; }
      }
    }
    ts.forEach((t, i) => (out[t.id] = slots[i]));
  });
  return out;
}

/* ---------- portal ---------- */
const canPedidos = () => isAdmin() || (S.me.modules || ['pedidos']).includes('pedidos');
const canTareas = () => isAdmin() || (S.me.modules || []).includes('tareas');
function setTitle(t) { $('.top-txt b').textContent = t; document.title = 'Sagrado · ' + t; }
function hideTabs() { $('#tabs').classList.add('hidden'); document.body.classList.remove('has-tabs'); }
const multi = () => canPedidos() && canTareas();
function home() {
  $('#btnHome').classList.toggle('hidden', true);
  if (!multi()) {
    if (canTareas()) return goK('elegir');
    if (canPedidos()) return go('nuevo');
  }
  S.view = null; K.view = null; setTitle('Portal'); hideTabs();
  $('#nav').classList.add('hidden'); $('#bar').classList.add('hidden'); setStick(); window.scrollTo(0, 0);
  if (!multi()) { $('#app').innerHTML = '<div class="empty">Tu usuario todavía no tiene secciones habilitadas.<br>Pide acceso al administrador.</div>'; return; }
  $('#app').innerHTML = `<h2>Hola, ${esc(S.me.full_name.split(' ')[0])}</h2>
    <button class="door" data-g="tareas"><i>🍳</i><span><b>Tareas de cocina</b><small>${isAdmin() ? 'Elegir tareas, repartirlas y enviarlas' : 'Elegir las tareas del día'}</small></span></button>
    <button class="door" data-g="pedidos"><i>🛒</i><span><b>Pedidos</b><small>${isAdmin() ? 'Aprobar y enviar a proveedores' : 'Pedir insumos por proveedor'}</small></span></button>
    ${isAdmin() ? '<button class="door" data-g="usuarios"><i>👥</i><span><b>Usuarios</b><small>Crear accesos y contraseñas</small></span></button>' : ''}`;
  $$('.door').forEach((b) => (b.onclick = () => ({ tareas: () => goK(isAdmin() ? 'rol' : 'elegir'), pedidos: () => go(isAdmin() ? 'pedidos' : 'nuevo'), usuarios: () => go('usuarios') })[b.dataset.g]()));
}
function showHomeBtn() { $('#btnHome').classList.toggle('hidden', !multi()); }

/* ---------- navegación de tareas ---------- */
const kErr = (e) => {
  const m = e?.message || String(e);
  if (m.includes('duplicate key') && m.includes('kitchen_tasks_name')) return 'Esa tarea ya existe en la lista';
  if (m.includes('violates foreign key')) return 'Ya tiene tareas en el historial. Desactívalo en su lugar.';
  if (m.includes('row-level security')) return 'El rol de ese día ya se guardó. Pide el cambio al administrador.';
  if (/fetch|network/i.test(m)) return 'Sin conexión. Revisa tu internet e intenta de nuevo.';
  return m;
};
const bad = (e) => { toast(kErr(e), true); };
async function goK(v) {
  S.view = null; K.view = v; K.q = '';
  if (!K.date || K.date < today()) K.date = today();
  if (!K.week) K.week = mondayOf(today());
  setTitle('Tareas de cocina'); showHomeBtn();
  $('#nav').classList.add('hidden'); $('#bar').classList.add('hidden');
  if (isAdmin()) {
    $('#tabs').innerHTML = [['rol', '📋', 'Rol del día'], ['elegir', '✅', 'Elegir'], ['equipo', '👩‍🍳', 'Equipo'], ['lista', '📝', 'Lista']]
      .map(([k, i, t]) => `<button data-v="${k}" class="${k === v ? 'on' : ''}"><i>${i}</i>${t}</button>`).join('');
    $$('#tabs button').forEach((b) => (b.onclick = () => goK(b.dataset.v)));
    $('#tabs').classList.remove('hidden'); document.body.classList.add('has-tabs');
  } else hideTabs();
  setStick(); window.scrollTo(0, 0);
  $('#app').innerHTML = '<div class="empty">Cargando…</div>';
  await reloadK(v);
}
const drawK = () => ({ rol: viewRol, elegir: viewElegir, equipo: viewEquipo, lista: viewLista })[K.view]?.();
async function reloadK(v = K.view) {
  const d = K.date;
  try { await loadK(d); } catch (e) {
    if (K.view !== v) return;
    $('#app').innerHTML = '<div class="empty">No se pudo cargar.<br><br><button class="btn" id="retry">Intentar de nuevo</button></div>';
    $('#retry').onclick = () => goK(v); return bad(e);
  }
  if (K.view === v && K.date === d) drawK();
}
async function loadK(d) {
  await flushNotes();
  const none = Promise.resolve({ data: [] });
  const rs = await Promise.all([
    sb.from('kitchen_tasks').select('*').order('name'),
    sb.from('kitchen_day_tasks').select('*').eq('day', d).order('id'),
    sb.from('kitchen_days').select('*').eq('day', d).maybeSingle(),
    isAdmin() ? sb.from('kitchen_workers').select('*').order('sort').order('id') : none,
    isAdmin() ? sb.from('kitchen_rest_changes').select('*').gte('week_start', addDays(today(), -35)) : none,
    isAdmin() ? sb.from('kitchen_day_tasks').select('day,task_id,level,worker_id').gte('day', addDays(d, -21)).lt('day', d).not('worker_id', 'is', null).limit(1000) : none,
  ]);
  const er = rs.find((r) => r.error); if (er) throw er.error;
  if (K.date !== d) return;
  K.tasks = rs[0].data.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  K.dts = rs[1].data; K.day = rs[2].data || null; K.workers = rs[3].data; K.rests = rs[4].data;
  K.hist = histOf(rs[5].data, d);
  if (isAdmin()) syncDraft();
}
function histOf(rows, d) {
  const h = { pts: {}, seen: {} }; const days = {};
  rows.forEach((r) => {
    const ago = Math.max(1, Math.round((Date.parse(d) - Date.parse(r.day)) / 864e5));
    h.pts[r.worker_id] = (h.pts[r.worker_id] || 0) + r.level;
    (days[r.worker_id] = days[r.worker_id] || new Set()).add(r.day);
    if (r.task_id) { const s = (h.seen[r.worker_id] = h.seen[r.worker_id] || {}); s[r.task_id] = (s[r.task_id] || 0) + 1 + 3 / ago; }
  });
  Object.keys(h.pts).forEach((w) => (h.pts[w] /= days[w].size));
  return h;
}
const wk = (id) => K.workers.find((w) => w.id === id);
const wName = (w) => w ? (w.person ? `${w.person}` : w.position) : '¿?';
const wSub = (w) => w.person ? w.position : '';
function restOf(w, d) { const c = K.rests.find((r) => r.worker_id === w.id && r.week_start === mondayOf(d)); return c ? c.rest_dow : w.rest_dow; }
const isRest = (w, d) => restOf(w, d) === dowOf(d);

/* ---------- barra de fecha ---------- */
function dateBar() {
  const t = today(), tm = addDays(t, 1), o = K.date !== t && K.date !== tm;
  return `<div class="dates"><button class="chip ${K.date === t ? 'on' : ''}" data-dt="${t}">Hoy ${dm(t)}</button><button class="chip ${K.date === tm ? 'on' : ''}" data-dt="${tm}">Mañana ${dm(tm)}</button>
    <label class="chip ${o ? 'on' : ''}">📅 ${o ? DAYS[dowOf(K.date)] + ' ' + dm(K.date) : 'Otro día'}<input type="date" id="dOther" aria-label="Elegir otro día" value="${K.date}" ${isAdmin() ? '' : `min="${t}"`}></label></div>`;
}
function bindDate() {
  const set = (d) => { if (!d || d === K.date) return; K.date = d; $('#bar').classList.add('hidden'); reloadK(); };
  $$('[data-dt]').forEach((b) => (b.onclick = () => set(b.dataset.dt)));
  $('#dOther').onchange = (e) => set(e.target.value);
  $('#dOther').onclick = (e) => { try { e.target.showPicker(); } catch (x) {} };
}

/* ---------- observaciones (se guardan solas) ---------- */
const notes = { wait: {}, busy: Promise.resolve(true) };
function queueNote(t, val) { t.note = val.trim(); clearTimeout(notes.timer); notes.wait[t.id] = t.note; notes.timer = setTimeout(flushNotes, 700); }
function flushNotes() {
  clearTimeout(notes.timer);
  const w = notes.wait; notes.wait = {};
  notes.busy = notes.busy.then(async (prev) => {
    let good = prev;
    for (const id of Object.keys(w)) {
      let r; try { r = await sb.rpc('set_kitchen_note', { p_id: +id, p_note: w[id] }); } catch (e) { r = { error: e }; }
      if (r.error) { good = false; toast('No se guardó la observación. ' + kErr(r.error), true); }
    }
    return good;
  });
  const p = notes.busy; notes.busy = p.then(() => true); return p;
}
window.addEventListener('pagehide', flushNotes);

/* ---------- elegir tareas ---------- */
const lvTag = (l) => `<span class="lv l${l}">${LV[l]}</span>`;
function viewElegir() {
  const past = K.date < today();
  const locked = !isAdmin() && (past || K.day?.saved);
  const chosen = new Map(K.dts.filter((t) => t.task_id).map((t) => [t.task_id, t]));
  const list = K.tasks.filter((t) => t.active || chosen.has(t.id));
  $('#app').innerHTML = `${dateBar()}
    <h2>Tareas para el ${dayLabel(K.date)}</h2>
    ${locked ? `<div class="lockbox">🔒 ${past ? 'Ese día ya pasó.' : 'El rol de este día ya se guardó. Para agregar algo, habla con el administrador.'}</div>` : ''}
    <div class="finder"><input class="search" id="q" placeholder="Buscar tarea…" inputmode="search" aria-label="Buscar tarea" value="${esc(K.q)}">
      <div class="seg">${[[0, 'Todas'], [3, 'Difícil'], [2, 'Media'], [1, 'Fácil'], [9, 'Elegidas']].map(([k, t]) => `<button data-l="${k}">${t}</button>`).join('')}</div></div>
    ${locked ? '' : `<div class="btns" style="margin-bottom:10px"><button class="btn sm sec" id="nw">+ Nueva tarea</button>${K.dts.length ? '' : '<button class="btn sm sec" id="cp">Copiar las del último día</button>'}</div>`}
    <div id="tl">${list.map((t) => `<div class="pk"><button class="pick ${chosen.has(t.id) ? 'on' : ''}" data-t="${t.id}" aria-pressed="${chosen.has(t.id)}" ${locked ? 'disabled' : ''}><span class="ck"></span><span class="nm">${esc(t.name)}</span>${lvTag(t.level)}</button>${chosen.has(t.id) ? obsHtml(chosen.get(t.id), locked) : ''}</div>`).join('')}</div>
    <div class="empty hidden" id="none">No hay tareas aquí</div>`;
  bindDate();
  const filt = () => {
    const q = plain(K.q.trim()); let n = 0;
    $$('#tl .pick').forEach((b) => {
      const t = K.tasks.find((x) => x.id === +b.dataset.t);
      const ok = (!K.lv || (K.lv === 9 ? b.classList.contains('on') : t.level === K.lv)) && (!q || plain(t.name).includes(q));
      b.parentElement.classList.toggle('hidden', !ok); if (ok) n++;
    });
    $$('.seg button').forEach((b) => b.classList.toggle('on', +b.dataset.l === K.lv));
    $('#none').classList.toggle('hidden', n > 0);
  };
  $('#q').oninput = (e) => { K.q = e.target.value; filt(); };
  $$('.seg button').forEach((b) => (b.onclick = () => { K.lv = +b.dataset.l; filt(); }));
  filt(); barElegir();
  if (locked) return;
  $$('#tl .pk').forEach(bindObs);
  $$('#tl .pick').forEach((b) => (b.onclick = () => togglePick(b)));
  $('#nw').onclick = () => taskForm(null, true);
  if ($('#cp')) $('#cp').onclick = copyLast;
}
const obsHtml = (t, locked) => locked && !t.note ? '' : `<input class="ob" data-o="${t.id}" maxlength="200" placeholder="Observaciones (opcional)" aria-label="Observaciones de ${esc(t.task_name)}" value="${esc(t.note)}" ${locked ? 'disabled' : ''}>`;
function bindObs(el) {
  const i = el.querySelector('.ob'); if (!i) return;
  const t = K.dts.find((x) => x.id === +i.dataset.o);
  i.oninput = () => queueNote(t, i.value);
  i.onchange = () => flushNotes();
  i.onkeydown = (e) => { if (e.key === 'Enter') i.blur(); };
}
async function togglePick(b) {
  if (b.dataset.busy) return;
  const id = +b.dataset.t, d = K.date, on = !b.classList.contains('on');
  const paint = (v) => { b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); };
  const old = K.dts.find((t) => t.task_id === id);
  if (!on && old?.note && !(await ask(`¿Quitar "${old.task_name}"? También se borra su observación.`, 'Quitar'))) return;
  if (old) delete notes.wait[old.id];
  b.dataset.busy = 1; paint(on);
  const r = on ? await sb.from('kitchen_day_tasks').insert({ day: d, task_id: id }).select().single()
    : await sb.from('kitchen_day_tasks').delete().eq('day', d).eq('task_id', id).select();
  delete b.dataset.busy;
  const dup = on && r.error?.message.includes('duplicate key');
  if (dup) return reloadK();
  if (r.error) { paint(!on); return bad(r.error); }
  if (!on && !r.data.length) { const still = await sb.from('kitchen_day_tasks').select('id').eq('day', d).eq('task_id', id); if (still.data?.length) { paint(true); return bad('El rol de ese día ya se guardó. Pide el cambio al administrador.'); } }
  if (K.date !== d) return;
  if (on) K.dts.push(r.data); else K.dts = K.dts.filter((t) => t.task_id !== id);
  const box = b.parentElement; box.querySelector('.ob')?.remove();
  if (on) { b.insertAdjacentHTML('afterend', obsHtml(r.data, false)); bindObs(box); }
  if (K.view === 'elegir') barElegir();
}
function barElegir() {
  const n = K.dts.length, bar = $('#bar');
  if (!n) return bar.classList.add('hidden');
  bar.innerHTML = isAdmin() ? `<button class="btn gold" id="toRol">Repartir · ${plural(n, 'tarea')}</button>`
    : `<div class="saved">✓ ${plural(n, 'tarea elegida').replace('tarea elegidas', 'tareas elegidas')}. Se guardan solas.</div>`;
  bar.classList.remove('hidden');
  if ($('#toRol')) $('#toRol').onclick = () => goK('rol');
}
async function copyLast() {
  const { data, error } = await sb.from('kitchen_day_tasks').select('day,task_id').lt('day', K.date).not('task_id', 'is', null).order('day', { ascending: false }).limit(200);
  if (error) return bad(error);
  if (!data.length) return toast('Todavía no hay un día anterior');
  const act = new Set(K.tasks.filter((t) => t.active).map((t) => t.id));
  const rows = data.filter((r) => r.day === data[0].day && act.has(r.task_id)).map((r) => ({ day: K.date, task_id: r.task_id }));
  if (!rows.length) return toast('Las tareas de ese día ya no están activas');
  const r = await sb.from('kitchen_day_tasks').insert(rows);
  if (r.error) return bad(r.error);
  toast(`Copiadas las del ${dayLabel(data[0].day)} ✓`); reloadK();
}

/* ---------- formulario y lista de tareas ---------- */
function taskForm(t, pick) {
  let lv = t?.level || 0;
  openModal(`<div class="hd"><h2>${t ? 'Editar tarea' : 'Nueva tarea'}</h2><button class="x" id="mx" aria-label="Cerrar">✕</button></div>
    <label class="field"><span>Nombre de la tarea</span><input id="tN" maxlength="120" value="${esc(t?.name || (pick ? K.q.trim() : ''))}"></label>
    <div class="field"><span>Dificultad</span><div class="seg big">${[3, 2, 1].map((l) => `<button type="button" data-l="${l}" class="${l === lv ? 'on' : ''}">${LV[l]}<small>${plural(l, 'punto')}</small></button>`).join('')}</div></div>
    ${pick ? '<label class="field"><span>Observaciones para este día (opcional)</span><input id="tO" maxlength="200" placeholder="Ej. 3 litros, sin sal"></label>' : ''}
    ${t ? `<label class="switch field"><input type="checkbox" id="tA" ${t.active ? 'checked' : ''}> Activa (aparece para elegir)</label>` : ''}
    <button class="btn full" id="tS">${t ? 'Guardar' : pick ? 'Agregar y elegir para este día' : 'Agregar a la lista'}</button>
    ${t ? '<button class="btn sec full" id="tD" style="margin-top:8px;color:var(--mal)">Eliminar tarea</button>' : ''}`);
  $('#mx').onclick = closeModal;
  $$('#sheet .seg button').forEach((b) => (b.onclick = () => { lv = +b.dataset.l; $$('#sheet .seg button').forEach((x) => x.classList.toggle('on', x === b)); }));
  $('#tS').onclick = async () => {
    const name = $('#tN').value.trim();
    if (!name) return toast('Escribe el nombre de la tarea', true);
    if (!lv) return toast('Elige la dificultad', true);
    const b = $('#tS'); b.disabled = true;
    const r = t ? await sb.from('kitchen_tasks').update({ name, level: lv, active: $('#tA').checked }).eq('id', t.id)
      : await sb.from('kitchen_tasks').insert({ name, level: lv }).select().single();
    if (r.error) { b.disabled = false; return bad(r.error); }
    if (pick) { const p = await sb.from('kitchen_day_tasks').insert({ day: K.date, task_id: r.data.id, note: $('#tO').value.trim() }); if (p.error) bad(p.error); K.q = ''; }
    closeModal(); toast(t ? 'Guardado ✓' : 'Tarea agregada ✓'); reloadK();
  };
  if ($('#tD')) $('#tD').onclick = async () => {
    if (!(await ask(`¿Eliminar "${t.name}" de la lista? Los días anteriores la conservan.`, 'Eliminar'))) return taskForm(t, pick);
    const { error } = await sb.from('kitchen_tasks').delete().eq('id', t.id);
    if (error) return bad(error);
    toast('Tarea eliminada'); reloadK();
  };
}
function viewLista() {
  $('#bar').classList.add('hidden');
  $('#app').innerHTML = `<h2>Lista de tareas</h2><button class="btn gold full" id="nw" style="margin-bottom:12px">+ Nueva tarea</button>
    ${[3, 2, 1].map((l) => { const ts = K.tasks.filter((t) => t.level === l); return `<h3>${lvTag(l)} ${plural(ts.length, 'tarea')}</h3><div class="card tight">${ts.map((t) => `<button class="trow ${t.active ? '' : 'off'}" data-t="${t.id}"><span>${esc(t.name)}${t.created_by_name ? `<small>Agregada por ${esc(t.created_by_name)}</small>` : ''}</span><em>Editar</em></button>`).join('') || '<div class="empty">Sin tareas</div>'}</div>`; }).join('')}`;
  $('#nw').onclick = () => taskForm(null, false);
  $$('.trow').forEach((b) => (b.onclick = () => taskForm(K.tasks.find((t) => t.id === +b.dataset.t), false)));
}

/* ---------- rol del día ---------- */
function syncDraft() {
  const d = K.date, act = K.workers.filter((w) => w.active && !isRest(w, d)).map((w) => w.id);
  let D = K.drafts[d];
  if (!D || !D.dirty) {
    D = K.drafts[d] = { assign: {}, on: new Set(K.day?.saved ? K.day.worker_ids : act), dirty: false, warn: '' };
    K.dts.forEach((t) => { if (t.worker_id) D.assign[t.id] = t.worker_id; });
  }
  const ids = new Set(K.dts.map((t) => t.id));
  Object.keys(D.assign).forEach((i) => { if (!ids.has(+i)) delete D.assign[i]; });
  // quien descansa ese día no puede tener tareas (los días pasados quedan como fueron)
  if (d >= today()) K.workers.forEach((w) => { if (D.on.has(w.id) && (isRest(w, d) || !w.active)) { const n = dropWorker(D, w.id); if (n) D.warn = `${wName(w)} ya no trabaja ese día: ${plural(n, 'tarea')} sin asignar.`; } });
}
function dropWorker(D, wid) {
  D.on.delete(wid); let n = 0;
  Object.keys(D.assign).forEach((i) => { if (D.assign[i] === wid) { delete D.assign[i]; n++; } });
  if (n) D.dirty = true;
  return n;
}
const ptsOf = (ts) => ts.reduce((s, t) => s + t.level, 0);
const sortT = (ts) => ts.slice().sort((a, b) => b.level - a.level || a.task_name.localeCompare(b.task_name, 'es'));
function viewRol() {
  const d = K.date, D = K.drafts[d], past = d < today();
  const team = K.workers.filter((w) => w.active || D.on.has(w.id));
  const on = team.filter((w) => D.on.has(w.id));
  const loose = K.dts.filter((t) => !D.assign[t.id]);
  const any = K.dts.length > loose.length;
  const saved = K.day?.saved && !D.dirty && !loose.length;
  const tot = on.map((w) => ptsOf(K.dts.filter((t) => D.assign[t.id] === w.id)));
  const top = Math.max(1, ...tot);
  const row = (t) => `<button class="trow" data-dt2="${t.id}" ${past ? 'disabled' : ''}><span><i class="dot l${t.level}" title="${LV[t.level]}"></i>${esc(t.task_name)}${t.note ? `<small>Obs.: ${esc(t.note)}</small>` : ''}</span>${past ? '' : '<em>Cambiar</em>'}</button>`;
  $('#app').innerHTML = `${dateBar()}
    <h2>${cap(dayLabel(d))} ${saved ? '<span class="st aprobado">guardado</span>' : any ? '<span class="st pendiente">sin guardar</span>' : ''}</h2>
    ${past ? '' : `<details class="crew" ${!any || K.crew || D.warn ? 'open' : ''}><summary>¿Quién trabaja? <small>${plural(on.length, 'persona')}</small></summary><div class="team">${team.map((w) => { const r = isRest(w, d); return `<button class="who ${D.on.has(w.id) ? 'on' : ''} ${r ? 'rest' : ''}" data-w="${w.id}" aria-pressed="${D.on.has(w.id)}"><span class="ck"></span><span><b>${esc(wName(w))}</b><small>${r ? 'Descansa este día · cambiar' : esc(wSub(w)) || (D.on.has(w.id) ? 'Trabaja' : 'No trabaja')}</small></span></button>`; }).join('') || '<div class="empty">Agrega trabajadores en Equipo</div>'}</div></details>`}
    ${D.warn ? `<div class="lockbox">${esc(D.warn)}</div>` : ''}
    ${!K.dts.length ? `<div class="card empty">${past ? 'No hubo tareas este día.' : 'Todavía no hay tareas elegidas para este día.<br><br><button class="btn gold" id="goE">Elegir tareas</button>'}</div>` : ''}
    ${K.dts.length && !any ? `<div class="infobox"><b>${K.dts.length === 1 ? '1 tarea elegida' : K.dts.length + ' tareas elegidas'}</b> · ${plural(ptsOf(K.dts), 'punto')} para repartir entre ${plural(on.length, 'persona')}. <button class="lnk" id="goE">Ver o cambiar</button></div>` : ''}
    ${any && loose.length ? `<div class="card warn"><b>Sin asignar (${loose.length})</b>${sortT(loose).map(row).join('')}</div>` : ''}
    ${any ? on.map((w, i) => { const ts = sortT(K.dts.filter((t) => D.assign[t.id] === w.id)); return `<div class="card wcard"><div class="wh"><div><b>${esc(wName(w))}</b><small>${[3, 2, 1].map((l) => { const n = ts.filter((t) => t.level === l).length; return n ? `<i class="dot l${l}"></i>${n} ${n === 1 ? LV[l].toLowerCase() : { 3: 'difíciles', 2: 'medias', 1: 'fáciles' }[l]}` : ''; }).filter(Boolean).join(' ') || 'Sin tareas'}</small></div><div class="pt"><b>${tot[i]}</b> ${tot[i] === 1 ? 'punto' : 'puntos'}</div></div>
      <div class="meter"><span style="width:${Math.round(100 * tot[i] / top)}%"></span></div>${ts.map(row).join('')}</div>`; }).join('') : ''}
    ${any && !past ? `<div class="btns"><button class="btn sm sec" id="again">Repartir todo de nuevo</button><button class="btn sm sec" id="goE">Agregar o quitar tareas</button>${K.day?.saved ? '<button class="btn sm sec" id="reopen">Dejar que los usuarios agreguen</button>' : ''}</div>` : ''}`;
  bindDate();
  if ($('.crew') && any) $('.crew').ontoggle = (e) => (K.crew = e.target.open);
  if ($('#goE')) $('#goE').onclick = () => goK('elegir');
  $$('.who').forEach((b) => (b.onclick = () => {
    const w = wk(+b.dataset.w);
    if (isRest(w, d)) return restModal(w, d);
    D.warn = '';
    if (D.on.has(w.id)) { const n = dropWorker(D, w.id); if (n) D.warn = `${wName(w)} no trabaja: ${plural(n, 'tarea')} sin asignar.`; } else D.on.add(w.id);
    if (K.day?.saved) D.dirty = true;
    viewRol();
  }));
  $$('[data-dt2]').forEach((b) => (b.onclick = () => moveModal(K.dts.find((t) => t.id === +b.dataset.dt2))));
  if ($('#again')) $('#again').onclick = async () => { if (await ask('¿Repartir todo de nuevo? Se pierden los cambios que hiciste a mano.', 'Repartir', false)) spread(true); };
  if ($('#reopen')) $('#reopen').onclick = async () => {
    const { error } = await sb.from('kitchen_days').update({ saved: false }).eq('day', d); if (error) return bad(error);
    K.day.saved = false; D.dirty = true; toast('Listo: ya pueden agregar tareas. Vuelve a guardar el rol al terminar.'); viewRol();
  };
  const bar = $('#bar');
  if (past || !K.dts.length) return bar.classList.add('hidden');
  bar.innerHTML = !any ? '<button class="btn gold" id="bG">Generar rol automático</button>'
    : loose.length ? `<button class="btn gold" id="bG">Repartir ${loose.length === 1 ? 'la que falta' : `las ${loose.length} que faltan`}</button>`
      : saved ? '<button class="btn wa" id="bW">Enviar por WhatsApp</button>' : '<button class="btn ok" id="bS">Guardar rol</button>';
  bar.classList.remove('hidden');
  if ($('#bG')) $('#bG').onclick = () => spread(false);
  if ($('#bW')) $('#bW').onclick = sendModal;
  if ($('#bS')) $('#bS').onclick = saveRol;
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
function spread(all) {
  const D = K.drafts[K.date]; K.crew = false; const wids = K.workers.filter((w) => D.on.has(w.id)).map((w) => w.id);
  if (!wids.length) return toast('Marca quién trabaja ese día', true);
  if (all) D.assign = {};
  const base = {};
  K.dts.forEach((t) => { const w = D.assign[t.id]; if (w) { base[w] = base[w] || { 1: 0, 2: 0, 3: 0 }; base[w][t.level]++; } });
  Object.assign(D.assign, distribute(K.dts.filter((t) => !D.assign[t.id]), wids, base, K.hist));
  D.dirty = true; D.warn = ''; viewRol(); toast('Tareas repartidas ✓ Revisa y guarda');
}
function moveModal(t) {
  const D = K.drafts[K.date], on = K.workers.filter((w) => D.on.has(w.id));
  openModal(`<div class="hd"><h2>${esc(t.task_name)}</h2><button class="x" id="mx" aria-label="Cerrar">✕</button></div>
    <p class="muted">${lvTag(t.level)} ${plural(t.level, 'punto')}${t.added_by_name ? ` · elegida por ${esc(t.added_by_name)}` : ''}</p>
    <div class="field"><span>¿Quién la hace?</span><div class="team">${on.map((w) => `<button class="who ${D.assign[t.id] === w.id ? 'on' : ''}" data-m="${w.id}"><span class="ck"></span><span><b>${esc(wName(w))}</b><small>${plural(ptsOf(K.dts.filter((x) => D.assign[x.id] === w.id)), 'punto')}</small></span></button>`).join('')}</div></div>
    <label class="field"><span>Observaciones (opcional)</span><input id="nt" maxlength="200" placeholder="Ej. 3 litros, para el almuerzo" value="${esc(t.note)}"></label>
    <button class="btn full" id="mS">Listo</button>
    <button class="btn sec full" id="mD" style="margin-top:8px;color:var(--mal)">Quitar de este día</button>`);
  let to = D.assign[t.id];
  $('#mx').onclick = closeModal;
  $$('[data-m]').forEach((b) => (b.onclick = () => { to = +b.dataset.m; $$('[data-m]').forEach((x) => x.classList.toggle('on', x === b)); }));
  $('#mS').onclick = () => {
    const n = $('#nt').value.trim();
    if (n !== t.note) { queueNote(t, n); flushNotes(); }
    if (to !== D.assign[t.id]) { D.assign[t.id] = to; D.dirty = true; }
    closeModal(); viewRol();
  };
  $('#mD').onclick = async () => {
    const { error } = await sb.from('kitchen_day_tasks').delete().eq('id', t.id);
    if (error) return bad(error);
    K.dts = K.dts.filter((x) => x.id !== t.id); delete D.assign[t.id]; if (K.day?.saved) D.dirty = true;
    closeModal(); viewRol(); toast('Tarea quitada');
  };
}
async function saveRol() {
  const d = K.date, D = K.drafts[d], b = $('#bS'); b.disabled = true;
  await flushNotes();
  const { error } = await sb.rpc('save_kitchen_roster', { p_day: d, p_workers: [...D.on], p_assign: K.dts.map((t) => ({ id: t.id, worker_id: D.assign[t.id] })) });
  if (error) { bad(error); return reloadK(); }
  D.dirty = false; await reloadK();
  if (K.view === 'rol' && K.date === d && K.day?.saved) { toast('Rol guardado ✓'); sendModal(); }
}

/* ---------- WhatsApp ---------- */
function taskMsg(w, ts) {
  const L = ['*SAGRADO · Tareas de cocina*', cap(dayLabel(K.date)), '', `Hola ${wName(w)}, ${ts.length === 1 ? 'esta es tu tarea' : `estas son tus ${ts.length} tareas`}:`];
  [3, 2, 1].forEach((l) => { const x = sortT(ts).filter((t) => t.level === l); if (x.length) { L.push('', `*${LV[l]}*`); x.forEach((t) => L.push(`▫️ ${t.task_name}${t.note ? `\n     _Obs.: ${t.note}_` : ''}`)); } });
  L.push('', '¡Gracias!');
  return L.join('\n');
}
function sendModal() {
  const D = K.drafts[K.date];
  const ws = K.workers.filter((w) => D.on.has(w.id)).map((w) => [w, K.dts.filter((t) => D.assign[t.id] === w.id)]).filter((x) => x[1].length);
  openModal(`<div class="hd"><h2>Enviar tareas</h2><button class="x" id="mx" aria-label="Cerrar">✕</button></div>
    <p class="muted">Toca cada nombre: se abre WhatsApp con el mensaje listo y solo presionas enviar.</p>
    ${ws.map(([w, ts], i) => { const s = K.day.sent_ids.includes(w.id); return `<div class="card"><div class="wh"><div><b>${esc(wName(w))}</b><small>${plural(ts.length, 'tarea')} · ${w.phone ? esc(w.phone) : 'sin número'}</small></div>${s ? '<span class="st aprobado">abierto</span>' : ''}</div>
      ${w.phone ? `<button class="btn ${s ? 'sec' : 'wa'} full" data-wa="${i}">${s ? 'Enviar otra vez' : 'Enviar por WhatsApp'}</button>` : `<div class="btns"><button class="btn gold" style="flex:1" data-ph="${i}">Agregar número</button><button class="btn sec" style="flex:1" data-wa="${i}">Elegir contacto</button></div>`}</div>`; }).join('')}`);
  $('#mx').onclick = closeModal;
  $$('#sheet [data-ph]').forEach((b) => (b.onclick = () => workerForm(ws[+b.dataset.ph][0], sendModal)));
  $$('#sheet [data-wa]').forEach((b) => (b.onclick = async () => {
    const [w, ts] = ws[+b.dataset.wa];
    window.open(`https://wa.me/${phone(w.phone)}?text=${encodeURIComponent(taskMsg(w, ts))}`, '_blank');
    if (!K.day.sent_ids.includes(w.id)) {
      K.day.sent_ids = [...K.day.sent_ids, w.id]; sendModal();
      await sb.from('kitchen_days').update({ sent_ids: K.day.sent_ids }).eq('day', K.day.day);
    }
  }));
}

/* ---------- equipo y descansos ---------- */
async function setRest(w, week, dow) {
  const r = dow === w.rest_dow ? await sb.from('kitchen_rest_changes').delete().eq('worker_id', w.id).eq('week_start', week)
    : await sb.from('kitchen_rest_changes').upsert({ worker_id: w.id, week_start: week, rest_dow: dow });
  if (r.error) { bad(r.error); return false; }
  K.rests = K.rests.filter((x) => !(x.worker_id === w.id && x.week_start === week));
  if (dow !== w.rest_dow) K.rests.push({ worker_id: w.id, week_start: week, rest_dow: dow });
  return true;
}
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const weekTxt = (m) => `${dm(m)} al ${dm(addDays(m, 6))}`;
const restPills = (cur, week) => `<div class="wk">${WEEK.map((x, i) => `<button type="button" data-r="${x}" class="${x === cur ? 'on' : ''}">${DAYS[x]}${week ? `<small>${addDays(week, i).slice(8)}</small>` : ''}</button>`).join('')}</div>`;
function restModal(w, d) {
  const week = mondayOf(d);
  openModal(`<div class="hd"><h2>Cambiar descanso</h2><button class="x" id="mx" aria-label="Cerrar">✕</button></div>
    <p><b>${esc(wName(w))}</b> descansa el ${dayLabel(d)}. ¿Qué día descansará en su lugar? El cambio vale solo para la semana del ${weekTxt(week)}.</p>
    ${restPills(restOf(w, d), week)}
    <button class="btn sec full" id="noR" style="margin-top:10px">No descansa esta semana</button>`);
  $('#mx').onclick = closeModal;
  const put = async (x) => {
    if (x === restOf(w, d)) return closeModal();
    if (!(await setRest(w, week, x))) return;
    const D = K.drafts[K.date]; if (!isRest(w, d)) { D.on.add(w.id); if (K.day?.saved) D.dirty = true; }
    closeModal(); toast('Descanso cambiado ✓'); viewRol();
  };
  $$('#sheet [data-r]').forEach((b) => (b.onclick = () => put(+b.dataset.r)));
  $('#noR').onclick = () => put(-1);
}
function viewEquipo() {
  $('#bar').classList.add('hidden');
  const m = K.week, first = addDays(mondayOf(today()), -28), cur = mondayOf(today());
  $('#app').innerHTML = `<h2>Equipo y descansos</h2>
    <div class="card weekbar"><button class="btn sm sec" id="wp" aria-label="Semana anterior" ${m <= first ? 'disabled' : ''}>‹</button><div><b>${m === cur ? 'Esta semana' : m === addDays(cur, 7) ? 'Próxima semana' : 'Semana'}</b><small>${weekTxt(m)}</small></div><button class="btn sm sec" id="wn" aria-label="Semana siguiente">›</button></div>
    <p class="muted" style="margin:0 2px 10px">Toca otro día para cambiar el descanso solo en esa semana.</p>
    ${K.workers.map((w) => { const r = restOf(w, m), ch = r !== w.rest_dow; return `<div class="card ${w.active ? '' : 'dim'}" data-w="${w.id}"><div class="wh"><div><b>${esc(wName(w))}</b><small>${[wSub(w), w.phone || 'sin WhatsApp', w.active ? '' : 'inactivo'].filter(Boolean).map(esc).join(' · ')}</small></div><button class="btn sm sec" data-e>Editar</button></div>
      ${restPills(r, m)}<small class="muted">${ch ? `Cambiado. Su descanso fijo es ${w.rest_dow < 0 ? 'ninguno' : DAYS_L[w.rest_dow]}. <button class="lnk" data-back>Volver al fijo</button>` : r < 0 ? 'Sin descanso fijo' : `Descansa los ${DAYS_L[r]}${/s$/.test(DAYS_L[r]) ? '' : 's'}`}</small></div>`; }).join('')}
    <button class="btn gold full" id="nW">+ Agregar trabajador</button>`;
  const mv = (n) => { K.week = addDays(K.week, n); viewEquipo(); };
  $('#wp').onclick = () => mv(-7); $('#wn').onclick = () => mv(7);
  $('#nW').onclick = () => workerForm(null);
  $$('.card[data-w]').forEach((el) => {
    const w = wk(+el.dataset.w);
    const put = async (x) => { if (await setRest(w, m, x)) { toast('Descanso actualizado ✓'); viewEquipo(); } };
    el.querySelector('[data-e]').onclick = () => workerForm(w);
    el.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => { if (+b.dataset.r !== restOf(w, m)) put(+b.dataset.r); }));
    const bk = el.querySelector('[data-back]'); if (bk) bk.onclick = () => put(w.rest_dow);
  });
}
function workerForm(w, after) {
  let rest = w ? w.rest_dow : -1;
  const back = () => (after ? after() : closeModal());
  openModal(`<div class="hd"><h2>${w ? 'Editar trabajador' : 'Nuevo trabajador'}</h2><button class="x" id="mx" aria-label="Cerrar">✕</button></div>
    <label class="field"><span>Puesto</span><input id="wP" list="pos" maxlength="80" value="${esc(w?.position || '')}" placeholder="Ej. Cocinero de tercera línea"></label>
    <datalist id="pos"><option>Cocinero de primera línea<option>Cocinero de segunda línea<option>Cocinero de tercera línea<option>Cocinero de cuarta línea</datalist>
    <label class="field"><span>Nombre (opcional)</span><input id="wN" maxlength="60" value="${esc(w?.person || '')}"></label>
    <label class="field"><span>WhatsApp</span><input id="wT" inputmode="tel" value="${esc(w?.phone || '')}" placeholder="Ej. 987654321"></label>
    <div class="field"><span>Descanso fijo de cada semana</span>${restPills(rest)}<button class="btn sm sec ${rest < 0 ? 'sel' : ''}" id="wR" type="button" style="margin-top:8px">Sin descanso fijo</button></div>
    ${w ? `<label class="switch field"><input type="checkbox" id="wA" ${w.active ? 'checked' : ''}> Activo (aparece en el rol)</label>` : ''}
    <button class="btn full" id="wS">Guardar</button>
    ${w && !after ? '<button class="btn sec full" id="wD" style="margin-top:8px;color:var(--mal)">Eliminar trabajador</button>' : ''}`);
  $('#mx').onclick = back;
  const pick = (x) => { rest = x; $$('#sheet [data-r]').forEach((b) => b.classList.toggle('on', +b.dataset.r === x)); $('#wR').classList.toggle('sel', x < 0); };
  $$('#sheet [data-r]').forEach((b) => (b.onclick = () => pick(+b.dataset.r))); $('#wR').onclick = () => pick(-1);
  $('#wS').onclick = async () => {
    const row = { position: $('#wP').value.trim(), person: $('#wN').value.trim(), phone: $('#wT').value.trim(), rest_dow: rest };
    if (!row.position) return toast('Escribe el puesto', true);
    const n = phone(row.phone);
    if (row.phone && (n.length < 10 || n.length > 15)) return toast('Revisa el número: un celular peruano tiene 9 dígitos', true);
    if (w) row.active = $('#wA').checked; else row.sort = Math.max(0, ...K.workers.map((x) => x.sort)) + 1;
    const b = $('#wS'); b.disabled = true;
    const r = w ? await sb.from('kitchen_workers').update(row).eq('id', w.id) : await sb.from('kitchen_workers').insert(row);
    if (r.error) { b.disabled = false; return bad(r.error); }
    toast('Guardado ✓'); await reloadK(); back();
  };
  if ($('#wD')) $('#wD').onclick = async () => {
    if (!(await ask(`¿Eliminar a ${wName(w)}?`, 'Eliminar'))) return workerForm(w);
    const { error } = await sb.from('kitchen_workers').delete().eq('id', w.id);
    if (error) return bad(error);
    toast('Trabajador eliminado'); reloadK();
  };
}
