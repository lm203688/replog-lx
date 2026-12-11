/* RepLog business module: local-first strength training log with a BYOK AI weekly plan.
   Flow: log a set (exercise, sets, reps, weight, RPE) -> training history + per-exercise
   trend curve -> AI weekly plan from recent history (Gemini) -> recovery hint.
   CSV import/export and the custom exercise library are Pro. Soft limits: 25 sets/week
   (Free) + 3 AI weekly plans/month (Free). Pro removes both.
   v1 does not include social/leaderboards, Apple Health/Google Fit sync, diet/calories/
   heart rate, medical advice (non-medical, training reference only), paid cloud AI resale,
   or a mobile native app.
   Factory module contract: MODULE = { id, title, order, init(ctx), render(el) }. */
import { makeLimit } from './limit.js';

export const MODULE = {
  id: 'replog',
  title: 'Log',
  order: 70,
  async init(ctx) {
    const api = makeReplog(ctx.config, ctx);
    ctx.replog = api;
    return api;
  },
  render(el) { el.__api.render(el); }
};

/* Soft weekly counter (ISO week key, Monday start), localStorage only. */
function makeWeekLimit(prefix, max) {
  function weekKey() {
    const d = new Date();
    const start = new Date(d);
    start.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    start.setHours(0, 0, 0, 0);
    return start.toISOString().slice(0, 10);
  }
  function getUsage() {
    try { return parseInt(window.localStorage.getItem(prefix + weekKey()) || '0', 10) || 0; }
    catch (e) { return 0; }
  }
  function remaining() { return Math.max(0, max - getUsage()); }
  function recordUsage(n) { try { window.localStorage.setItem(prefix + weekKey(), String(getUsage() + (n || 1))); } catch (e) {} }
  return { max, weekKey, getUsage, remaining, recordUsage };
}

