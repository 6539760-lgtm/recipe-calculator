// Recipe Calculator — recipes = built-in (recipes.json) + your own (saved in this browser).
const LS_KEY = 'recipeCalc.recipes.v1';
const LS_LAST = 'recipeCalc.last.v1';
let recipes = [];
let editingId = null;

const $ = (id) => document.getElementById(id);

async function load() {
  const saved = localStorage.getItem(LS_KEY);
  if (saved) {
    recipes = JSON.parse(saved);
  } else {
    try { recipes = await (await fetch('recipes.json', { cache: 'no-store' })).json(); }
    catch { recipes = []; }
    persist();
  }
  // Add any new built-in recipes published later (never overwrites your edits).
  try {
    const builtIn = await (await fetch('recipes.json', { cache: 'no-store' })).json();
    const known = new Set(JSON.parse(localStorage.getItem(LS_KEY + '.seen') || '[]'));
    recipes.forEach(r => known.add(r.id));
    let added = false;
    for (const r of builtIn) if (!known.has(r.id)) { recipes.push(r); known.add(r.id); added = true; }
    localStorage.setItem(LS_KEY + '.seen', JSON.stringify([...known]));
    if (added) persist();
  } catch {}
  renderAll();
}

function persist() { localStorage.setItem(LS_KEY, JSON.stringify(recipes)); }
function byName(a, b) { return a.name.localeCompare(b.name); }

// ---------- formatting ----------
function round(n, d) { const f = 10 ** d; return Math.round(n * f) / f; }
function fmtNum(n) {
  if (n >= 100) return String(Math.round(n));
  if (n >= 10) return String(round(n, 1));
  return String(round(n, 2));
}
const COUNT_UNITS = ['pcs', 'pc', 'piece', 'pieces', 'шт', 'egg', 'eggs'];
function fmtNeed(qty, unit) {
  const u = (unit || '').trim();
  if (u === 'g' && qty >= 1000) return fmtNum(qty / 1000) + ' kg';
  if (u === 'ml' && qty >= 1000) return fmtNum(qty / 1000) + ' l';
  return fmtNum(qty) + (u ? ' ' + u : '');
}
function fmtBuy(qty, unit) {
  const u = (unit || '').trim().toLowerCase();
  if (COUNT_UNITS.includes(u)) return Math.ceil(qty - 1e-9) + ' ' + unit;
  if (u === 'g' || u === 'ml') {
    // round up to nearest 10 g/ml (nearest 50 above 1 kg/l)
    const step = qty >= 1000 ? 50 : qty >= 50 ? 10 : 1;
    return fmtNeed(Math.ceil(qty / step - 1e-9) * step, unit);
  }
  return fmtNeed(qty, unit);
}

// ---------- calculator ----------
function renderCalc() {
  const sel = $('calc-recipe');
  const last = JSON.parse(localStorage.getItem(LS_LAST) || '{}');
  const current = sel.value || last.id;
  sel.innerHTML = recipes.slice().sort(byName).map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('');
  if (recipes.some(r => r.id === current)) sel.value = current;
  const r = recipes.find(x => x.id === sel.value);
  if (!r) { $('calc-title').textContent = 'No recipes yet — add one in "Recipes".'; $('calc-body').innerHTML = ''; $('calc-base').textContent=''; $('calc-notes').textContent=''; return; }
  if ($('calc-qty').value === '') $('calc-qty').value = (last.id === r.id && last.qty) ? last.qty : r.baseYield;
  const want = parseFloat($('calc-qty').value) || 0;
  const factor = r.baseYield ? want / r.baseYield : 0;
  localStorage.setItem(LS_LAST, JSON.stringify({ id: r.id, qty: want }));
  $('calc-base').textContent = `Recipe is set for ${fmtNum(r.baseYield)} ${r.yieldUnit}. Multiplier: ×${round(factor, 3)}`;
  $('calc-title').textContent = `${r.name} — ${fmtNum(want)} ${r.yieldUnit}`;
  $('calc-body').innerHTML = r.ingredients.map(i => {
    const q = i.qty * factor;
    return `<tr><td>${esc(i.name)}</td><td class="num">${fmtNeed(q, i.unit)}</td><td class="num">${fmtBuy(q, i.unit)}</td></tr>`;
  }).join('');
  $('calc-notes').textContent = r.notes || '';
}

function shoppingText() {
  const r = recipes.find(x => x.id === $('calc-recipe').value);
  if (!r) return '';
  const want = parseFloat($('calc-qty').value) || 0;
  const f = want / r.baseYield;
  return `${r.name} — ${fmtNum(want)} ${r.yieldUnit}\n` + r.ingredients.map(i => `• ${i.name}: ${fmtBuy(i.qty * f, i.unit)}`).join('\n');
}

// ---------- recipes list ----------
function renderList() {
  $('recipe-list').innerHTML = recipes.length ? recipes.slice().sort(byName).map(r => `
    <div class="list-item">
      <div><strong>${esc(r.name)}</strong><br><span class="muted">${fmtNum(r.baseYield)} ${esc(r.yieldUnit)} · ${r.ingredients.length} ingredients</span></div>
      <div style="display:flex;gap:6px">
        <button class="btn secondary small" data-calc="${r.id}">Calculate</button>
        <button class="btn small" data-edit="${r.id}">Edit</button>
      </div>
    </div>`).join('') : '<p class="muted">No recipes yet.</p>';
}

