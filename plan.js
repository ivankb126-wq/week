// The planning rules. No screen, no storage: everything comes in as plain values, so node can test it.
(function (root) {
  'use strict';
  const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const pad = (n) => String(n).padStart(2, '0');
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fromISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
  const addDays = (s, n) => { const d = fromISO(s); d.setDate(d.getDate() + n); return toISO(d); };
  const weekday = (s) => (fromISO(s).getDay() + 6) % 7;
  const mondayOf = (s) => addDays(s, -weekday(s));
  const daysBetween = (a, b) => Math.round((fromISO(b) - fromISO(a)) / 864e5);
  const hm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  const mins = (t) => { const p = /^(\d\d):(\d\d)/.exec(t || ''); return p ? +p[1] * 60 + +p[2] : null; };

  const DEFAULTS = {
    work: DAYS.map((_, i) => ({ on: i < 5, from: 540, to: 1020 })),
    wake: 420, bed: 1410, travel: 0, gymLen: 90, homeLen: 60, runLen: 50, studyLen: 25, studyDays: [1, 1, 1, 1, 1, 1, 1],
  };

  // ---------- What the apps have planned ----------

  /** Rep Coach: which workouts and runs fall on a date (same rules as its schedule.ts). */
  function sessionsOn(rc, date) {
    const s = rc && rc.settings;
    if (!s || !s.startDate || !Array.isArray(s.weekTemplate)) return [];
    if (date < s.startDate) return [];
    // At home there is no last week: the 12-week gym program waits.
    const last = (s.segments || [])[(s.segments || []).length - 1];
    if (!last && date > addDays(s.startDate, 12 * 7 - 1)) return [];
    if (last && last.place === 'gym' && date > addDays(last.from, (13 - last.week) * 7 - 1)) return [];
    if (s.overrides && s.overrides[date]) return s.overrides[date];
    const past = (s.pastTemplates || []).find((t) => date < t.before);
    return (past ? past.template : s.weekTemplate)[weekday(date)] || [];
  }

  /** Rep Coach: whether a date is trained at home. */
  function atHome(rc, date) {
    const s = (rc && rc.settings) || {}, day = s.placeDays && s.placeDays[date];
    const seg = [...(s.segments || [])].reverse().find((x) => x.from <= date);
    return (day || (seg && seg.place)) === 'home';
  }

  /** The planned training of one Monday to Sunday week, each with whether Rep Coach has it as finished. */
  function training(rc, monday, st) {
    const out = [], end = addDays(monday, 6);
    const inWeek = (x) => x.finishedAt !== undefined && x.date >= monday && x.date <= end;
    const gymDone = (rc && rc.sessions || []).filter(inWeek);
    const runDone = (rc && rc.runs || []).filter(inWeek).map((r) => r.date);
    for (let i = 0; i < 7; i++) {
      const date = addDays(monday, i);
      for (const k of sessionsOn(rc, date)) {
        if (k === 'run') out.push({ key: `run:${date}`, type: 'run', title: 'Easy run', short: 'Run', date, dur: st.runLen, href: '/rep-coach/#/run' });
        else {
          const place = atHome(rc, date) ? 'Home' : 'Gym';
          out.push({ key: `gym:${k}:${date}`, type: 'gym', title: `${place}, workout ${k}`, short: `${place} ${k}`, date, dur: place === 'Home' ? st.homeLen ?? DEFAULTS.homeLen : st.gymLen, href: '/rep-coach/#/today', appDone: gymDone.some((x) => x.workout === k) });
        }
      }
    }
    // A run done on another day still counts for this week: the same day first, then the earliest open one.
    const runs = out.filter((t) => t.type === 'run');
    for (const t of runs) { const i = runDone.indexOf(t.date); if (i >= 0) { t.appDone = true; runDone.splice(i, 1); } }
    for (const t of runs) if (!t.appDone && runDone.length) { t.appDone = true; runDone.shift(); }
    return out;
  }

  /** Pantry Planner: dishes that get a time (lunch on free days, dinner), and the ones that are only listed. */
  function meals(pp, recipes, monday, isWork) {
    const timed = [], listed = [], plan = pp && pp.plan;
    if (!plan || !Array.isArray(plan.meals)) return { timed, listed };
    plan.meals.forEach((m, i) => {
      if (m.slot === 'starter' || m.slot === 'side') return;
      const date = addDays(plan.startDate, m.day), off = daysBetween(monday, date);
      if (off < 0 || off > 6) return;
      const r = recipes[m.recipeId] || {}, name = r.title || 'A planned dish';
      const warm = m.source === 'leftover', done = (plan.cooked || []).includes(i);
      const item = {
        key: `cook:${plan.createdAt || plan.startDate}:${i}`, type: 'cook', slot: m.slot, title: `${warm ? 'Warm up' : 'Cook'}: ${name}`, short: 'Cook', name, date,
        dur: warm ? 10 : r.minutes || 40, approx: !warm && !r.minutes, href: `/pantry-planner/#/recipe/${encodeURIComponent(m.recipeId)}?meal=${i}`, appDone: done,
      };
      if (m.slot === 'dinner' || (m.slot === 'lunch' && !isWork(date))) timed.push(item);
      else listed.push(item);
    });
    return { timed, listed };
  }

  // ---------- Time ----------

  const hoursOn = (st, date) => { const w = (st.once && st.once[date]) || st.work[weekday(date)]; return w.on ? w : null; };

  /** Google events as pieces of one day, in minutes. All-day ones take no time. */
  function eventsOn(events, date) {
    const a = fromISO(date); a.setHours(0, 0, 0, 0);
    const b = new Date(a); b.setDate(b.getDate() + 1);
    const at = (ms) => { const d = new Date(ms); return d < a ? 0 : d >= b ? 1440 : d.getHours() * 60 + d.getMinutes(); };
    return (events || []).filter((e) => (e.allDay ? e.date <= date && date < e.endDate : e.start < b.getTime() && e.end > a.getTime()))
      .map((e) => (e.allDay ? { title: e.title, allDay: true } : { title: e.title, from: at(e.start), to: at(e.end) }))
      .sort((x, y) => (x.from || 0) - (y.from || 0));
  }

  function busyOn(st, events, date) {
    const b = [[0, st.wake], [st.bed, 1440]], w = hoursOn(st, date), y = hoursOn(st, addDays(date, -1));
    if (w) b.push([w.from - st.travel, w.to > w.from ? w.to + st.travel : 1440]);
    if (y && y.to <= y.from) b.push([0, y.to + st.travel + 450]); // after a night shift: sleep first
    eventsOn(events, date).forEach((e) => { if (!e.allDay && e.to > e.from) b.push([e.from, e.to]); });
    return b;
  }

  function ideal(st, t, date) {
    const w = hoursOn(st, date), ready = t.slot === 'lunch' ? 780 : 1170;
    if (!w) return { gym: 600, run: 600, cook: ready - t.dur, study: 1020 }[t.type];
    const leave = w.from - st.travel, home = w.to > w.from ? w.to + st.travel : 1440, late = w.from >= 660;
    if (t.type === 'cook') return leave < ready && home > ready - t.dur ? leave - 30 - t.dur : ready - t.dur;
    if (t.type === 'study') return late ? st.wake + 45 : 1230;
    return late ? st.wake + 90 : home + 15;
  }

  function fit(busy, dur, want, gap = 10) {
    let best = null;
    for (let x = 0; x + dur <= 1440; x += 5) {
      if (busy.some(([a, b]) => x < b + gap && x + dur > a - gap)) continue;
      if (best === null || Math.abs(x - want) < Math.abs(best - want)) best = x;
    }
    return best;
  }
  const clash = (busy, x, dur) => busy.some(([a, b]) => x < b && x + dur > a);

  function why(st, events, t) {
    if (t.clash) return 'This overlaps with work, sleep or your calendar';
    if (t.own) return 'You picked this time';
    const x = ideal(st, t, t.date), w = hoursOn(st, t.date);
    const e = eventsOn(events, t.date).find((v) => !v.allDay && x < v.to + 10 && x + t.dur > v.from - 10);
    if (e && t.start !== x) return `Planned around ${e.title}, ${hm(e.from)} to ${hm(e.to)}`;
    if (!w) return t.type === 'cook' ? `Ready for ${t.slot} on a free day` : 'Free day, so no rush';
    if (t.start < w.from) return t.type === 'cook' ? 'Before work, because you work through dinner time' : t.type === 'study' ? 'Short and quiet, before work' : `Done before work starts at ${hm(w.from)}`;
    return t.type === 'cook' ? 'Ready for dinner after work' : t.type === 'study' ? 'In the evening, when the rest is done' : `After work ends at ${hm(w.to)}`;
  }

  /**
   * Everything for one week. `st` holds settings plus once, moved, skip and done.
   * Neighbouring weeks are read too, because an item can be moved across a Sunday.
   */
  function planWeek(src, st, monday) {
    let timed = [], listed = [];
    const isWork = (d) => { const w = hoursOn(st, d); return !!w && w.from < 780 && w.to > 720; };
    for (const m of [addDays(monday, -7), monday, addDays(monday, 7)]) {
      const food = meals(src.pp, src.recipes || {}, m, isWork);
      timed.push(...training(src.rc, m, st), ...food.timed);
      listed.push(...food.listed);
      for (let i = 0; i < 7; i++) if (st.studyDays[i]) { const date = addDays(m, i); timed.push({ key: `study:${date}`, type: 'study', title: 'Italian lesson', short: 'Italian', date, dur: st.studyLen }); }
    }
    const end = addDays(monday, 6), here = (t) => t.date >= monday && t.date <= end;
    timed = timed.filter((t) => !st.skip[t.key]).map((t) => {
      const mv = st.moved[t.key];
      const out = { ...t, planned: t.date, done: st.done[t.key] ?? !!t.appDone };
      return mv ? { ...out, date: mv.date, start: mv.start, own: true } : out;
    }).filter(here);
    for (let i = 0; i < 7; i++) {
      const date = addDays(monday, i), mine = timed.filter((t) => t.date === date), base = busyOn(st, src.events, date), busy = [...base];
      mine.filter((t) => t.own).forEach((t) => { t.clash = clash(base, t.start, t.dur); busy.push([t.start, t.start + t.dur]); });
      for (const k of ['gym', 'run', 'cook', 'study']) mine.filter((t) => t.type === k && !t.own).forEach((t) => {
        t.start = fit(busy, t.dur, ideal(st, t, date));
        if (t.start !== null) busy.push([t.start, t.start + t.dur]);
      });
      mine.forEach((t) => { if (t.start !== null) t.why = why(st, src.events, t); });
    }
    timed.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.start ?? 9999) - (b.start ?? 9999)));
    return { items: timed, listed: listed.filter(here) };
  }

  /** Up to four better moments for one item in the coming seven days. */
  function options(src, st, t, today, now) {
    const out = [], sport = (x) => x === 'gym' || x === 'run', weeks = {};
    for (let i = 0; i < 7 && out.length < 4; i++) {
      const date = addDays(today, i), mon = mondayOf(date);
      const items = (weeks[mon] ||= planWeek(src, st, mon)).items.filter((o) => o.date === date && o.key !== t.key && o.start !== null);
      // Rep Coach asks for a workout and a run to be kept apart, so such days are not suggested.
      if (sport(t.type) && items.some((o) => sport(o.type))) continue;
      const busy = busyOn(st, src.events, date);
      if (i === 0) busy.push([0, now]);
      items.forEach((o) => busy.push([o.start, o.start + o.dur]));
      if (date === t.date && t.start !== null) busy.push([t.start - 60, t.start + t.dur + 60]);
      const start = fit(busy, t.dur, ideal(st, t, date));
      if (start !== null) out.push({ date, start, why: why(st, src.events, { ...t, date, start, own: false, clash: false }) });
    }
    return out;
  }

  /** What the apps are waiting for. */
  function due(src, st, today) {
    // Days before he switched to the gym or home in Rep Coach were never missed.
    const seg = ((src.rc && src.rc.settings && src.rc.settings.segments) || []), before = (d) => { const x = [...seg].reverse().find((v) => v.from <= d); return !!x && d < x.since; };
    const leftOut = (src.rc && src.rc.settings.missedSkipped) || []; // left out in Rep Coach
    const out = [], end = src.pp && src.pp.plan && src.pp.plan.meals && src.pp.plan.meals.length ? addDays(src.pp.plan.startDate, Math.max(...src.pp.plan.meals.map((m) => m.day))) : null;
    for (const mon of [addDays(mondayOf(today), -7), mondayOf(today)])
      for (const t of planWeek(src, st, mon).items)
        if ((t.type === 'gym' || t.type === 'run') && !t.done && !leftOut.includes(`${t.planned}:${t.key.split(':')[1]}`) && !before(t.planned) && t.date < today && t.date >= addDays(today, -6)) out.push({ kind: 'missed', item: t, text: `${t.title} on ${DAYS[weekday(t.date)]} is not done` });
    if (end && end <= addDays(today, 1)) out.push({ kind: 'link', href: '/pantry-planner/#/plan', text: end < today ? 'The meal plan has run out. Plan the next week.' : `The meal plan ends ${end === today ? 'today' : 'tomorrow'}. Plan the next week.` });
    return out;
  }

  root.Plan = { DAYS, DEFAULTS, toISO, fromISO, addDays, weekday, mondayOf, daysBetween, hm, mins, sessionsOn, atHome, training, meals, hoursOn, eventsOn, busyOn, clash, planWeek, options, due };
})(typeof globalThis !== 'undefined' ? globalThis : window);
