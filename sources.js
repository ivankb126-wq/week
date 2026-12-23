// Reads the other apps' saved data. It only looks: a missing database is left missing, and nothing is ever written.
(function (root) {
  'use strict';
  function read(name, wants) {
    return new Promise((done) => {
      let req, missing = false;
      const fail = (error) => done({ found: false, error });
      try { req = indexedDB.open(name); } catch { return fail(true); }
      req.onupgradeneeded = () => { missing = true; req.transaction.abort(); };
      req.onerror = (e) => { e.preventDefault(); fail(!missing); };
      req.onblocked = () => fail(true);
      req.onsuccess = () => {
        const db = req.result, out = { found: true };
        db.onversionchange = () => db.close();
        const list = wants.filter((w) => db.objectStoreNames.contains(w.store));
        if (!list.length) { db.close(); return done(out); }
        const tx = db.transaction([...new Set(list.map((w) => w.store))], 'readonly');
        for (const w of list) {
          const s = tx.objectStore(w.store), q = w.count ? s.count() : w.key ? s.get(w.key) : s.getAll();
          q.onsuccess = () => { out[w.as] = q.result; };
        }
        tx.oncomplete = () => { db.close(); done(out); };
        tx.onerror = tx.onabort = () => { db.close(); fail(true); };
      };
    });
  }
  const json = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(url); return r.json(); };

  async function load() {
    const [rc, pp, tr, food, games] = await Promise.all([
      read('rep-coach', [{ store: 'kv', key: 'settings', as: 'settings' }, { store: 'kv', key: 'runs', as: 'runs' }, { store: 'sessions', as: 'sessions' }]),
      read('pantry-planner', [{ store: 'kv', key: 'data', as: 'data' }]),
      read('trophy-room', [{ store: 'records', key: 'setting:pinnedGames', as: 'pinned' }, { store: 'records', count: true, as: 'count' }]),
      json('/pantry-planner/meals.json').catch(() => null),
      json('/trophy-room/data/psn/titles.json').catch(() => null),
    ]);
    const recipes = {};
    for (const m of (food && food.meals) || []) recipes[m.id] = { title: m.title, minutes: m.minutes };
    // The last played game; with pinned games ("Playing now"), the last played of those.
    let list = ((games && games.games) || []).filter((g) => g.lastPlayedAt);
    const pinned = Array.isArray(tr.pinned) ? list.filter((g) => tr.pinned.includes(g.slug)) : [];
    if (pinned.length) list = pinned;
    const game = list.sort((a, b) => (a.lastPlayedAt < b.lastPlayedAt ? 1 : -1))[0] || null;
    const data = pp.data || null;
    return {
      rc: rc.settings ? { settings: rc.settings, sessions: Array.isArray(rc.sessions) ? rc.sessions : [], runs: Array.isArray(rc.runs) ? rc.runs : [] } : null,
      pp: data && data.plan ? { plan: data.plan } : null,
      recipes, game,
      state: {
        'Rep Coach': rc.error ? 'error' : (rc.sessions || []).length || (rc.runs || []).length ? 'ready' : 'empty',
        'Pantry Planner': pp.error ? 'error' : data && ((data.settings || {}).onboarded || data.plan) ? 'ready' : 'empty',
        'Trophy Room': tr.error ? 'error' : (tr.count || 0) > 3 ? 'ready' : 'empty',
      },
    };
  }

  /** Made-up data for trying the page (?demo). */
  function demo(today) {
    const P = root.Plan, mon = P.mondayOf(today), at = (d, h, m) => { const x = P.fromISO(P.addDays(mon, d)); x.setHours(h, m, 0, 0); return x.getTime(); };
    const names = [['Sesame tahini noodles', 25], ['Chili cheese beef and macaroni', 35], ['', 0], ['Coconut chicken curry', 35], ['Gong bao chicken', 30], ['Sausage risotto', 45], ['Roast chicken with two lemons', 110]];
    const recipes = {}; names.forEach(([title, minutes], i) => { recipes['d' + i] = { title, minutes }; });
    recipes.l = { title: 'Tomato and lentil soup', minutes: 30 };
    const meals = names.map((_, day) => (day === 2 ? { day, slot: 'dinner', recipeId: 'd1', source: 'leftover', from: 1 } : { day, slot: 'dinner', recipeId: 'd' + day, source: 'cook' }));
    for (let day = 0; day < 7; day++) meals.push({ day, slot: 'lunch', recipeId: 'l', source: day % 2 ? 'leftover' : 'cook' });
    return {
      rc: { settings: { startDate: P.addDays(mon, -14), weekTemplate: [['A'], ['run'], ['B'], [], ['C'], ['run'], []], overrides: {} }, sessions: [{ workout: 'A', date: mon, finishedAt: 1 }], runs: [] },
      pp: { plan: { startDate: mon, createdAt: 'demo', cooked: [], meals } }, recipes,
      game: { slug: 'pragmata', name: 'Pragmata', progress: 69 },
      state: { 'Rep Coach': 'ready', 'Pantry Planner': 'ready', 'Trophy Room': 'ready' },
      events: [{ title: 'Dentist', start: at(4, 17, 30), end: at(4, 18, 15) }, { title: 'Family lunch', start: at(5, 12, 0), end: at(5, 14, 0) }, { title: 'Nameday', allDay: true, date: P.addDays(mon, 6), endDate: P.addDays(mon, 7) }],
    };
  }
  root.Sources = { load, demo };
})(window);
