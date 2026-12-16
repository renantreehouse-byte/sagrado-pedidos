/* Sagrado · Pedidos */
const sb = supabase.createClient(window.SB_URL, window.SB_KEY);
const DAYS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const DAYS_L = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

const S = {
  me: null, cats: [], prods: [], units: [],
  view: null, cat: null, q: '',
  draft: { orderId: null, items: {}, note: '' },
  ofilter: 'pendiente', pcat: null,
};

/* ---------- utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isAdmin = () => S.me?.role === 'admin';
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : 0; };
const fq = (n) => (Math.round(num(n) * 1000) / 1000).toString();
function limaDow() {
  const d = new Date().toLocaleDateString('en-US', { timeZone: 'America/Lima', weekday: 'short' });
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(d);
}
const fdate = (iso, withTime = true) => new Date(iso).toLocaleString('es-PE', {
  timeZone: 'America/Lima', weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric',
  ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
});
const catById = (id) => S.cats.find((c) => c.id === id);
const prodById = (id) => S.prods.find((p) => p.id === id);
const openToday = (c) => c.active && c.allowed_days.includes(limaDow());
const daysTxt = (c) => c.allowed_days.length === 7 ? 'todos los días' : c.allowed_days.slice().sort().map((d) => DAYS[d]).join(', ');
const phone = (p) => { let d = String(p || '').replace(/\D/g, ''); if (d.length === 9) d = '51' + d; return d; };
const step = (u) => (u === 'kg' || u === 'litro' || u === 'galón') ? 0.5 : 1;

let tt;
function toast(msg, err = false) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (err ? ' err' : '');
  clearTimeout(tt); tt = setTimeout(() => (t.className = 'toast'), 2800);
}
function errMsg(e) {
  const m = e?.message || String(e);
  if (m.includes('Invalid login')) return 'Usuario o contraseña incorrectos';
  if (m.includes('violates foreign key')) return 'No se puede eliminar porque ya tiene pedidos. Desactívalo en su lugar.';
  return m;
}
function openModal(html) { $('#sheet').innerHTML = html; $('#modal').classList.remove('hidden'); document.body.style.overflow = 'hidden'; }
function closeModal() { $('#modal').classList.add('hidden'); $('#sheet').innerHTML = ''; document.body.style.overflow = ''; }
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
function ask(msg, okTxt = 'Sí, continuar', bad = true) {
  return new Promise((res) => {
    openModal(`<p style="font-size:17px;margin:6px 2px 16px">${esc(msg)}</p>
      <div class="btns"><button class="btn sec" id="aN" style="flex:1">Cancelar</button>
      <button class="btn ${bad ? 'bad' : 'ok'}" id="aY" style="flex:1">${esc(okTxt)}</button></div>`);
    $('#aN').onclick = () => { closeModal(); res(false); };
    $('#aY').onclick = () => { closeModal(); res(true); };
  });
}
const unitOpts = (sel) => {
  const list = S.units.map((u) => u.name);
  if (sel && !list.includes(sel)) list.unshift(sel);
  return list.map((u) => `<option ${u === sel ? 'selected' : ''}>${esc(u)}</option>`).join('');
};

/* ---------- borrador ---------- */
const dkey = () => 'sagrado_draft_' + S.me?.id;
function saveDraft() { try { localStorage.setItem(dkey(), JSON.stringify(S.draft)); } catch (e) {} }
function loadDraft() {
  try { const d = JSON.parse(localStorage.getItem(dkey()) || 'null'); if (d && d.items) S.draft = d; } catch (e) {}
}
function resetDraft() { S.draft = { orderId: null, items: {}, note: '' }; saveDraft(); }
const draftCount = () => Object.values(S.draft.items).filter((i) => num(i.qty) > 0).length;

/* ---------- sesión ---------- */
async function boot() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return showLogin();
  await afterLogin();
}
function showLogin() {
  S.me = null; K.view = null; K.drafts = {}; K.date = null; hideTabs(); setTitle('Portal'); $('#btnHome').classList.add('hidden');
  $('#nav').classList.add('hidden'); $('#bar').classList.add('hidden'); $('#btnOut').classList.add('hidden'); $('#who').textContent = '';
  $('#app').innerHTML = `
    <form class="login card" id="fLogin">
      <img src="logo.png" class="big" alt="Sagrado">
      <label class="field"><span>Usuario</span><input name="u" autocomplete="username" autocapitalize="none" required></label>
      <label class="field"><span>Contraseña</span><input name="p" type="password" autocomplete="current-password" required></label>
      <button class="btn full gold" type="submit">Ingresar</button>
    </form>`;
  $('#fLogin').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target; const btn = f.querySelector('button'); btn.disabled = true;
    const u = f.u.value.trim().toLowerCase();
    const { error } = await sb.auth.signInWithPassword({ email: `${u}@${window.USER_DOMAIN}`, password: f.p.value });
    btn.disabled = false;
    if (error) return toast(errMsg(error), true);
    await afterLogin();
  };
}
async function afterLogin() {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return showLogin();
  const { data: me } = await sb.from('profiles').select('*').eq('id', user.id).single();
  if (!me || !me.active) { await sb.auth.signOut(); toast('Tu usuario está bloqueado. Habla con el administrador.', true); return showLogin(); }
  S.me = me;
  $('#who').textContent = me.full_name + (isAdmin() ? ' · Administrador' : '');
  $('#btnOut').classList.remove('hidden');
  await loadCatalog();
  loadDraft();
  home();
}
$('#btnOut').onclick = async () => { await sb.auth.signOut(); showLogin(); };

async function loadCatalog() {
  const [c, p, u] = await Promise.all([
    sb.from('categories').select('*').order('sort'),
    sb.from('products').select('*').order('name'),
    sb.from('units').select('*').order('sort'),
  ]);
  S.cats = c.data || []; S.prods = (p.data || []).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  S.units = u.data || [];
}
const myCats = () => S.cats.filter((c) => c.active && (isAdmin() || S.me.allowed_categories.includes(c.id)));

