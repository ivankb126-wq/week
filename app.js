'use strict';
const P = window.Plan, { DAYS, hm, mins, addDays } = P, SH = DAYS.map((d) => d.slice(0, 3));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DEMO = new URLSearchParams(location.search).has('demo') || !location.protocol.startsWith('http');
const KEY = DEMO ? 'week-demo-1' : 'week-app-1';
const $ = (q) => document.querySelector(q);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const len = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
const dayMonth = (d) => { const x = P.fromISO(d); return `${x.getDate()} ${MONTHS[x.getMonth()]}`; };
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const copy = (x) => JSON.parse(JSON.stringify(x));

// ---------- Saved on this phone ----------
const fresh = () => ({ ...copy(P.DEFAULTS), look: 'deepsea', once: {}, moved: {}, skip: {}, done: {}, started: false, cal: { url: '', key: '', on: true, out: true, events: [], at: 0, sent: '' } });
let S = fresh(), canSave = true;
try { const o = JSON.parse(localStorage.getItem(KEY)); if (o) S = { ...S, ...o, cal: { ...S.cal, ...o.cal } }; } catch { /* start fresh */ }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); canSave = true; } catch { canSave = false; } }
/** Forgets choices about days more than two months ago. */
function tidy() {
  const old = addDays(today, -60), dated = (k) => (/\d{4}-\d\d-\d\d$/.exec(k) || [])[0];
  for (const k of Object.keys(S.once)) if (k < old) delete S.once[k];
  for (const part of ['skip', 'done', 'moved']) for (const k of Object.keys(S[part])) if (dated(k) && dated(k) < old) delete S[part][k];
}

let today = P.toISO(new Date()), monday = P.mondayOf(today), sel = today, tab = 'today', undo = null, toastTimer, calMsg = '', calBusy = false;
let src = { rc: null, pp: null, recipes: {}, game: null, state: {} }, loaded = false;
const events = () => (DEMO ? (S.cal.on ? src.events || [] : []) : connected() && S.cal.on ? S.cal.events : []);
const connected = () => DEMO || !!(S.cal.url && S.cal.key);
const data = () => ({ ...src, events: events() });
const plan = (mon) => P.planWeek(data(), S, mon);
const find = (key) => { for (const m of [P.mondayOf(today), monday, addDays(P.mondayOf(today), -7), addDays(P.mondayOf(today), 7)]) { const t = plan(m).items.find((x) => x.key === key); if (t) return t; } return null; };
const dayName = (d, low) => { const n = d === today ? 'Today' : d === addDays(today, 1) ? 'Tomorrow' : DAYS[P.weekday(d)]; return low && d >= today && d <= addDays(today, 1) ? n.toLowerCase() : n; };
const APP = { gym: 'Rep Coach', run: 'Rep Coach', cook: 'recipe' };

// ---------- Screens ----------
const workLine = (d) => { const w = P.hoursOn(S, d); return w ? `Work ${hm(w.from)} to ${hm(w.to)}` : 'No work'; };
const noRoom = (items, d) => items.filter((t) => t.date === d && t.start === null && !t.done).map((t) => `<div class="warn"><b>No room for: ${esc(t.title)}</b><br>It needs ${len(t.dur)}.<br><button class="btn" data-move="${esc(t.key)}">Find another time</button></div>`).join('');
const allDay = (d) => P.eventsOn(events(), d).filter((e) => e.allDay).map((e) => `<p class="sub"><b>${esc(e.title)}</b>, all day</p>`).join('');
const timed = (d) => P.eventsOn(events(), d).filter((e) => !e.allDay);
const line = (at, colour, body, cls = '') => ({ at, h: `<li style="--c:var(--${colour})"><span class="t">${hm(at)}</span><span class="bar"></span><div class="item ${cls}">${body}</div></li>` });