export function makeReplog(config, ctx) {
  const cfg = config || {};
  const week = makeWeekLimit(cfg.weekLimitPrefix || 'replog_sets_', cfg.weeklySets || 25);
  const aiLimit = (ctx && ctx.limit) || makeLimit({ prefix: 'replog_ai_', max: 3 });
  const isPro = () => Boolean(ctx && ctx.pro && ctx.pro.isPro && ctx.pro.isPro());

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function nowIso() { return new Date().toISOString(); }
  function ts(v) { const n = Number(v); return isFinite(n) ? n : (Date.parse(String(v || '')) || 0); }
  function isoDay(d) {
    const x = d ? new Date(d) : new Date();
    return x.toISOString().slice(0, 10);
  }
  function round1(n) { return Math.round(Number(n) * 10) / 10; }

  /* ---------- sets ---------- */

  async function listSets() {
    const rows = await ctx.db.getAll('workouts');
    return rows.sort((a, b) => ts(b.date) - ts(a.date) || ts(b.updatedAt) - ts(a.updatedAt));
  }

  async function addSet(rec) {
    const exercise = String(rec.exercise || '').trim();
    const sets = Number(rec.sets);
    const reps = Number(rec.reps);
    if (!exercise) return { ok: false, error: 'Enter an exercise.' };
    if (!isFinite(sets) || sets <= 0) return { ok: false, error: 'Enter a positive set count.' };
    if (!isFinite(reps) || reps <= 0) return { ok: false, error: 'Enter a positive rep count.' };
    if (!isPro() && week.remaining() <= 0) {
      return { ok: false, error: 'Weekly set limit reached (up to ' + week.max + ' per week). Pro removes the limit \u2014 coming soon.' };
    }
    const row = {
      date: String(rec.date || isoDay()),
      exercise,
      sets,
      reps,
      weight: round1(Number(rec.weight) || 0),
      rpe: round1(Number(rec.rpe) || 0),
      createdAt: nowIso(),
      updatedAt: nowIso()
    };
    const id = await ctx.db.add('workouts', row);
    if (!isPro()) week.recordUsage(sets);
    return { ok: true, id, remaining: isPro() ? -1 : week.remaining() };
  }

  async function removeSet(id) { await ctx.db.remove('workouts', id); }

  /* Group by date for the history view. */
  async function history() {
    const rows = await listSets();
    const byDay = {};
    for (const r of rows) {
      const k = r.date || isoDay(r.createdAt);
      (byDay[k] = byDay[k] || []).push(r);
    }
    return Object.keys(byDay).sort((a, b) => ts(b) - ts(a)).map((date) => ({ date, sets: byDay[date] }));
  }

  /* Per-exercise trend: last N sessions of top weight / set count. */
  async function trend(exercise, n) {
    const rows = (await listSets()).filter((r) => r.exercise === String(exercise).trim());
    const byDate = {};
    for (const r of rows) {
      const k = r.date;
      const cur = byDate[k] || { weight: 0, sets: 0 };
      cur.weight = Math.max(cur.weight, Number(r.weight) || 0);
      cur.sets += Number(r.sets) || 0;
      byDate[k] = cur;
    }
    return Object.keys(byDate).sort((a, b) => ts(b) - ts(a)).slice(0, n || 12)
      .reverse()
      .map((d) => ({ date: d, weight: byDate[d].weight, sets: byDate[d].sets }));
  }

  /* ---------- AI weekly plan (BYOK) ---------- */

  async function recentText(days) {
    const since = new Date(Date.now() - (days || 28) * 864e5).toISOString().slice(0, 10);
    const rows = (await listSets()).filter((r) => ts(r.date) >= ts(since));
    if (!rows.length) return 'No recent training history.';
    const lines = rows.map((r) => r.date + ' ' + r.exercise + ' ' + r.sets + 'x' + r.reps + ' @' + (Number(r.weight) || 0) + 'kg RPE' + (Number(r.rpe) || 0));
    return lines.join('\n');
  }

  async function generatePlan(opts) {
    if (!isPro() && aiLimit.remaining() <= 0) {
      return { ok: false, error: 'AI weekly plan limit reached for this month (up to ' + aiLimit.max + '). Pro removes the limit \u2014 coming soon.' };
    }
    const history = await recentText(28);
    const apiKey = (ctx && ctx.settings && ctx.settings.getKey && ctx.settings.getKey()) || '';
    const r = await ctx.gemini.extract(history, { mock: !!(opts && opts.mock), apiKey, provider: 'gemini' });
    if (!r.ok) return r;
    if (!isPro()) aiLimit.recordUsage();
    return { ok: true, data: r.data };
  }

  /* ---------- recovery hint (non-medical) ---------- */

  async function recoveryHint() {
    const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    const rows = (await listSets()).filter((r) => ts(r.date) >= ts(since));
    const sets = rows.reduce((a, r) => a + (Number(r.sets) || 0), 0);
    const days = new Set(rows.map((r) => r.date)).size;
    if (sets >= (week.max || 25) * 2 || days >= 5) {
      return { level: 'high', text: 'High training volume this week (' + sets + ' sets across ' + days + ' days). Consider a lighter or rest day before the next heavy session.' };
    }
    if (days >= 3) {
      return { level: 'medium', text: 'Moderate training volume this week (' + sets + ' sets across ' + days + ' days). Listen to your body and take a rest day when needed.' };
    }
    return { level: 'ok', text: 'Recovery looks fine. This is a training reference only \u2014 not medical advice.' };
  }

  /* ---------- CSV (Pro) ---------- */

  function parseCsv(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
    const out = [];
    for (const line of lines) {
      const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      if (cols.length >= 5) out.push({ date: cols[0], exercise: cols[1], sets: cols[2], reps: cols[3], weight: cols[4], rpe: cols[5] || '' });
    }
    return out;
  }

  async function csvImport(text) {
    if (!isPro()) return { ok: false, error: 'CSV import is a Pro feature \u2014 coming soon.' };
    const rows = parseCsv(text).filter((r) => r.exercise && Number(r.sets) > 0);
    if (!rows.length) return { ok: false, error: 'No valid rows found. Expected columns: date, exercise, sets, reps, weight, rpe.' };
    let n = 0;
    for (const r of rows) {
      const res = await addSet({ date: r.date, exercise: r.exercise, sets: r.sets, reps: r.reps, weight: r.weight, rpe: r.rpe });
      if (res.ok) n++;
    }
    return { ok: true, imported: n };
  }

  function csvExport() {
    if (!isPro()) return { ok: false, error: 'CSV export is a Pro feature \u2014 coming soon.' };
    if (ctx && ctx.csvExport) { ctx.csvExport.downloadCsv(); return { ok: true }; }
    return { ok: false, error: 'Export unavailable.' };
  }

  /* ---------- custom exercise library (Pro) ---------- */

  async function listExercises() {
    return (await ctx.db.getAll('exercises')).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }

  async function addExercise(name) {
    if (!isPro()) return { ok: false, error: 'Custom exercise library is a Pro feature \u2014 coming soon.' };
    const n = String(name || '').trim();
    if (!n) return { ok: false, error: 'Enter an exercise name.' };
    const id = await ctx.db.add('exercises', { name: n, createdAt: nowIso(), updatedAt: nowIso() });
    return { ok: true, id };
  }

  async function removeExercise(id) { await ctx.db.remove('exercises', id); }

  /* ---------- render ---------- */

  function svgLine(points, w, h) {
    if (!points.length) return '<p class="muted small">No data for this exercise yet.</p>';
    const pad = 6;
    const maxW = Math.max.apply(null, points.map((p) => p.weight)) || 1;
    const coords = points.map((p, i) => {
      const x = pad + (i * (w - pad * 2)) / Math.max(1, points.length - 1);
      const y = h - pad - ((Number(p.weight) || 0) / maxW) * (h - pad * 2);
      return x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '"><polyline fill="none" stroke="var(--accent,#4f46e5)" stroke-width="2" points="' + coords + '"/>' +
      points.map((p, i) => {
        const x = pad + (i * (w - pad * 2)) / Math.max(1, points.length - 1);
        const y = h - pad - ((Number(p.weight) || 0) / maxW) * (h - pad * 2);
        return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="2.5" fill="var(--accent,#4f46e5)"/>';
      }).join('') + '</svg>';
  }

  async function render(el) {
    const api = el.__api;
    const cfg = (el.__cfg && el.__cfg) || {};
    const pro = isPro();
    el.innerHTML =
      '<div class="panel">' +
        '<div class="row"><div><h2>Quick log</h2><p class="muted small">Record a set block. Data is saved locally (IndexedDB).</p></div>' +
          '<div class="muted small" data-x="weekspan"></div></div>' +
        '<div class="row">' +
          '<label><span>Exercise</span><input data-x="exercise" placeholder="Bench Press" list="exercise-list" /></label>' +
          '<datalist id="exercise-list" data-x="exercisedl"></datalist>' +
          '<label><span>Sets</span><input data-x="sets" type="number" min="1" value="3" /></label>' +
          '<label><span>Reps</span><input data-x="reps" type="number" min="1" value="8" /></label>' +
          '<label><span>Weight (kg)</span><input data-x="weight" type="number" min="0" step="0.5" value="0" /></label>' +
          '<label><span>RPE</span><input data-x="rpe" type="number" min="0" max="10" step="0.5" value="0" /></label>' +
          '<label><span>Date</span><input data-x="date" type="date" /></label>' +
          '<button class="primary" data-x="add">Log set</button>' +
        '</div>' +
        '<p class="muted small" data-x="status"></p>' +
      '</div>' +
      '<div class="panel">' +
        '<h2>AI weekly plan</h2>' +
        '<p class="muted small">Generate a plan from your own recent history with your own Gemini key.</p>' +
        '<div class="row"><button class="ghost" data-x="plan">Generate plan</button><button class="ghost" data-x="planmock">Demo plan</button></div>' +
        '<div data-x="planout"></div>' +
      '</div>' +
      '<div class="panel">' +
        '<h2>Recovery hint</h2>' +
        '<p class="muted small" data-x="recovery"></p>' +
      '</div>' +
      '<div class="panel">' +
        '<h2>History</h2>' +
        '<div class="row">' +
          '<label><span>Exercise</span><select data-x="curve"></select></label>' +
        '</div>' +
        '<div data-x="chart"></div>' +
        '<div data-x="history"></div>' +
      '</div>' +
      '<div class="panel">' +
        '<h2>Data</h2>' +
        '<div class="row">' +
          '<button class="ghost" data-x="exp">Export CSV (Pro)</button>' +
          '<label class="ghost-btn"><input type="file" accept=".csv" data-x="imp" style="display:none" />Import CSV (Pro)</label>' +
        '</div>' +
        '<p class="muted small" data-x="dataStatus"></p>' +
      '</div>' +
      '<div class="panel">' +
        '<h2>Exercise library</h2>' +
        '<p class="muted small">Custom exercises appear in the quick-log dropdown (Pro).</p>' +
        '<div class="row"><input data-x="newex" placeholder="New exercise" /><button class="ghost" data-x="addex">Add</button></div>' +
        '<div data-x="exlist"></div>' +
      '</div>';

    const q = (x) => el.querySelector('[data-x="' + x + '"]');
    const show = (t) => { q('status').textContent = t || ''; };
    const showData = (t) => { q('dataStatus').textContent = t || ''; };
    if (!pro) show('Free: up to ' + week.max + ' sets/week \u00b7 up to ' + aiLimit.max + ' AI plans/month. ' + (!cfg.buyoutLink ? 'Pro is coming soon.' : 'Upgrade to Pro for no limits.'));

    async function renderMeta() {
      const remaining = isPro() ? '\u221e' : week.remaining();
      q('weekspan').textContent = 'Sets left this week: ' + remaining + (isPro() ? ' (Pro)' : '');
      const hint = await api.recoveryHint();
      q('recovery').textContent = hint.text;
    }

    async function renderCurve() {
      const sel = q('curve');
      const ex = sel.value;
      if (ex) {
        const t = await api.trend(ex, 12);
        q('chart').innerHTML = '<p class="muted small">Top weight \u2014 ' + esc(ex) + '</p>' + svgLine(t, 640, 140);
      } else {
        q('chart').innerHTML = '<p class="muted small">Select an exercise to see its trend curve.</p>';
      }
    }

    async function renderHistory() {
      const days = await api.history();
      if (!days.length) { q('history').innerHTML = '<p class="muted small">No sets logged yet.</p>'; return; }
      q('history').innerHTML = days.slice(0, 30).map((d) =>
        '<div class="panel compact"><p><strong>' + esc(d.date) + '</strong></p>' +
        d.sets.map((s) =>
          '<div class="row"><span>' + esc(s.exercise) + '</span><span class="muted small">' +
          (Number(s.sets) || 0) + 'x' + (Number(s.reps) || 0) + ' @' + round1(Number(s.weight) || 0) + 'kg RPE' + round1(Number(s.rpe) || 0) +
          '</span><button class="ghost small" data-del="' + s.id + '">x</button></div>'
        ).join('') + '</div>'
      ).join('');
      el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
        await api.removeSet(Number(b.getAttribute('data-del')));
        await renderHistory(); await renderMeta();
      }));
    }

    async function renderExercises() {
      const list = await api.listExercises();
      const names = [...new Set((await api.listSets()).map((r) => r.exercise)), ...list.map((e) => e.name)];
      q('exercisedl').innerHTML = names.map((n) => '<option value="' + esc(n) + '"></option>').join('');
      const cur = [...new Set((await api.listSets()).map((r) => r.exercise))];
      const sel = q('curve');
      sel.innerHTML = '<option value="">-- select --</option>' + cur.map((e) => '<option value="' + esc(e) + '">' + esc(e) + '</option>').join('');
      q('exlist').innerHTML = list.length ? list.map((e) =>
        '<div class="row"><span>' + esc(e.name) + '</span><button class="ghost small" data-exdel="' + e.id + '">x</button></div>'
      ).join('') : '<p class="muted small">No custom exercises yet.</p>';
      el.querySelectorAll('[data-exdel]').forEach((b) => b.addEventListener('click', async () => {
        await api.removeExercise(Number(b.getAttribute('data-exdel')));
        await renderExercises();
      }));
    }

    function renderPlan(data) {
      if (!data || !Array.isArray(data.days) || !data.days.length) { q('planout').innerHTML = '<p class="muted small">No plan returned.</p>'; return; }
      q('planout').innerHTML = '<div class="panel compact">' + data.days.map((d) =>
        '<p><strong>' + esc(d.day || '') + '</strong> ' + esc(d.focus || '') + '</p>' +
        (d.exercises || []).map((e) => '<p class="muted small">\u2022 ' + esc(e.exercise || '') + ' ' + (Number(e.sets) || 0) + 'x' + (Number(e.reps) || 0) + ' @' + round1(Number(e.weight) || 0) + 'kg ' + esc(e.notes || '') + '</p>').join('')
      ).join('') + '</div>';
    }

    q('add').addEventListener('click', async () => {
      show('Saving\u2026');
      const r = await api.addSet({
        exercise: q('exercise').value, sets: q('sets').value, reps: q('reps').value,
        weight: q('weight').value, rpe: q('rpe').value, date: q('date').value
      });
      show(r.ok ? 'Logged. ' + (r.remaining >= 0 ? r.remaining + ' sets left this week.' : '') : r.error);
      if (r.ok) { q('exercise').value = ''; await renderHistory(); await renderExercises(); await renderMeta(); }
    });

    q('plan').addEventListener('click', async () => {
      q('planout').innerHTML = '<p class="muted small">Generating\u2026</p>';
      const r = await api.generatePlan({});
      if (r.ok) renderPlan(r.data);
      else q('planout').innerHTML = '<p class="muted small">' + esc(r.error || 'Plan failed.') + '</p>';
    });

    q('planmock').addEventListener('click', async () => {
      const r = await api.generatePlan({ mock: true });
      if (r.ok) renderPlan(r.data);
      else q('planout').innerHTML = '<p class="muted small">' + esc(r.error || 'Plan failed.') + '</p>';
    });

    q('exp').addEventListener('click', () => {
      const r = api.csvExport();
      showData(r.ok ? 'Exported.' : r.error);
    });

    q('imp').addEventListener('change', async () => {
      const f = q('imp').files[0];
      if (!f) return;
      const text = await f.text();
      const r = await api.csvImport(text);
      showData(r.ok ? 'Imported ' + r.imported + ' rows.' : r.error);
      await renderHistory(); await renderExercises(); await renderMeta();
      q('imp').value = '';
    });

    q('addex').addEventListener('click', async () => {
      const r = await api.addExercise(q('newex').value);
      if (r.ok) { q('newex').value = ''; await renderExercises(); }
      else showData(r.error);
    });

    q('curve').addEventListener('change', renderCurve);
    el.__api.renderExercises = renderExercises;

    await renderMeta();
    await renderExercises();
    await renderHistory();
  }

  return {
    week, addSet, removeSet, listSets, history, trend, recentText,
    generatePlan, recoveryHint, parseCsv, csvImport, csvExport,
    listExercises, addExercise, removeExercise, render
  };
}