/* ---------- navegación ---------- */
function setStick() { document.documentElement.style.setProperty('--stick', $('#stick').offsetHeight + 'px'); }
window.addEventListener('resize', setStick);
async function go(v) {
  S.view = v; K.view = null; hideTabs(); setTitle('Pedidos'); showHomeBtn();
  const tabs = isAdmin()
    ? [['pedidos', 'Pedidos'], ['nuevo', 'Hacer pedido'], ['productos', 'Productos'], ['pestanas', 'Pestañas'], ['usuarios', 'Usuarios']]
    : [['nuevo', 'Hacer pedido'], ['mis', 'Mis pedidos']];
  let pend = 0;
  if (isAdmin()) { const r = await sb.from('orders').select('id', { count: 'exact', head: true }).eq('status', 'pendiente'); pend = r.count || 0; }
  if (S.view !== v) return;
  $('#nav').innerHTML = tabs.map(([k, t]) => `<button data-v="${k}" class="${k === v ? 'on' : ''}">${t}${k === 'pedidos' && pend ? `<span class="badge">${pend}</span>` : ''}</button>`).join('');
  $('#nav').classList.remove('hidden');
  $$('#nav button').forEach((b) => (b.onclick = () => go(b.dataset.v)));
  $('#bar').classList.add('hidden');
  setStick();
  window.scrollTo(0, 0);
  ({ nuevo: viewNuevo, mis: viewMis, pedidos: viewPedidos, productos: viewProductos, pestanas: viewPestanas, usuarios: viewUsuarios })[v]();
}