function startCard() {
  if (S.started || DEMO || !loaded) return '';
  const word = { ready: 'your data is here', empty: 'empty so far', error: 'could not be read' };
  const how = { 'Rep Coach': ['Export backup', 'Import backup', '/rep-coach/#/settings'], 'Pantry Planner': ['Back up my data', 'Restore a backup', '/pantry-planner/#/settings'], 'Trophy Room': ['Export backup', 'Import backup', '/trophy-room/#/settings'] };
  return `<section class="start"><h2>Bring your apps over</h2><p>This icon starts empty. Copy your data once from each old icon:</p>${Object.entries(how).map(([n, [out, inn, href]]) => `<details><summary>${n}: <span class="state">${word[src.state[n]] || ''}</span></summary><ol><li>Open the old ${n} icon, go to Settings and tap <b>${out}</b>. Save the file to Files.</li><li>Come back here and open <a href="${href}" data-go>${n} settings</a>.</li><li>Tap <b>${inn}</b> and choose that file.</li></ol></details>`).join('')}<p class="sub">Keep the old icons until everything looks right here. After that, use only this icon.</p><button class="btn main wide" style="margin-top:12px" data-started>All done</button></section>`;
}

function todayView() {
  const { items, listed } = plan(P.mondayOf(today)), list = items.filter((t) => t.date === today && t.start !== null), now = nowMin();
  const w = P.hoursOn(S, today), next = list.find((t) => !t.done && t.start + t.dur > now);
  const rows = list.map((t) => line(t.start, t.type, `${t === next ? '<span class="tag">Next</span>' : !t.done && t.start + t.dur <= now ? '<span class="tag">Not done yet</span>' : ''}<b>${esc(t.title)}</b><small>${t.approx ? 'About ' : ''}${len(t.dur)}. ${esc(t.why)}.</small><div class="acts"><button class="btn" data-done="${esc(t.key)}">${t.done ? 'Not done' : 'Done'}</button>${t.done ? '' : `<button class="btn" data-move="${esc(t.key)}">Move</button>${t.href ? `<a class="btn" data-go href="${esc(t.href)}">Open ${APP[t.type]}</a>` : ''}`}</div>`, t.done ? 'doneitem' : t === next ? 'next' : ''));
  if (w) rows.push(line(w.from, 'work', `<b>Work until ${hm(w.to)}</b><small>${S.travel ? `Leave at ${hm(Math.max(0, w.from - S.travel))}` : 'From home'}</small>`, 'work'));
  timed(today).forEach((e) => rows.push(line(e.from, 'cal', `<b>${esc(e.title)}</b><small>Until ${hm(e.to % 1440)}. From Google Calendar.</small>`, 'work')));
  rows.sort((a, b) => a.at - b.at);
  const due = P.due(data(), S, today), menu = listed.filter((m) => m.date === today), g = src.game;
  return `<div class="head"><div><h1>${SH[P.weekday(today)]} ${P.fromISO(today).getDate()} ${MONTHS[P.fromISO(today).getMonth()].slice(0, 3)}</h1><p class="sub">${workLine(today)}${S.once[today] ? ', just today' : ''}</p>${allDay(today)}</div><button class="btn" data-hours="${today}">Hours changed?</button></div>
  ${canSave ? '' : '<div class="warn">This phone is not letting Week save. Changes will be lost when you close it.</div>'}${startCard()}${noRoom(items, today)}<ol class="line">${rows.map((r) => r.h).join('')}</ol>${rows.length ? '' : '<p class="sub">Nothing planned today.</p>'}
  ${menu.length ? `<h2>Also on the menu</h2><ul class="plain">${menu.map((m) => `<li><a data-go href="${esc(m.href)}" style="color:inherit">${m.slot[0].toUpperCase() + m.slot.slice(1)}: ${esc(m.name)}</a></li>`).join('')}</ul>` : ''}
  ${due.length ? `<h2>Due</h2>${due.map((d) => `<div class="miss"><span>${esc(d.text)}</span>${d.kind === 'missed' ? `<button class="btn" data-done="${esc(d.item.key)}">Done</button><button class="btn" data-move="${esc(d.item.key)}">Move</button>` : `<a class="btn" data-go href="${d.href}">Open</a>`}</div>`).join('')}` : ''}
  <h2>For free time</h2><a class="game" data-go href="/trophy-room/${g ? `#/game/${encodeURIComponent(g.slug)}` : ''}"><b>${g ? esc(g.name) : 'Trophy Room'}</b><span>${g ? `${Math.round(g.progress || 0)}% of trophies. The game you played last.` : 'Open your games'}</span></a>
  <h2>Your apps</h2><div class="acts" style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn" data-go href="/rep-coach/">Rep Coach</a><a class="btn" data-go href="/pantry-planner/">Pantry Planner</a><a class="btn" data-go href="/trophy-room/">Trophy Room</a></div>`;
}

