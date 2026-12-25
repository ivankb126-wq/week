const test = require('node:test'), assert = require('node:assert/strict');
require('../plan.js');
const P = globalThis.Plan;
const T = [['A'], ['run'], ['B'], [], ['C'], ['run'], []];
const MON = '2027-01-04';
const base = () => ({ ...structuredClone(P.DEFAULTS), once: {}, moved: {}, skip: {}, done: {} });
const src = (o = {}) => ({ rc: { settings: { startDate: '2026-12-21', weekTemplate: T, overrides: {} }, sessions: [], runs: [] }, pp: null, recipes: {}, events: [], ...o });
const at = (date, h, m = 0) => { const d = P.fromISO(date); d.setHours(h, m, 0, 0); return d.getTime(); };
const line = (r, d) => r.items.filter((t) => t.date === d && t.start !== null).map((t) => `${P.hm(t.start)} ${t.short}`);
const free = (s, st, mon) => { // nothing suggested may overlap anything
  const r = P.planWeek(s, st, mon);
  for (let i = 0; i < 7; i++) {
    const d = P.addDays(mon, i), L = r.items.filter((t) => t.date === d && t.start !== null);
    L.forEach((t, j) => { if (!t.own) assert.ok(!P.clash(P.busyOn(st, s.events, d), t.start, t.dur), `${t.key} hits busy time`); if (L[j + 1]) assert.ok(L[j + 1].start >= t.start + t.dur, `${t.key} overlaps`); });
  }
  return r;
};