/* ---------- hacer pedido ---------- */
function viewNuevo() {
  const cats = myCats();
  if (!cats.length) { $('#app').innerHTML = `<div class="empty">No tienes pestañas habilitadas.<br>Pide acceso al administrador.</div>`; return; }
  if (!S.cat || !cats.find((c) => c.id === S.cat)) S.cat = (cats.find(openToday) || cats[0]).id;
  const cat = catById(S.cat);
  const open = openToday(cat);
  const counts = {};
  Object.values(S.draft.items).forEach((i) => { if (num(i.qty) > 0) counts[i.category_id] = (counts[i.category_id] || 0) + 1; });
  const q = S.q.trim().toLowerCase();
  const prods = S.prods.filter((p) => p.category_id === cat.id && p.active && (!q || p.name.toLowerCase().includes(q)));
  const locked = !open && !isAdmin();

  $('#app').innerHTML = `
    ${S.draft.orderId ? `<div class="infobox">Estás editando el pedido <b>#${S.draft.orderId}</b>. <button class="btn sm sec" id="cancelEdit">Cancelar edición</button></div>` : ''}
    <div class="chips">${cats.map((c) => `<button class="chip ${c.id === cat.id ? 'on' : ''} ${openToday(c) ? '' : 'lock'}" data-c="${c.id}">${openToday(c) ? '' : '🔒 '}${esc(c.name)}${counts[c.id] ? `<span class="n">${counts[c.id]}</span>` : ''}</button>`).join('')}</div>
    ${!open ? `<div class="lockbox">🔒 Hoy (${DAYS_L[limaDow()]}) no se puede pedir <b>${esc(cat.name)}</b>. Se pide: ${daysTxt(cat)}.${isAdmin() ? '<br>Como administrador sí puedes registrarlo.' : ''}</div>` : `<p class="muted" style="margin:0 2px 8px">Se pide: ${daysTxt(cat)}</p>`}
    <input class="search" id="q" placeholder="Buscar en ${esc(cat.name)}…" value="${esc(S.q)}" inputmode="search">
    <div id="list">${prods.map((p) => itemHtml(p, locked)).join('') || '<div class="empty">Sin productos</div>'}</div>`;

  $$('.chip').forEach((b) => (b.onclick = () => { S.cat = +b.dataset.c; S.q = ''; viewNuevo(); window.scrollTo(0, 0); }));
  const qi = $('#q'); qi.oninput = () => { S.q = qi.value; const pos = qi.selectionStart; viewNuevo(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); };
  if ($('#cancelEdit')) $('#cancelEdit').onclick = () => { resetDraft(); viewNuevo(); };
  bindItems();
  renderBar();
}
function itemHtml(p, locked) {
  const d = S.draft.items[p.id] || {};
  const unit = d.unit || p.unit;
  const has = num(d.qty) > 0;
  return `<div class="item ${has ? 'has' : ''}" data-p="${p.id}">
    <div class="nm">${esc(p.name)}</div><div></div>
    <div class="row2">
      <div class="qty"><button type="button" data-a="-" ${locked ? 'disabled' : ''}>−</button><input inputmode="decimal" value="${has ? fq(d.qty) : ''}" placeholder="0" ${locked ? 'disabled' : ''}><button type="button" data-a="+" ${locked ? 'disabled' : ''}>+</button></div>
      <select class="unit" ${locked ? 'disabled' : ''}>${unitOpts(unit)}</select>
      <input class="obs" placeholder="Obs." value="${esc(d.obs || '')}" ${locked ? 'disabled' : ''}>
    </div></div>`;
}
function setItem(pid, patch) {
  const p = prodById(pid);
  const cur = S.draft.items[pid] || { product_id: pid, category_id: p.category_id, product_name: p.name, unit: p.unit, qty: 0, obs: '' };
  Object.assign(cur, patch);
  if (num(cur.qty) <= 0 && !cur.obs) delete S.draft.items[pid]; else S.draft.items[pid] = cur;
  saveDraft();
}
function bindItems() {
  $$('#list .item').forEach((el) => {
    const pid = +el.dataset.p; const inp = el.querySelector('.qty input'); const sel = el.querySelector('select'); const obs = el.querySelector('.obs');
    const refresh = () => { el.classList.toggle('has', num(inp.value) > 0); renderBar(); updateChipCount(); };
    el.querySelectorAll('.qty button').forEach((b) => (b.onclick = () => {
      const s = step(sel.value); let v = num(inp.value) + (b.dataset.a === '+' ? s : -s); if (v < 0) v = 0;
      inp.value = v ? fq(v) : ''; setItem(pid, { qty: v, unit: sel.value, obs: obs.value }); refresh();
    }));
    inp.oninput = () => { setItem(pid, { qty: num(inp.value), unit: sel.value, obs: obs.value }); refresh(); };
    sel.onchange = () => setItem(pid, { qty: num(inp.value), unit: sel.value, obs: obs.value });
    obs.oninput = () => setItem(pid, { qty: num(inp.value), unit: sel.value, obs: obs.value });
  });
}
function updateChipCount() {
  const counts = {};
  Object.values(S.draft.items).forEach((i) => { if (num(i.qty) > 0) counts[i.category_id] = (counts[i.category_id] || 0) + 1; });
  $$('.chip').forEach((b) => {
    const c = catById(+b.dataset.c); const n = counts[c.id];
    b.innerHTML = `${openToday(c) ? '' : '🔒 '}${esc(c.name)}${n ? `<span class="n">${n}</span>` : ''}`;
  });
}
function renderBar() {
  const n = draftCount();
  const bar = $('#bar');
  if (!n) { bar.classList.add('hidden'); return; }
  bar.innerHTML = `<button class="btn gold" id="goRev">Revisar y enviar · ${n} producto${n > 1 ? 's' : ''}</button>`;
  bar.classList.remove('hidden');
  $('#goRev').onclick = reviewDraft;
}
function groupByCat(items) {
  const g = {};
  items.forEach((i) => (g[i.category_id] = g[i.category_id] || []).push(i));
  return Object.entries(g).map(([cid, arr]) => [catById(+cid) || { id: +cid, name: '¿?', sort: 99 }, arr.sort((a, b) => a.product_name.localeCompare(b.product_name, 'es'))])
    .sort((a, b) => a[0].sort - b[0].sort);
}
function reviewDraft() {
  const items = Object.values(S.draft.items).filter((i) => num(i.qty) > 0);
  const groups = groupByCat(items);
  const blocked = groups.filter(([c]) => !openToday(c) && !isAdmin());
  openModal(`<div class="hd"><h2>${S.draft.orderId ? 'Actualizar pedido #' + S.draft.orderId : 'Tu pedido'}</h2><button class="x" id="mx">✕</button></div>
    ${groups.map(([c, arr]) => `<div class="card prov"><b>${esc(c.name)}</b>${!openToday(c) ? ' <span class="st rechazado">bloqueado hoy</span>' : ''}
      <ul>${arr.map((i) => `<li>${esc(i.product_name)}: <b>${fq(i.qty)} ${esc(i.unit)}</b>${i.obs ? ` <span class="muted">(${esc(i.obs)})</span>` : ''}</li>`).join('')}</ul></div>`).join('')}
    ${blocked.length ? `<div class="lockbox">Quita los productos de ${blocked.map(([c]) => esc(c.name)).join(', ')}: hoy no se pueden pedir.</div>` : ''}
    <label class="field"><span>Nota para el administrador (opcional)</span><textarea id="note" rows="2">${esc(S.draft.note || '')}</textarea></label>
    <button class="btn full gold" id="send" ${blocked.length ? 'disabled' : ''}>${S.draft.orderId ? 'Guardar cambios' : 'Enviar para aprobación'}</button>`);
  $('#mx').onclick = closeModal;
  $('#note').oninput = (e) => { S.draft.note = e.target.value; saveDraft(); };
  $('#send').onclick = async () => {
    $('#send').disabled = true;
    const { data, error } = await sb.rpc('save_order', { p_order_id: S.draft.orderId, p_items: items, p_note: S.draft.note || '', p_status: null });
    if (error) { $('#send').disabled = false; return toast(errMsg(error), true); }
    closeModal(); resetDraft();
    toast(`Pedido #${data} enviado ✓`);
    go(isAdmin() ? 'pedidos' : 'mis');
  };
}