function weekView() {
  const { items } = plan(monday), days = DAYS.map((_, i) => addDays(monday, i)), H = 540;
  const first = Math.min(360, Math.floor(S.wake / 60) * 60), Y = (m) => ((m - first) / (1440 - first)) * H; // the grid runs from 6:00, or from an earlier wake-up
  const box = (a, b) => { const t = Math.max(0, Y(a)); return `top:${t}px;height:${Math.max(11, Math.min(H, Y(b)) - t)}px`; };
  const step = Y(first + 180), n = (t) => items.filter((x) => x.type === t).length, count = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const cols = days.map((d) => {
    const w = P.hoursOn(S, d), y = P.hoursOn(S, addDays(d, -1));
    return `<div class="col ${d === today ? 'today' : ''}" style="background-image:repeating-linear-gradient(to bottom,transparent 0 ${step - 1}px,var(--line) ${step - 1}px ${step}px)">${w ? `<div class="bk w" style="${box(w.from, w.to > w.from ? w.to : 1440)}">Work</div>` : ''}${y && y.to <= y.from && y.to > first ? `<div class="bk w" style="${box(first, y.to)}">Work</div>` : ''}${timed(d).filter((e) => e.to > first).map((e) => `<div class="bk ${d < today ? 'past' : ''}" style="--c:var(--cal);${box(e.from, e.to)}" title="${esc(e.title)}">${e.to - e.from >= 60 ? esc(e.title) : ''}</div>`).join('')}${items.filter((t) => t.date === d && t.start !== null).map((t) => `<button class="bk ${t.done || d < today ? 'past' : ''}" style="--c:var(--${t.type});${box(t.start, t.start + t.dur)}" data-pick="${esc(t.key)}" aria-label="${esc(t.title)}, ${DAYS[P.weekday(d)]} ${hm(t.start)}">${t.dur >= 30 ? esc(t.short) : ''}</button>`).join('')}</div>`;
  }).join('');
  const marks = []; for (let m = first + 180; m < 1440; m += 180) marks.push(`<span style="top:${Y(m)}px">${m / 60}</span>`);
  const end = days[6], sameMonth = monday.slice(0, 7) === end.slice(0, 7), list = items.filter((t) => t.date === sel);
  return `<div class="head"><div><h1 class="week1">${sameMonth ? P.fromISO(monday).getDate() : dayMonth(monday)} to ${dayMonth(end)}</h1><p class="sub">${count(n('gym'), 'gym day', 'gym days')}, ${count(n('run'), 'run', 'runs')}, ${count(n('study'), 'Italian lesson', 'Italian lessons')}</p></div><div class="nav"><button class="btn" data-week="-7" aria-label="Week before">&lsaquo;</button><button class="btn" data-week="7" aria-label="Next week">&rsaquo;</button></div></div>
  <div class="grid"><span></span>${days.map((d, i) => `<button class="dh" data-day="${d}" aria-pressed="${d === sel}" aria-label="${DAYS[i]} ${dayMonth(d)}">${SH[i]}<b>${P.fromISO(d).getDate()}</b></button>`).join('')}<div class="hours">${marks.join('')}</div>${cols}</div>
  <div class="key">${[['gym', 'Workout'], ['run', 'Run'], ['cook', 'Cooking'], ['study', 'Italian'], ['work', 'Work'], ...(events().length ? [['cal', 'Calendar']] : [])].map(([c, t]) => `<span><i style="--c:var(--${c})"></i>${t}</span>`).join('')}</div>
  <div class="head" style="margin-top:26px" id="picked"><div><h2 style="margin:0">${dayName(sel)}</h2><p class="sub">${workLine(sel)}${S.once[sel] ? ', just this once' : ''}</p>${allDay(sel)}</div>${sel >= today ? `<button class="btn" data-hours="${sel}">Change hours</button>` : ''}</div>
  ${noRoom(items, sel)}<div style="margin-top:12px">${[...timed(sel).map((e) => ({ at: e.from, h: `<div class="row" style="--c:var(--cal)"><span class="bar"></span><div><b>${hm(e.from)} ${esc(e.title)}</b><small>Until ${hm(e.to % 1440)}. From Google Calendar.</small></div></div>` })), ...list.filter((t) => t.start !== null).map((t) => ({ at: t.start, h: `<div class="row" style="--c:var(--${t.type})"><span class="bar"></span><div><b>${hm(t.start)} ${esc(t.title)}</b><small>${t.done ? 'Done' : esc(t.why)}</small></div>${t.done ? '' : `<button class="btn" data-move="${esc(t.key)}">Move</button>`}</div>` }))].sort((a, b) => a.at - b.at).map((x) => x.h).join('') || '<p class="sub">Nothing planned.</p>'}</div>`;
}

