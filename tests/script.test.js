// Runs google-script.txt against a small stand-in for Google's services.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
process.env.TZ = 'Europe/Zagreb';
function world() {
  const props = {}, log = [], cals = [];
  const zagreb = (s) => new Date(s.replace(' ', 'T') + ':00');
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const makeEvent = (cal, title, a, b, o = {}) => { const tags = {}; const ev = { getTitle: () => title, setTitle: (t) => { title = t; }, getStartTime: () => a, getEndTime: () => b, setTime: (x, y) => { a = x; b = y; }, getTag: (k) => tags[k] ?? null, setTag: (k, v) => { tags[k] = v; return ev; }, deleteEvent: () => { cal.ev = cal.ev.filter((x) => x !== ev); }, isAllDayEvent: () => !!o.allDay, getAllDayStartDate: () => a, getAllDayEndDate: () => b, getMyStatus: () => o.status || 'OWNER', getTransparency: () => o.free ? 'T' : 'O' }; return ev; };
  const makeCal = (name, o = {}) => { const c = { ev: [], getId: () => 'id-' + name, getTimeZone: () => 'Europe/Zagreb', isHidden: () => false, isSelected: () => !o.off, getEvents: (f, t) => c.ev.filter((e) => e.getStartTime() < t && e.getEndTime() > f), createEvent: (t, a, b) => { const e = makeEvent(c, t, a, b); c.ev.push(e); return e; } }; cals.push(c); return c; };
  const main = makeCal('main');
  const ctx = { console: { log: (x) => log.push(x), error() {} }, JSON, Date, Object, String, Error,
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    CalendarApp: { createCalendar: makeCal, getDefaultCalendar: () => main, getCalendarById: (id) => cals.find((c) => c.getId() === id) || null, getAllCalendars: () => cals, GuestStatus: { NO: 'NO' }, EventTransparency: { TRANSPARENT: 'T' } },
    Utilities: { getUuid: () => require('node:crypto').randomUUID(), parseDate: zagreb, formatDate: iso },
    ContentService: { MimeType: { JSON: 'j' }, createTextOutput: (t) => ({ setMimeType: () => t }) }, LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) } };
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '../google-script.txt'), 'utf8'), ctx);
  const post = (b) => JSON.parse(ctx.doPost({ postData: { contents: typeof b === 'string' ? b : JSON.stringify(b) } }));
  return { ctx, props, log, cals, main, makeCal, makeEvent, post, D: zagreb };
}
const R = { from: '2027-01-04', to: '2027-01-18' };
test('setup makes one calendar and one key, and repeating it changes nothing', () => {
  const w = world(); w.ctx.setup(); const k = w.props.key; w.ctx.setup();
  assert.equal(k.length, 40); assert.equal(w.props.key, k); assert.equal(w.cals.length, 2);
  w.ctx.newKey(); assert.notEqual(w.props.key, k);
});
test('no key, a wrong key or rubbish gets nothing', () => {
  const w = world(); assert.equal(w.post({ action: 'read', ...R }).ok, false);
  w.ctx.setup();
  assert.deepEqual(w.post({ key: 'x', action: 'read', ...R }), { ok: false, error: 'key' });
  assert.equal(w.post('not json').ok, false);
  assert.equal(w.post({ key: w.props.key, action: 'read', from: '2027-01-01', to: '2028-01-01' }).ok, false);
});
test('reads appointments, not declined, free, hidden or its own', () => {
  const w = world(); w.ctx.setup(); const add = (t, a, b, o) => w.main.ev.push(w.makeEvent(w.main, t, w.D(a), w.D(b), o));
  add('Dentist', '2027-01-08 17:30', '2027-01-08 18:15'); add('No', '2027-01-08 10:00', '2027-01-08 11:00', { status: 'NO' }); add('Free', '2027-01-08 10:00', '2027-01-08 11:00', { free: true }); add('Trip', '2027-01-09 00:00', '2027-01-11 00:00', { allDay: true });
  const off = w.makeCal('off', { off: true }); off.createEvent('Hidden', w.D('2027-01-08 10:00'), w.D('2027-01-08 11:00'));
  w.post({ key: w.props.key, action: 'sync', ...R, items: [{ id: 'a', title: 'Gym', date: '2027-01-08', start: 600, dur: 90 }] });
  const e = w.post({ key: w.props.key, action: 'read', ...R }).events;
  assert.deepEqual(e.map((x) => x.title), ['Dentist', 'Trip']);
  assert.deepEqual([e[1].date, e[1].endDate], ['2027-01-09', '2027-01-11']);
});
test('sync adds, moves, renames and removes only what it made', () => {
  const w = world(); w.ctx.setup(); const week = w.cals[1], send = (items) => w.post({ key: w.props.key, action: 'sync', ...R, items });
  week.createEvent('Mine by hand', w.D('2027-01-06 09:00'), w.D('2027-01-06 10:00'));
  const gym = { id: 'g', title: 'Gym, workout A', date: '2027-01-04', start: 1035, dur: 90 }, it = { id: 's', title: 'Italian', date: '2027-01-05', start: 1230, dur: 25 };
  assert.equal(send([gym, it]).changed, 2); assert.equal(send([gym, it]).changed, 0);
  assert.equal(send([{ ...gym, start: 1100 }, { ...it, title: 'Italian lesson' }]).changed, 2);
  assert.equal(week.ev.find((e) => e.getTag('week') === 'g').getStartTime().getTime(), w.D('2027-01-04 18:20').getTime());
  assert.equal(send([]).changed, 2);
  assert.deepEqual(week.ev.map((e) => e.getTitle()), ['Mine by hand']); assert.equal(w.main.ev.length, 0);
});