/* ---------- mis pedidos (usuario) ---------- */
async function fetchOrders(filter) {
  let q = sb.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(100);
  if (!isAdmin() || S.view === 'mis') q = q.eq('user_id', S.me.id);
  if (filter && filter !== 'todos') q = q.eq('status', filter);
  const { data, error } = await q;
  if (error) toast(errMsg(error), true);
  return data || [];
}
function orderRow(o) {
  const n = o.order_items.length;
  const cats = [...new Set(o.order_items.map((i) => catById(i.category_id)?.name))].filter(Boolean);
  return `<div class="card o" data-o="${o.id}">
    <div><b>#${o.id}</b> ${isAdmin() ? '· ' + esc(o.user_name) : ''}<div class="muted">${fdate(o.created_at)} · ${n} producto${n !== 1 ? 's' : ''}</div><div class="muted">${esc(cats.join(', '))}</div></div>
    <span class="st ${o.status}">${o.status}</span></div>`;
}
async function viewMis() {
  $('#app').innerHTML = '<div class="empty">Cargando…</div>';
  const os = await fetchOrders();
  $('#app').innerHTML = `<h2>Mis pedidos</h2><div class="olist">${os.map(orderRow).join('') || '<div class="empty">Aún no tienes pedidos</div>'}</div>`;
  $$('.olist .o').forEach((el) => (el.onclick = () => userDetail(os.find((o) => o.id === +el.dataset.o))));
}
function userDetail(o) {
  const groups = groupByCat(o.order_items);
  openModal(`<div class="hd"><h2>Pedido #${o.id}</h2><button class="x" id="mx">✕</button></div>
    <p class="muted">${fdate(o.created_at)} · <span class="st ${o.status}">${o.status}</span></p>
    ${groups.map(([c, arr]) => `<div class="card prov"><b>${esc(c.name)}</b><ul>${arr.map((i) => `<li>${esc(i.product_name)}: <b>${fq(i.qty)} ${esc(i.unit)}</b>${i.obs ? ` <span class="muted">(${esc(i.obs)})</span>` : ''}</li>`).join('')}</ul></div>`).join('')}
    ${o.note ? `<p class="muted">Nota: ${esc(o.note)}</p>` : ''}
    ${o.status === 'pendiente' ? `<div class="btns"><button class="btn sec" id="ed" style="flex:1">Editar</button><button class="btn bad" id="del" style="flex:1">Eliminar</button></div>` : ''}`);
  $('#mx').onclick = closeModal;
  if (o.status !== 'pendiente') return;
  $('#ed').onclick = () => {
    S.draft = { orderId: o.id, note: o.note, items: {} };
    o.order_items.forEach((i) => { if (i.product_id) S.draft.items[i.product_id] = { product_id: i.product_id, category_id: i.category_id, product_name: i.product_name, unit: i.unit, qty: +i.qty, obs: i.obs }; });
    saveDraft(); closeModal(); go('nuevo');
  };
  $('#del').onclick = async () => {
    if (!(await ask(`¿Eliminar el pedido #${o.id}?`, 'Eliminar'))) return;
    const { error } = await sb.from('orders').delete().eq('id', o.id);
    if (error) return toast(errMsg(error), true);
    toast('Pedido eliminado'); go(S.view);
  };
}

/* ---------- pedidos (admin) ---------- */
async function viewPedidos() {
  const f = S.ofilter;
  $('#app').innerHTML = `<div class="chips">${[['pendiente', 'Pendientes'], ['aprobado', 'Aprobados'], ['rechazado', 'Rechazados'], ['todos', 'Todos']].map(([k, t]) => `<button class="chip ${k === f ? 'on' : ''}" data-f="${k}">${t}</button>`).join('')}</div><div class="olist" id="ol"><div class="empty">Cargando…</div></div>`;
  $$('.chip').forEach((b) => (b.onclick = () => { S.ofilter = b.dataset.f; viewPedidos(); }));
  const os = await fetchOrders(f);
  $('#ol').innerHTML = os.map(orderRow).join('') || '<div class="empty">No hay pedidos aquí</div>';
  $$('#ol .o').forEach((el) => (el.onclick = () => adminDetail(os.find((o) => o.id === +el.dataset.o))));
}
function adminDetail(o) {
  const E = { items: o.order_items.map((i) => ({ ...i, qty: +i.qty })), note: o.note };
  const draw = () => {
    const groups = groupByCat(E.items);
    openModal(`<div class="hd"><h2>Pedido #${o.id}</h2><button class="x" id="mx">✕</button></div>
      <p class="muted">${esc(o.user_name)} · ${fdate(o.created_at)} · <span class="st ${o.status}">${o.status}</span>${o.approved_at ? `<br>Revisado: ${fdate(o.approved_at)}` : ''}</p>
      ${o.status === 'aprobado' ? exportHtml(o, groups) : ''}
      <h3>${o.status === 'aprobado' ? 'Modificar pedido' : 'Revisar y modificar'}</h3>
      ${groups.map(([c, arr]) => `<div class="card prov"><b>${esc(c.name)}</b>
        ${arr.map((i) => { const k = E.items.indexOf(i); return `<div class="erow" data-k="${k}"><div>${esc(i.product_name)}</div><button class="x" data-rm>✕</button>
          <div class="row2"><div class="qty"><button type="button" data-a="-">−</button><input inputmode="decimal" value="${fq(i.qty)}"><button type="button" data-a="+">+</button></div>
          <select class="unit">${unitOpts(i.unit)}</select><input class="obs" placeholder="Obs." value="${esc(i.obs)}"></div></div>`; }).join('')}
      </div>`).join('') || '<div class="empty">Sin productos</div>'}
      <div class="card"><b>Agregar producto</b>
        <div class="btns" style="margin-top:8px"><select id="aC" class="unit" style="flex:1">${S.cats.filter((c) => c.active).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
        <div class="btns" style="margin-top:8px"><select id="aP" class="unit" style="flex:1"></select><button class="btn sm gold" id="aAdd">Agregar</button></div></div>
      <label class="field"><span>Nota</span><textarea id="note" rows="2">${esc(E.note)}</textarea></label>
      <div class="btns">
        ${o.status === 'aprobado'
          ? `<button class="btn" id="bSave" style="flex:1">Guardar cambios</button><button class="btn sec" id="bPend" style="flex:1">Volver a pendiente</button>`
          : `<button class="btn ok" id="bOk" style="flex:2">✓ Aprobar</button><button class="btn bad" id="bNo" style="flex:1">Rechazar</button><button class="btn sec full" id="bSave">Guardar sin aprobar</button>`}
      </div>
      <button class="btn sec full" id="bDel" style="margin-top:8px;color:var(--mal)">Eliminar pedido</button>`);
    $('#mx').onclick = closeModal;
    $$('.erow').forEach((el) => {
      const it = E.items[+el.dataset.k]; const inp = el.querySelector('.qty input');
      el.querySelector('[data-rm]').onclick = () => { E.items.splice(E.items.indexOf(it), 1); keep(draw); };
      el.querySelectorAll('.qty button').forEach((b) => (b.onclick = () => { const s = step(it.unit); it.qty = Math.max(0, num(inp.value) + (b.dataset.a === '+' ? s : -s)); inp.value = fq(it.qty); }));
      inp.oninput = () => (it.qty = num(inp.value));
      el.querySelector('select').onchange = (e) => (it.unit = e.target.value);
      el.querySelector('.obs').oninput = (e) => (it.obs = e.target.value);
    });
    const fillP = () => { const cid = +$('#aC').value; $('#aP').innerHTML = S.prods.filter((p) => p.category_id === cid && p.active).map((p) => `<option value="${p.id}">${esc(p.name)} (${esc(p.unit)})</option>`).join(''); };
    $('#aC').onchange = fillP; fillP();
    $('#aAdd').onclick = () => {
      const p = prodById(+$('#aP').value); if (!p) return;
      const ex = E.items.find((i) => i.product_id === p.id);
      if (ex) { ex.qty += step(ex.unit); } else E.items.push({ product_id: p.id, category_id: p.category_id, product_name: p.name, unit: p.unit, qty: step(p.unit), obs: '' });
      keep(draw); toast(p.name + ' agregado');
    };
    $('#note').oninput = (e) => (E.note = e.target.value);
    const save = async (status, msg) => {
      const items = E.items.filter((i) => num(i.qty) > 0).map((i) => ({ product_id: i.product_id, category_id: i.category_id, product_name: i.product_name, unit: i.unit, qty: num(i.qty), obs: i.obs || '' }));
      const { error } = await sb.rpc('save_order', { p_order_id: o.id, p_items: items, p_note: E.note || '', p_status: status });
      if (error) return toast(errMsg(error), true);
      toast(msg);
      const { data } = await sb.from('orders').select('*, order_items(*)').eq('id', o.id).single();
      if (status === 'aprobado' && data) { closeModal(); adminDetail(data); } else { closeModal(); }
      go('pedidos');
    };
    if ($('#bOk')) $('#bOk').onclick = () => save('aprobado', 'Pedido aprobado ✓');
    if ($('#bNo')) $('#bNo').onclick = async () => { if (await ask('¿Rechazar este pedido?', 'Rechazar')) save('rechazado', 'Pedido rechazado'); else draw(); };
    if ($('#bPend')) $('#bPend').onclick = () => save('pendiente', 'Pedido vuelto a pendiente');
    $('#bSave').onclick = () => save(o.status, 'Cambios guardados ✓');
    $('#bDel').onclick = async () => {
      if (!(await ask(`¿Eliminar el pedido #${o.id}? No se puede deshacer.`, 'Eliminar'))) return draw();
      const { error } = await sb.from('orders').delete().eq('id', o.id);
      if (error) return toast(errMsg(error), true);
      toast('Pedido eliminado'); go('pedidos');
    };
    if (o.status === 'aprobado') bindExport(o, groups);
  };
  draw();
}
function keep(fn) { const y = $('#sheet').scrollTop; fn(); $('#sheet').scrollTop = y; }