const LOOKS = [['deepsea', 'Deep Sea'], ['day', 'Clear day'], ['garden', 'Garden'], ['night', 'Night'], ['sunset', 'Sunset'], ['trophy', 'Trophy Room']];
function calendarPart() {
  const c = S.cal, on = connected();
  const switches = `<div class="set"><div class="r"><label for="c-on">Plan around my appointments</label><input id="c-on" type="checkbox" data-cal="on" ${c.on ? 'checked' : ''}></div><div class="r"><label for="c-out">Show my plan in Google Calendar</label><input id="c-out" type="checkbox" data-cal="out" ${c.out ? 'checked' : ''}></div></div><p class="sub">The plan goes into its own calendar called Week. Move things here, not in Google Calendar. Your other calendars are only read.</p>`;
  const msg = `<p class="sub" role="status">${esc(calMsg || (on && !DEMO && c.at ? `Last checked ${dayName(P.toISO(new Date(c.at)), true)} at ${hm(new Date(c.at).getHours() * 60 + new Date(c.at).getMinutes())}.` : ''))}</p>`;
  if (on) return `${switches}${DEMO ? '' : `${msg}<div class="two"><button class="btn" data-calnow ${calBusy ? 'disabled' : ''}>Check now</button><button class="btn" data-caloff>Disconnect</button></div>`}`;
  return `<p class="sub">Not connected. It takes about ten minutes, once. Do steps 1 to 5 on a computer, with this page open there too: ivankb126-wq.github.io/week</p>
  <details><summary>How to connect</summary><ol><li>Open <b>script.google.com</b>, sign in and make a new project.</li><li>On this page, press <b>Copy the script</b> below. Paste it there in place of what you see, and save.</li><li>Choose <b>setup</b> at the top and press <b>Run</b>. Google asks for permission to your calendar, and warns that the script is not checked by Google. It is your own copy.</li><li>Copy the key that appears in the log at the bottom.</li><li>Press <b>Deploy</b>, <b>New deployment</b>, type <b>Web app</b>. Execute as: <b>Me</b>. Who has access: <b>Anyone</b>. Copy the web app address.</li><li>On your phone, paste both into the boxes below. Keep the key to yourself: with the address and the key, someone could see your calendar.</li></ol><button class="btn" data-script>Copy the script</button></details>
  <div class="field"><label for="c-url">Web app address</label><input id="c-url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://script.google.com/macros/s/.../exec"></div><div class="field"><label for="c-key">Key</label><input id="c-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></div>${msg}<button class="btn main wide" data-calon ${calBusy ? 'disabled' : ''}>Connect</button>`;
}
function settingsView() {
  const num = (k, l, min, max) => `<div class="r"><label for="n-${k}">${l}</label><input id="n-${k}" type="number" inputmode="numeric" min="${min}" max="${max}" step="5" value="${S[k]}" data-num="${k}"><span>min</span></div>`;
  return `<h1>Settings</h1><h2>Work hours, every week</h2><div class="set">${S.work.map((w, d) => `<div class="r"><label class="d"><input type="checkbox" data-won="${d}" ${w.on ? 'checked' : ''}>${SH[d]}</label>${w.on ? `<input type="time" aria-label="${DAYS[d]} start" value="${hm(w.from)}" data-wt="${d}:from"><span>to</span><input type="time" aria-label="${DAYS[d]} end" value="${hm(w.to)}" data-wt="${d}:to">` : '<span class="off">Free</span>'}</div>`).join('')}</div>
  <button class="btn wide" style="margin-top:10px" data-copy>Use Monday's hours on every work day</button>
  <h2>Your day</h2><div class="set"><div class="r"><label for="wake">Wake up</label><input id="wake" type="time" value="${hm(S.wake)}" data-t="wake"></div><div class="r"><label for="bed">Go to bed</label><input id="bed" type="time" value="${hm(S.bed)}" data-t="bed"></div>${num('travel', 'Trip to work (0 = from home)', 0, 120)}</div>
  <h2>How long things take</h2><div class="set">${num('gymLen', 'Gym, with travel and shower', 30, 180)}${num('homeLen', 'Workout at home, with shower', 15, 120)}${num('runLen', 'Run, with shower', 20, 120)}${num('studyLen', 'Italian lesson', 5, 90)}</div>
  <h2>Italian days</h2><div class="days">${SH.map((n, d) => `<button data-study="${d}" aria-pressed="${!!S.studyDays[d]}">${n}</button>`).join('')}</div>
  <h2>Google Calendar</h2>${calendarPart()}
  <h2>Colours</h2><div class="looks">${LOOKS.map(([k, n]) => `<button class="look" data-look="${k}" data-setlook="${k}" aria-pressed="${k === S.look}">${n}<span>${['main', 'gym', 'run', 'cook', 'study'].map((c) => `<i style="background:var(--${c})"></i>`).join('')}</span></button>`).join('')}</div>
  <h2>Your apps</h2><div class="set src">${['Rep Coach', 'Pantry Planner', 'Trophy Room'].map((a) => `<div class="r"><span><b>${a}</b><small>${{ ready: 'Its data is here', empty: 'No data in this icon yet', error: 'Could not be read just now' }[src.state[a]] || 'Looking...'}</small></span></div>`).join('')}<div class="r"><span><b>Italian app</b><small>Not built yet, so a plain reminder for now</small></span></div></div>${S.started && !DEMO ? '<button class="btn wide" style="margin-top:10px" data-startagain>Show how to bring data over</button>' : ''}`;
}