// ---------- editor ----------
function ingRow(i = { name: '', qty: '', unit: 'g' }) {
  const d = document.createElement('div');
  d.className = 'ing-row';
  d.innerHTML = `<input class="i-name" placeholder="Ingredient" value="${esc(i.name)}">
    <input class="i-qty" type="number" min="0" step="any" inputmode="decimal" value="${i.qty}">
    <input class="i-unit" list="units" value="${esc(i.unit)}">
    <button title="Remove">×</button>`;
  d.querySelector('button').onclick = () => d.remove();
  return d;
}
function openEditor(id) {
  editingId = id;
  const r = recipes.find(x => x.id === id) || { name: '', baseYield: 4, yieldUnit: 'pieces', notes: '', ingredients: [{ name: '', qty: '', unit: 'g' }] };
  $('edit-heading').textContent = id ? 'Edit recipe' : 'New recipe';
  $('ed-name').value = r.name; $('ed-yield').value = r.baseYield; $('ed-unit').value = r.yieldUnit; $('ed-notes').value = r.notes || '';
  $('ed-ings').innerHTML = '';
  r.ingredients.forEach(i => $('ed-ings').appendChild(ingRow(i)));
  $('btn-delete').classList.toggle('hidden', !id);
  show('edit');
}
function saveEditor() {
  const name = $('ed-name').value.trim();
  const baseYield = parseFloat($('ed-yield').value);
  const ingredients = [...$('ed-ings').children].map(row => ({
    name: row.querySelector('.i-name').value.trim(),
    qty: parseFloat(row.querySelector('.i-qty').value),
    unit: row.querySelector('.i-unit').value.trim(),
  })).filter(i => i.name && !isNaN(i.qty));
  if (!name) return alert('Please enter the dish name.');
  if (!(baseYield > 0)) return alert('Please enter how many the recipe makes (more than 0).');
  if (!ingredients.length) return alert('Please add at least one ingredient with a quantity.');
  const rec = { id: editingId || slug(name), name, baseYield, yieldUnit: $('ed-unit').value.trim() || 'pieces', notes: $('ed-notes').value.trim(), ingredients };
  const idx = recipes.findIndex(r => r.id === rec.id);
  if (idx >= 0) recipes[idx] = rec; else recipes.push(rec);
  persist();
  $('calc-recipe').value = rec.id;
  renderAll(); show('recipes');
}
function slug(name) {
  let base = name.toLowerCase().replace(/[^a-z0-9Ѐ-ӿႠ-ჿ]+/g, '-').replace(/^-|-$/g, '') || 'recipe';
  let s = base, n = 2;
  while (recipes.some(r => r.id === s)) s = `${base}-${n++}`;
  return s;
}

// ---------- misc ----------
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function show(view) {
  ['calc', 'recipes', 'edit'].forEach(v => $('view-' + v).classList.toggle('hidden', v !== view));
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  window.scrollTo(0, 0);
}
function renderAll() { renderCalc(); renderList(); }

document.querySelectorAll('nav button').forEach(b => b.onclick = () => show(b.dataset.view));
$('calc-recipe').onchange = () => { const r = recipes.find(x => x.id === $('calc-recipe').value); $('calc-qty').value = r ? r.baseYield : ''; renderCalc(); };
$('calc-qty').oninput = renderCalc;
$('btn-copy').onclick = async () => { try { await navigator.clipboard.writeText(shoppingText()); $('btn-copy').textContent = 'Copied ✓'; setTimeout(() => $('btn-copy').textContent = 'Copy shopping list', 1500); } catch { prompt('Copy:', shoppingText()); } };
$('btn-new').onclick = () => openEditor(null);
$('recipe-list').onclick = (e) => {
  const t = e.target;
  if (t.dataset.edit) openEditor(t.dataset.edit);
  if (t.dataset.calc) { $('calc-recipe').value = t.dataset.calc; $('calc-qty').value = ''; renderCalc(); show('calc'); }
};
$('btn-add-ing').onclick = () => $('ed-ings').appendChild(ingRow());
$('btn-save').onclick = saveEditor;
$('btn-cancel').onclick = () => show('recipes');
$('btn-delete').onclick = () => {
  if (!confirm('Delete this recipe?')) return;
  recipes = recipes.filter(r => r.id !== editingId); persist(); renderAll(); show('recipes');
};
$('btn-export').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(recipes, null, 2)], { type: 'application/json' }));
  a.download = 'recipes.json'; a.click();
};
$('file-import').onchange = async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!Array.isArray(data)) throw 0;
    for (const r of data) { const i = recipes.findIndex(x => x.id === r.id); if (i >= 0) recipes[i] = r; else recipes.push(r); }
    persist(); renderAll(); alert(`Imported ${data.length} recipe(s).`);
  } catch { alert('That file is not a valid recipes export.'); }
  e.target.value = '';
};

const dl = document.createElement('datalist'); dl.id = 'units';
dl.innerHTML = ['g', 'kg', 'ml', 'l', 'pcs', 'tbsp', 'tsp', 'cup', 'pinch'].map(u => `<option value="${u}">`).join('');
document.body.appendChild(dl);

load();