/* ---------- exportar a WhatsApp ---------- */
function waText(o, c, arr) {
  const L = [`*SAGRADO · Pedido ${c.name}*`, `Fecha: ${fdate(o.approved_at || o.created_at, false)}`, `Pedido N° ${o.id}`, ''];
  arr.forEach((i) => L.push(`• ${i.product_name}: *${fq(i.qty)} ${i.unit}*${i.obs ? ` (${i.obs})` : ''}`));
  L.push('', 'Entregar en: Sagrado – Plaza de Armas, Cusco', 'Gracias 🙏');
  return L.join('\n');
}
function exportHtml(o, groups) {
  return `<h3>Enviar a proveedores</h3>${groups.map(([c, arr], gi) => `<div class="card prov">
    <b>${esc(c.name)}</b> <span class="muted">${c.whatsapp ? '· ' + esc(c.whatsapp) : '· sin número (elegirás el chat)'}</span>
    <ul>${arr.map((i) => `<li>${esc(i.product_name)}: <b>${fq(i.qty)} ${esc(i.unit)}</b>${i.obs ? ` <span class="muted">(${esc(i.obs)})</span>` : ''}</li>`).join('')}</ul>
    <div class="btns"><button class="btn wa sm" data-wa="${gi}">WhatsApp</button><button class="btn sec sm" data-img="${gi}">Imagen</button><button class="btn sec sm" data-cp="${gi}">Copiar</button></div></div>`).join('')}`;
}
function bindExport(o, groups) {
  $$('[data-wa]').forEach((b) => (b.onclick = () => {
    const [c, arr] = groups[+b.dataset.wa]; const p = phone(c.whatsapp);
    window.open(`https://wa.me/${p}?text=${encodeURIComponent(waText(o, c, arr))}`, '_blank');
  }));
  $$('[data-cp]').forEach((b) => (b.onclick = async () => {
    const [c, arr] = groups[+b.dataset.cp];
    try { await navigator.clipboard.writeText(waText(o, c, arr)); toast('Copiado ✓'); } catch (e) { toast('No se pudo copiar', true); }
  }));
  $$('[data-img]').forEach((b) => (b.onclick = async () => {
    const [c, arr] = groups[+b.dataset.img];
    const blob = await orderImage(o, c, arr);
    const name = `Pedido_${o.id}_${c.name.replace(/[^\wÁÉÍÓÚáéíóúñÑ]+/g, '_')}.png`;
    const file = new File([blob], name, { type: 'image/png' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
    } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }));
}
const LOGO = new Image(); LOGO.src = 'logo.png';
async function orderImage(o, c, arr) {
  const W = 720, pad = 36, lh = 44;
  const h = 220 + arr.length * lh + 90;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = h;
  const x = cv.getContext('2d');
  x.fillStyle = '#F6EFE2'; x.fillRect(0, 0, W, h);
  x.fillStyle = '#3A1C14'; x.fillRect(0, 0, W, 150);
  if (LOGO.complete && LOGO.naturalWidth) x.drawImage(LOGO, pad, 22, 88, 106);
  x.fillStyle = '#F6EFE2'; x.font = 'bold 34px system-ui, sans-serif'; x.fillText('Pedido ' + c.name, 150, 70);
  x.font = '22px system-ui, sans-serif'; x.fillText(`N° ${o.id} · ${fdate(o.approved_at || o.created_at, false)}`, 150, 108);
  let y = 200;
  x.fillStyle = '#7A6A5C'; x.font = 'bold 18px system-ui, sans-serif';
  x.fillText('PRODUCTO', pad, y - 18); x.textAlign = 'right'; x.fillText('CANTIDAD', W - pad, y - 18); x.textAlign = 'left';
  arr.forEach((i, k) => {
    if (k % 2 === 0) { x.fillStyle = '#FFFDF8'; x.fillRect(pad - 12, y - 8, W - 2 * pad + 24, lh); }
    x.fillStyle = '#3A1C14'; x.font = '24px system-ui, sans-serif';
    let t = i.product_name + (i.obs ? ` (${i.obs})` : '');
    while (x.measureText(t).width > W - 2 * pad - 180 && t.length > 4) t = t.slice(0, -2);
    x.fillText(t, pad, y + 22);
    x.font = 'bold 24px system-ui, sans-serif'; x.textAlign = 'right'; x.fillText(`${fq(i.qty)} ${i.unit}`, W - pad, y + 22); x.textAlign = 'left';
    y += lh;
  });
  x.fillStyle = '#C68F33'; x.fillRect(0, h - 56, W, 56);
  x.fillStyle = '#3A1C14'; x.font = 'bold 20px system-ui, sans-serif'; x.fillText('Sagrado · Plaza de Armas, Cusco', pad, h - 21);
  return new Promise((r) => cv.toBlob(r, 'image/png'));
}

/* ---------- productos (admin) ---------- */
function viewProductos() {
  if (!S.pcat || !catById(S.pcat)) S.pcat = S.cats[0]?.id;
  const cat = catById(S.pcat);
  const prods = S.prods.filter((p) => p.category_id === S.pcat);
  $('#app').innerHTML = `
    <div class="chips">${S.cats.map((c) => `<button class="chip ${c.id === S.pcat ? 'on' : ''}" data-c="${c.id}">${esc(c.name)} <span class="n">${S.prods.filter((p) => p.category_id === c.id).length}</span></button>`).join('')}</div>
    <form class="card" id="fNew"><b>Nuevo producto en ${esc(cat?.name || '')}</b>
      <div class="btns" style="margin-top:8px"><input name="n" class="obs" placeholder="Nombre del producto" required style="flex:1 1 180px"><select name="u" class="unit">${unitOpts('kg')}</select><button class="btn sm gold">Agregar</button></div></form>
    <div class="card">${prods.map((p) => `<div class="prow ${p.active ? '' : 'off'}" data-p="${p.id}">
      <span class="nm">${esc(p.name)}</span><select class="unit">${unitOpts(p.unit)}</select>
      <button class="btn sm sec" data-e>✎</button></div>`).join('') || '<div class="empty">Sin productos</div>'}</div>
    <div class="card"><b>Unidades de medida</b><div class="btns" style="margin:8px 0">${S.units.map((u) => `<span class="chip">${esc(u.name)} <button class="x" style="width:22px;height:22px;font-size:14px" data-du="${esc(u.name)}">✕</button></span>`).join('')}</div>
      <form id="fU" class="btns"><input name="u" class="obs" placeholder="Nueva unidad (ej. bidón)" required><button class="btn sm gold">Agregar</button></form></div>`;
  $$('.chip[data-c]').forEach((b) => (b.onclick = () => { S.pcat = +b.dataset.c; viewProductos(); }));
  $('#fNew').onsubmit = async (e) => {
    e.preventDefault(); const f = e.target; const name = f.n.value.trim(); if (!name) return;
    if (S.prods.some((p) => p.category_id === S.pcat && p.name.toLowerCase() === name.toLowerCase())) return toast('Ese producto ya existe', true);
    const { error } = await sb.from('products').insert({ category_id: S.pcat, name: name[0].toUpperCase() + name.slice(1), unit: f.u.value });
    if (error) return toast(errMsg(error), true);
    toast('Producto agregado ✓'); await loadCatalog(); viewProductos();
  };
  $$('.prow').forEach((el) => {
    const p = prodById(+el.dataset.p);
    el.querySelector('select').onchange = async (e) => {
      const { error } = await sb.from('products').update({ unit: e.target.value }).eq('id', p.id);
      if (error) return toast(errMsg(error), true); p.unit = e.target.value; toast('Unidad actualizada ✓');
    };
    el.querySelector('[data-e]').onclick = () => editProduct(p);
  });
  $$('[data-du]').forEach((b) => (b.onclick = async () => {
    if (!(await ask(`¿Quitar la unidad "${b.dataset.du}" de la lista?`, 'Quitar'))) return viewProductos();
    const { error } = await sb.from('units').delete().eq('name', b.dataset.du);
    if (error) return toast(errMsg(error), true); await loadCatalog(); viewProductos();
  }));
  $('#fU').onsubmit = async (e) => {
    e.preventDefault(); const u = e.target.u.value.trim().toLowerCase(); if (!u) return;
    const { error } = await sb.from('units').insert({ name: u, sort: S.units.length + 1 });
    if (error) return toast(errMsg(error), true); await loadCatalog(); viewProductos();
  };
}
function editProduct(p) {
  openModal(`<div class="hd"><h2>Editar producto</h2><button class="x" id="mx">✕</button></div>
    <label class="field"><span>Nombre</span><input id="eN" value="${esc(p.name)}"></label>
    <label class="field"><span>Unidad</span><select id="eU">${unitOpts(p.unit)}</select></label>
    <label class="field"><span>Pestaña</span><select id="eC">${S.cats.map((c) => `<option value="${c.id}" ${c.id === p.category_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <label class="switch field"><input type="checkbox" id="eA" ${p.active ? 'checked' : ''}> Activo (visible para pedir)</label>
    <button class="btn full" id="eS">Guardar</button>
    <button class="btn sec full" id="eD" style="margin-top:8px;color:var(--mal)">Eliminar producto</button>`);
  $('#mx').onclick = closeModal;
  $('#eS').onclick = async () => {
    const { error } = await sb.from('products').update({ name: $('#eN').value.trim(), unit: $('#eU').value, category_id: +$('#eC').value, active: $('#eA').checked }).eq('id', p.id);
    if (error) return toast(errMsg(error), true);
    closeModal(); toast('Guardado ✓'); await loadCatalog(); viewProductos();
  };
  $('#eD').onclick = async () => {
    if (!(await ask(`¿Eliminar "${p.name}"? Los pedidos antiguos lo conservan.`, 'Eliminar'))) return;
    const { error } = await sb.from('products').delete().eq('id', p.id);
    if (error) return toast(errMsg(error), true);
    toast('Producto eliminado'); await loadCatalog(); viewProductos();
  };
}

/* ---------- pestañas (admin) ---------- */
function viewPestanas() {
  $('#app').innerHTML = `<h2>Pestañas y días de pedido</h2>
    <p class="muted" style="margin:-4px 2px 10px">Hoy es ${DAYS_L[limaDow()]} (hora de Lima).</p>
    ${S.cats.map((c, k) => `<div class="card" data-c="${c.id}">
      <label class="field"><span>Nombre</span><input data-f="name" value="${esc(c.name)}"></label>
      <div class="field"><span>Días en que se puede pedir</span><div class="days">${DAYS.map((d, i) => `<label><input type="checkbox" data-d="${i}" ${c.allowed_days.includes(i) ? 'checked' : ''}>${d}</label>`).join('')}</div></div>
      <label class="field"><span>WhatsApp del proveedor</span><input data-f="whatsapp" inputmode="tel" placeholder="Ej. 987654321" value="${esc(c.whatsapp)}"></label>
      <div class="btns" style="align-items:center"><label class="switch" style="flex:1"><input type="checkbox" data-f="active" ${c.active ? 'checked' : ''}> Activa</label>
        <button class="btn sm sec" data-up ${k === 0 ? 'disabled' : ''}>↑</button><button class="btn sm sec" data-dn ${k === S.cats.length - 1 ? 'disabled' : ''}>↓</button>
        <button class="btn sm" data-s>Guardar</button><button class="btn sm sec" data-x style="color:var(--mal)">Eliminar</button></div></div>`).join('')}
    <form class="card" id="fC"><b>Nueva pestaña</b><div class="btns" style="margin-top:8px"><input name="n" class="obs" placeholder="Nombre (ej. Panadería)" required><button class="btn sm gold">Crear</button></div></form>`;
  $$('.card[data-c]').forEach((el) => {
    const c = catById(+el.dataset.c);
    el.querySelector('[data-s]').onclick = async () => {
      const days = $$('[data-d]', el).filter((i) => i.checked).map((i) => +i.dataset.d);
      const { error } = await sb.from('categories').update({ name: el.querySelector('[data-f=name]').value.trim(), whatsapp: el.querySelector('[data-f=whatsapp]').value.trim(), active: el.querySelector('[data-f=active]').checked, allowed_days: days }).eq('id', c.id);
      if (error) return toast(errMsg(error), true); toast('Guardado ✓'); await loadCatalog(); viewPestanas();
    };
    const swap = async (d) => {
      const k = S.cats.indexOf(c); const o = S.cats[k + d]; if (!o) return;
      await Promise.all([sb.from('categories').update({ sort: o.sort }).eq('id', c.id), sb.from('categories').update({ sort: c.sort }).eq('id', o.id)]);
      await loadCatalog(); viewPestanas();
    };
    el.querySelector('[data-up]').onclick = () => swap(-1);
    el.querySelector('[data-dn]').onclick = () => swap(1);
    el.querySelector('[data-x]').onclick = async () => {
      if (!(await ask(`¿Eliminar la pestaña "${c.name}" y todos sus productos?`, 'Eliminar'))) return viewPestanas();
      const { error } = await sb.from('categories').delete().eq('id', c.id);
      if (error) return toast(errMsg(error), true); toast('Pestaña eliminada'); await loadCatalog(); viewPestanas();
    };
  });
  $('#fC').onsubmit = async (e) => {
    e.preventDefault(); const n = e.target.n.value.trim(); if (!n) return;
    const { error } = await sb.from('categories').insert({ name: n, sort: Math.max(0, ...S.cats.map((c) => c.sort)) + 1 });
    if (error) return toast(errMsg(error), true); toast('Pestaña creada ✓'); await loadCatalog(); viewPestanas();
  };
}

/* ---------- usuarios (admin) ---------- */
async function callAdmin(body) {
  const { data, error } = await sb.functions.invoke('admin-users', { body });
  if (error) { let m = error.message; try { m = (await error.context.json()).error || m; } catch (e) {} throw new Error(m); }
  if (data?.error) throw new Error(data.error);
  return data;
}
async function viewUsuarios() {
  const { data: us } = await sb.from('profiles').select('*').order('full_name');
  $('#app').innerHTML = `<button class="btn gold full" id="nu" style="margin-bottom:12px">+ Crear usuario</button>
    ${(us || []).map((u) => `<div class="card o" data-u="${u.id}" style="display:flex;justify-content:space-between;align-items:center;gap:10px">
      <div><b>${esc(u.full_name)}</b> <span class="muted">@${esc(u.username)}</span><div class="muted">${u.role === 'admin' ? 'Administrador · acceso a todo' : esc([u.modules.includes('tareas') ? 'Tareas de cocina' : '', u.modules.includes('pedidos') ? 'Pedidos (' + (u.allowed_categories.map((id) => catById(id)?.name).filter(Boolean).join(', ') || 'sin pestañas') + ')' : ''].filter(Boolean).join(' · ') || 'Sin secciones')}</div></div>
      <span class="st ${u.active ? 'aprobado' : 'rechazado'}">${u.active ? 'activo' : 'bloqueado'}</span></div>`).join('')}`;
  $('#nu').onclick = () => userForm(null);
  $$('[data-u]').forEach((el) => (el.onclick = () => userForm(us.find((u) => u.id === el.dataset.u))));
}
function userForm(u) {
  const isNew = !u; const sel = new Set(u?.allowed_categories || []); const mods = u?.modules || [];
  openModal(`<div class="hd"><h2>${isNew ? 'Nuevo usuario' : 'Editar usuario'}</h2><button class="x" id="mx">✕</button></div>
    <label class="field"><span>Nombre completo</span><input id="uN" value="${esc(u?.full_name || '')}" placeholder="Ej. Juan Pérez"></label>
    <label class="field"><span>Usuario (para ingresar)</span><input id="uU" value="${esc(u?.username || '')}" ${isNew ? '' : 'disabled'} autocapitalize="none" placeholder="ej. juan.cocina"></label>
    <label class="field"><span>${isNew ? 'Contraseña' : 'Nueva contraseña (déjala vacía para no cambiarla)'}</span><input id="uP" type="text" autocomplete="off" placeholder="mínimo 6 caracteres"></label>
    <label class="field"><span>Rol</span><select id="uR"><option value="user">Usuario</option><option value="admin" ${u?.role === 'admin' ? 'selected' : ''}>Administrador</option></select></label>
    <div class="field"><span>¿A qué secciones entra?</span><div class="checks" id="mods"><label><input type="checkbox" value="tareas" ${mods.includes('tareas') ? 'checked' : ''}>Tareas de cocina</label><label><input type="checkbox" value="pedidos" ${mods.includes('pedidos') ? 'checked' : ''}>Pedidos</label></div></div>
    <div class="field" id="catBox"><span>Pestañas que puede pedir</span>
      <div class="btns" style="margin-bottom:8px"><button class="btn sm sec" id="all" type="button">Todas</button><button class="btn sm sec" id="none" type="button">Ninguna</button></div>
      <div class="checks" id="cats">${S.cats.map((c) => `<label><input type="checkbox" value="${c.id}" ${sel.has(c.id) ? 'checked' : ''}>${esc(c.name)}</label>`).join('')}</div></div>
    ${isNew ? '' : `<label class="switch field"><input type="checkbox" id="uA" ${u.active ? 'checked' : ''}> Activo (desmarca para bloquear el acceso)</label>`}
    <button class="btn full" id="uS">${isNew ? 'Crear usuario' : 'Guardar'}</button>
    ${isNew || u.id === S.me.id ? '' : '<button class="btn sec full" id="uD" style="margin-top:8px;color:var(--mal)">Eliminar usuario</button>'}`);
  $('#mx').onclick = closeModal;
  $('#all').onclick = () => $$('#cats input').forEach((i) => (i.checked = true));
  $('#none').onclick = () => $$('#cats input').forEach((i) => (i.checked = false));
  const showCats = () => { const a = $('#uR').value === 'admin'; $('#mods').parentElement.classList.toggle('hidden', a); $('#catBox').classList.toggle('hidden', a || !$('#mods [value=pedidos]').checked); };
  $('#uR').onchange = showCats; $$('#mods input').forEach((i) => (i.onchange = showCats)); showCats();
  $('#uS').onclick = async () => {
    const b = $('#uS'); b.disabled = true;
    const cats = $$('#cats input').filter((i) => i.checked).map((i) => +i.value);
    const modules = $$('#mods input').filter((i) => i.checked).map((i) => i.value);
    if ($('#uR').value !== 'admin' && !modules.length) { b.disabled = false; return toast('Marca al menos una sección', true); }
    const full_name = $('#uN').value.trim(); const pw = $('#uP').value; const role = $('#uR').value;
    try {
      if (isNew) {
        const made = await callAdmin({ action: 'create', username: $('#uU').value.trim(), password: pw, full_name, role, allowed_categories: cats });
        const { error } = await sb.from('profiles').update({ modules }).eq('id', made.id);
        if (error) { closeModal(); viewUsuarios(); throw new Error('El usuario se creó, pero faltó guardar sus secciones. Ábrelo y guárdalo otra vez.'); }
        toast('Usuario creado ✓');
      } else {
        if (u.id === S.me.id && (role !== 'admin' || !$('#uA').checked)) throw new Error('No puedes quitarte el rol de administrador ni bloquearte');
        const { error } = await sb.from('profiles').update({ full_name, role, modules, allowed_categories: cats, active: $('#uA').checked }).eq('id', u.id);
        if (error) throw error;
        if (pw) await callAdmin({ action: 'password', id: u.id, password: pw });
        if (u.id === S.me.id) { S.me.full_name = full_name; S.me.allowed_categories = cats; }
        toast('Guardado ✓');
      }
      closeModal(); viewUsuarios();
    } catch (e) { b.disabled = false; toast(errMsg(e), true); }
  };
  if ($('#uD')) $('#uD').onclick = async () => {
    if (!(await ask(`¿Eliminar a ${u.full_name}? Sus pedidos quedan en el historial.`, 'Eliminar'))) return userForm(u);
    try { await callAdmin({ action: 'delete', id: u.id }); toast('Usuario eliminado'); viewUsuarios(); } catch (e) { toast(errMsg(e), true); }
  };
}

$('#btnHome').onclick = home;
boot();