function draw(top) {
  const y = scrollY;
  document.documentElement.dataset.look = S.look;
  $('#screen').innerHTML = `${DEMO ? '<div class="sample">Sample data, to try the page. Nothing is connected.</div>' : ''}${{ today: todayView, week: weekView, settings: settingsView }[tab]()}`;
  $('#tabs').innerHTML = [['today', 'Today'], ['week', 'Week'], ['settings', 'Settings']].map(([k, n]) => `<button role="tab" aria-selected="${k === tab}" data-tab="${k}">${n}</button>`).join('');
  scrollTo(0, top ? 0 : y);
}
function changed(top) { save(); if (!canSave) tab = 'today'; draw(top); queueSend(); }
function toast(m, canUndo) {
  clearTimeout(toastTimer);
  $('#toast').innerHTML = `<div class="toast"><span>${esc(m)}</span>${canUndo ? '<button data-undo>Undo</button>' : ''}</div>`;
  toastTimer = setTimeout(() => { $('#toast').innerHTML = ''; }, 6000);
}
const keep = () => { undo = copy({ once: S.once, moved: S.moved, skip: S.skip, done: S.done, work: S.work }); };
const close = () => { $('#over').innerHTML = ''; };
const sheet = (h, name) => { $('#over').innerHTML = `<div class="veil"><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(name)}">${h}</div></div>`; $('.sheet button')?.focus({ preventScroll: true }); };