test('gym after work, Italian in the evening', () => {
  const r = free(src(), base(), MON);
  assert.deepEqual(line(r, '2027-01-04'), ['17:15 Gym A', '20:30 Italian']);
  assert.deepEqual(line(r, '2027-01-09'), ['10:00 Run', '17:00 Italian']);
});
test('an appointment pushes the gym later and is named', () => {
  const r = free(src({ events: [{ title: 'Dentist', start: at('2027-01-08', 17, 30), end: at('2027-01-08', 18, 15) }] }), base(), MON);
  const g = r.items.find((t) => t.type === 'gym' && t.date === '2027-01-08');
  assert.equal(P.hm(g.start), '18:25');
  assert.match(g.why, /Dentist, 17:30 to 18:15/);
});
test('all-day events take no time but show on each day', () => {
  const ev = [{ title: 'Trip', allDay: true, date: '2027-01-05', endDate: '2027-01-07' }];
  assert.equal(P.eventsOn(ev, '2027-01-06').length, 1);
  assert.equal(P.eventsOn(ev, '2027-01-07').length, 0);
  assert.deepEqual(line(P.planWeek(src({ events: ev }), base(), MON), '2027-01-05'), ['17:15 Run', '20:30 Italian']);
});
test('an event over midnight is cut at midnight', () => {
  const ev = [{ title: 'Party', start: at('2027-01-08', 22), end: at('2027-01-09', 11) }];
  assert.deepEqual(P.eventsOn(ev, '2027-01-08').map((e) => [e.from, e.to]), [[1320, 1440]]);
  assert.deepEqual(P.eventsOn(ev, '2027-01-09').map((e) => [e.from, e.to]), [[0, 660]]);
  free(src({ events: ev }), base(), MON);
});
test('Rep Coach: before the start, after week 12, moves and older weekly days', () => {
  const rc = { settings: { startDate: MON, weekTemplate: T, overrides: { '2027-01-07': ['C'], '2027-01-08': [] }, pastTemplates: [{ before: '2027-01-05', template: [['B'], [], [], [], [], [], []] }] } };
  assert.deepEqual(P.sessionsOn(rc, '2027-01-03'), []);
  assert.deepEqual(P.sessionsOn(rc, P.addDays(MON, 84)), []);
  assert.deepEqual(P.sessionsOn(rc, MON), ['B']);
  assert.deepEqual(P.sessionsOn(rc, '2027-01-07'), ['C']);
  assert.deepEqual(P.sessionsOn(rc, '2027-01-08'), []);
  assert.deepEqual(P.sessionsOn({ settings: null }, MON), []);
});
test('Rep Coach at home: no last week, its own name and time, and one day in the gym', () => {
  const s = src(), home = { from: '2026-12-21', since: '2026-12-26', place: 'home', week: 1 };
  s.rc.settings.segments = [home]; s.rc.settings.placeDays = { '2027-01-06': 'gym' };
  const gym = P.planWeek(s, base(), MON).items.filter((t) => t.type === 'gym');
  assert.deepEqual(gym.map((t) => [t.title, t.dur]), [['Home, workout A', 60], ['Gym, workout B', 90], ['Home, workout C', 60]]);
  assert.deepEqual(P.sessionsOn(s.rc, P.addDays(MON, 280)), ['A']);
  // Before the switch nothing was missed.
  assert.deepEqual(P.due(s, base(), '2026-12-26').filter((x) => x.kind === 'missed'), []);
  // Back in the gym from 3 May: 12 full weeks from there.
  s.rc.settings.segments = [home, { from: '2027-05-03', since: '2027-05-03', place: 'gym', week: 1 }];
  assert.deepEqual([P.sessionsOn(s.rc, '2027-07-19'), P.sessionsOn(s.rc, '2027-07-26')], [['A'], []]);
  assert.equal(P.atHome(s.rc, '2027-05-02'), true); assert.equal(P.atHome(s.rc, '2027-05-03'), false);
});
test('finished in Rep Coach counts, also on another day of the week', () => {
  const s = src(); s.rc.sessions = [{ workout: 'A', date: '2027-01-05', finishedAt: 1 }, { workout: 'B', date: '2027-01-06' }]; s.rc.runs = [{ date: '2027-01-07', finishedAt: 1 }];
  const r = P.planWeek(s, base(), MON), d = (k) => r.items.filter((t) => t.key.startsWith(k)).map((t) => t.done);
  assert.deepEqual([d('gym:A'), d('gym:B'), d('run')], [[true], [false], [true, false]]);
});
const pp = { plan: { startDate: MON, createdAt: 'x', cooked: [1], meals: [{ day: 0, slot: 'lunch', recipeId: 'a', source: 'cook' }, { day: 0, slot: 'dinner', recipeId: 'b', source: 'cook' }, { day: 1, slot: 'dinner', recipeId: 'b', source: 'leftover', from: 1 }, { day: 5, slot: 'lunch', recipeId: 'a', source: 'cook' }, { day: 5, slot: 'side', recipeId: 'z', source: 'cook' }, { day: 6, slot: 'dinner', recipeId: 'gone', source: 'cook' }] } };
test('meals: dinner timed, workday lunch listed, leftovers short, unknown dish survives', () => {
  const r = free(src({ pp, recipes: { a: { title: 'Soup', minutes: 30 }, b: { title: 'Curry', minutes: 35 } } }), base(), MON);
  const c = r.items.filter((t) => t.type === 'cook').map((t) => `${t.date.slice(8)} ${P.hm(t.start)} ${t.title} ${t.dur}${t.approx ? '?' : ''}${t.done ? ' done' : ''}`);
  assert.deepEqual(c, ['04 18:55 Cook: Curry 35 done', '05 19:20 Warm up: Curry 10', '09 12:30 Cook: Soup 30', '10 18:50 Cook: A planned dish 40?']);
  assert.deepEqual(r.listed.map((t) => t.name), ['Soup']);
});
test('moves, also into the next week, skips and clashes', () => {
  const st = base(); st.moved['gym:C:2027-01-08'] = { date: '2027-01-11', start: 600 }; st.skip['study:2027-01-04'] = true;
  const a = P.planWeek(src(), st, MON), b = P.planWeek(src(), st, '2027-01-11');
  assert.ok(!a.items.some((t) => t.key === 'gym:C:2027-01-08') && !a.items.some((t) => t.key === 'study:2027-01-04'));
  const m = b.items.find((t) => t.key === 'gym:C:2027-01-08');
  assert.ok(m.clash && /overlaps/.test(m.why));
});
test('no room is reported, not hidden', () => {
  const st = base(); st.once['2027-01-08'] = { on: true, from: 480, to: 1320 };
  const g = P.planWeek(src(), st, MON).items.find((t) => t.key === 'gym:C:2027-01-08');
  assert.equal(g.start, null);
  const o = P.options(src(), st, g, '2027-01-08', 450);
  assert.ok(o.length && o.every((x) => !['2027-01-09', '2027-01-11'].includes(x.date)), 'no day with a run or another workout');
});
test('suggestions never lie in the past or on top of something', () => {
  const s = src(), st = base(), r = P.planWeek(s, st, MON);
  for (const t of r.items) for (const o of P.options(s, st, t, '2027-01-06', 1100)) {
    if (o.date === '2027-01-06') assert.ok(o.start >= 1100);
    assert.ok(!P.clash(P.busyOn(st, [], o.date), o.start, t.dur));
  }
});
test('late and night shifts', () => {
  const st = base(); st.work[4] = { on: true, from: 840, to: 1320 }; st.work[1] = { on: true, from: 1320, to: 360 };
  const r = free(src(), st, MON);
  assert.deepEqual(line(r, '2027-01-08'), ['07:45 Italian', '08:30 Gym C']);
});
test('due: missed training of the last six days and the end of the meal plan', () => {
  const s = src({ pp }); s.rc.sessions = [{ workout: 'A', date: MON, finishedAt: 1 }];
  const d = P.due(s, base(), '2027-01-09').map((x) => x.text);
  assert.deepEqual(d, ['Easy run on Tuesday is not done', 'Gym, workout B on Wednesday is not done', 'Gym, workout C on Friday is not done', 'The meal plan ends tomorrow. Plan the next week.']);
});
test('a workout left out in Rep Coach is not due', () => {
  const s = src(); s.rc.settings.missedSkipped = ['2027-01-04:A'];
  const t = (x) => P.due(x, base(), '2027-01-05').some((d) => d.text === 'Gym, workout A on Monday is not done');
  assert.equal(t(s), false); assert.equal(t(src()), true);
});
test('daylight saving weeks keep seven days', () => {
  for (const m of ['2027-03-22', '2027-10-25']) assert.equal(P.addDays(m, 7), m === '2027-03-22' ? '2027-03-29' : '2027-11-01');
  assert.equal(P.daysBetween('2027-03-27', '2027-03-29'), 2);
});
test('works with nothing at all', () => {
  const r = P.planWeek({ rc: null, pp: null, recipes: {}, events: [] }, base(), MON);
  assert.equal(r.items.length, 7);
  assert.deepEqual(P.due({ rc: null, pp: null, recipes: {}, events: [] }, base(), MON), []);
});