function moveSheet(key) {
  const t = find(key); if (!t) return;
  const o = P.options(data(), S, t, today, nowMin()), k = esc(key);
  const dates = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  sheet(`<h2>Move: ${esc(t.title)}</h2><p class="sub">${t.start === null ? `No time found on ${DAYS[P.weekday(t.date)]}` : `Now ${dayName(t.date, true)} at ${hm(t.start)}`}. It takes ${len(t.dur)}.</p>
  <div class="opts">${o.map((x) => `<button class="opt" data-to="${k}" data-date="${x.date}" data-start="${x.start}"><b>${dayName(x.date)} at ${hm(x.start)}</b><small>${esc(x.why)}</small></button>`).join('') || '<p>No free time in the coming week.</p>'}</div>
  <b>Or pick your own time</b><div class="own"><select id="od" aria-label="Day">${dates.map((d) => `<option value="${d}" ${d === (t.date < today ? today : t.date) ? 'selected' : ''}>${dayName(d)} ${P.fromISO(d).getDate()}</option>`).join('')}</select><input id="ot" type="time" aria-label="Time" value="${hm(t.start ?? 1080)}"><button class="btn main" data-own="${k}">Set</button></div><p id="oe" class="sub" role="status"></p>
  <div class="two"><button class="btn" data-skip="${k}">Leave it out</button><button class="btn" data-close>Cancel</button></div>${t.own ? `<div class="two"><button class="btn" data-back="${k}">Back to the suggested time</button></div>` : ''}`, 'Move');
}
function hoursSheet(d) {
  const w = S.once[d] || S.work[P.weekday(d)];
  sheet(`<h2>${dayName(d)}, just this once</h2><p class="sub">Your usual hours stay the same for other weeks.</p><div class="set" style="margin-top:14px"><div class="r"><label class="d"><input id="hon" type="checkbox" ${w.on ? 'checked' : ''}>I work this day</label></div><div class="r"><label for="hf">From</label><input id="hf" type="time" value="${hm(w.from)}"></div><div class="r"><label for="ht">To</label><input id="ht" type="time" value="${hm(w.to)}"></div></div><p id="he" class="sub" role="status"></p>
  <button class="btn main wide" style="margin-top:14px" data-hset="${d}">Plan again</button><div class="two">${S.once[d] ? `<button class="btn" data-hback="${d}">Back to usual hours</button>` : ''}<button class="btn" data-close>Cancel</button></div>`, 'Hours');
}
function place(key, date, start) {
  const t = find(key); if (!t) return close();
  keep(); S.moved[key] = { date, start }; delete S.skip[key]; close(); sel = date; monday = P.mondayOf(date); changed();
  const n = find(key), other = date !== t.planned && t.type !== 'cook' && t.type !== 'study';
  toast(`Moved to ${dayName(date, true)} at ${hm(start)}.${n && n.clash ? ' It overlaps with work, sleep or your calendar.' : ''}${other ? ' Rep Coach still shows it on its old day.' : ''}`, true);
}

// ---------- Google Calendar ----------
let sendTimer, sending = false, again = false;
const errorText = (e) => (e instanceof Error ? e.message : 'Something went wrong.');
function toSend() {
  const out = [], titles = { gym: (t) => t.title, run: () => 'Easy run', cook: (t) => t.title, study: () => 'Italian' };
  const last = addDays(today, 14);
  if (S.cal.out) for (const m of [0, 7, 14]) for (const t of plan(addDays(P.mondayOf(today), m)).items) if (t.start !== null && t.date >= today && t.date < last) out.push({ id: t.key, title: titles[t.type](t), date: t.date, start: t.start, dur: t.dur });
  return out;
}
async function pull() {
  const conn = { url: S.cal.url, key: S.cal.key };
  const list = await Cal.read(conn, addDays(P.mondayOf(today), -7), addDays(P.mondayOf(today), 28));
  if (S.cal.url !== conn.url || S.cal.key !== conn.key) return; // disconnected meanwhile
  S.cal.events = list; S.cal.at = Date.now(); save();
}
function queueSend() { if (DEMO || !connected() || !loaded) return; clearTimeout(sendTimer); sendTimer = setTimeout(push, 2500); }
async function push() {
  if (sending) { again = true; return; }
  if (Object.values(src.state).includes('error')) return; // an app could not be read: keep what Google has
  const items = toSend(), sum = JSON.stringify([today, items]);
  if (sum === S.cal.sent || !navigator.onLine) return;
  sending = true;
  try { await Cal.send({ url: S.cal.url, key: S.cal.key }, today, addDays(today, 14), items); if (connected()) { S.cal.sent = sum; calMsg = ''; save(); } } catch (e) { calMsg = `The plan did not reach Google Calendar. ${errorText(e)}`; if (tab === 'settings' && !typing()) draw(); }
  sending = false;
  if (again) { again = false; queueSend(); }
}
const typing = () => /^(INPUT|SELECT)$/.test(document.activeElement?.tagName) && document.activeElement.type !== 'checkbox';
async function syncNow() {
  if (DEMO || !connected() || calBusy || !navigator.onLine) return;
  calBusy = true;
  try { await pull(); calMsg = ''; } catch (e) { calMsg = `Using the appointments from last time. ${errorText(e)}`; }
  calBusy = false;
  if (!typing() && !$('.sheet')) draw();
  queueSend();
}
async function connect() {
  const url = $('#c-url').value.trim(), key = $('#c-key').value.trim();
  if (!Cal.ADDRESS.test(url)) { calMsg = 'The address should start with https://script.google.com/macros/s/ and end with /exec.'; return showCalMsg(); }
  if (!key) { calMsg = 'Paste the key too.'; return showCalMsg(); }
  calBusy = true; calMsg = 'Connecting...'; showCalMsg();
  const old = copy(S.cal);
  S.cal = { ...S.cal, url, key, sent: '' };
  try { await pull(); calMsg = 'Connected.'; save(); calBusy = false; draw(); queueSend(); } catch (e) { S.cal = old; calBusy = false; calMsg = errorText(e); showCalMsg(); }
}
/** Shows the message without redrawing, so what was typed stays. */
function showCalMsg() { const p = document.querySelector('#c-key')?.closest('.field').nextElementSibling; if (p) p.textContent = calMsg; const b = $('[data-calon]'); if (b) b.disabled = calBusy; }

// ---------- Taps ----------
document.addEventListener('click', async (e) => {
  if (e.target.classList.contains('veil')) return close();
  const a = e.target.closest('a[data-go]');
  if (a) { if (DEMO) { e.preventDefault(); toast('In the real page this opens the app.'); } else { try { sessionStorage.setItem('from-week', '1'); } catch { /* no button then */ } } return; }
  const b = e.target.closest('button'); if (!b) return; const D = b.dataset;
  if (D.setlook) { S.look = D.setlook; save(); draw(); }
  else if (D.tab) { tab = D.tab; if (tab !== 'week') { sel = today; monday = P.mondayOf(today); } draw(true); }
  else if (D.day) { sel = D.day; draw(); }
  else if (D.week) { monday = addDays(monday, +D.week); sel = monday === P.mondayOf(today) ? today : monday; draw(); }
  else if (D.pick) { const t = find(D.pick); if (!t) return; sel = t.date; draw(); if (!t.done) moveSheet(D.pick); }
  else if (D.move) moveSheet(D.move);
  else if (D.done) { const t = find(D.done); if (!t) return; keep(); S.done[t.key] = !t.done; changed(); toast(t.done ? 'Marked as not done.' : 'Marked as done.', true); }
  else if (D.to) place(D.to, D.date, +D.start);
  else if (D.own) {
    const x = mins($('#ot').value), d = $('#od').value, t = find(D.own);
    if (x === null) $('#oe').textContent = 'Pick a time first.';
    else if (t && x + t.dur > 1440) $('#oe').textContent = 'That runs past midnight. Pick an earlier time.';
    else place(D.own, d, x);
  }
  else if (D.skip) { keep(); S.skip[D.skip] = true; close(); changed(); toast('Left out this time.', true); }
  else if (D.back) { keep(); delete S.moved[D.back]; close(); changed(); toast('Back to the suggested time.', true); }
  else if (D.hours) hoursSheet(D.hours);
  else if (D.hset) { const f = mins($('#hf').value), t = mins($('#ht').value); if (f === null || t === null || f === t) { $('#he').textContent = 'Set a start and an end time first.'; return; } keep(); S.once[D.hset] = { on: $('#hon').checked, from: f, to: t }; close(); changed(); toast('Planned again around the new hours.', true); }
  else if (D.hback) { keep(); delete S.once[D.hback]; close(); changed(); toast('Back to usual hours.', true); }
  else if ('copy' in D) { keep(); const m = S.work[0]; S.work = S.work.map((w) => ({ ...w, from: m.from, to: m.to })); changed(); toast('Hours copied.', true); }
  else if (D.study) { S.studyDays[D.study] = S.studyDays[D.study] ? 0 : 1; changed(); }
  else if ('undo' in D) { if (undo) Object.assign(S, undo); undo = null; $('#toast').innerHTML = ''; changed(); }
  else if ('close' in D) close();
  else if ('started' in D) { S.started = true; save(); draw(true); }
  else if ('startagain' in D) { S.started = false; tab = 'today'; save(); draw(true); }
  else if ('script' in D) { try { await navigator.clipboard.writeText(await (await fetch('google-script.txt')).text()); toast('Script copied.'); } catch { toast('Could not copy. Try again with internet.'); } }
  else if ('calon' in D) connect();
  else if ('calnow' in D) { calMsg = 'Checking...'; b.disabled = true; S.cal.sent = ''; await syncNow(); }
  else if ('caloff' in D) { S.cal = { ...fresh().cal }; calMsg = 'Disconnected. The Week calendar stays in Google Calendar until you delete it there.'; save(); draw(); }
});
document.addEventListener('change', (e) => {
  const D = e.target.dataset, v = e.target.value;
  if (D.cal) S.cal[D.cal] = e.target.checked;
  else if (D.won) S.work[D.won].on = e.target.checked;
  else if (D.wt) { const [d, k] = D.wt.split(':'), m = mins(v), w = S.work[d]; if (m !== null) { if (m === w[k === 'from' ? 'to' : 'from']) toast('Start and end cannot be the same.'); else w[k] = m; } }
  else if (D.t) { const m = mins(v); if (m !== null) { if (D.t === 'bed' ? m <= S.wake : m >= S.bed) toast(D.t === 'bed' ? 'Bedtime has to be later than waking up, and before midnight.' : 'Waking up has to be earlier than bedtime.'); else S[D.t] = m; } }
  else if (D.num) { const n = Math.round(+v); if (v !== '' && n >= +e.target.min && n <= +e.target.max) S[D.num] = n; else toast(`Between ${e.target.min} and ${e.target.max} minutes.`); }
  else return;
  changed();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

// ---------- Start, and again whenever the page comes back ----------
let last = 0;
async function refresh() {
  if (Date.now() - last < 1500) return; last = Date.now();
  const d = P.toISO(new Date());
  if (d !== today) { const cur = monday === P.mondayOf(today); today = d; if (cur) { monday = P.mondayOf(d); sel = d; } }
  try { src = DEMO ? Sources.demo(today) : await Sources.load(); loaded = true; } catch { loaded = true; }
  if (!typing() && !$('.sheet')) draw();
  syncNow();
}
tidy(); draw(true); refresh();
addEventListener('pageshow', (e) => { if (e.persisted) refresh(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
setInterval(() => { if (!document.hidden && tab === 'today' && !$('.sheet')) draw(); }, 60000);
if (!DEMO && 'serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
