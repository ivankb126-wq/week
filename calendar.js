// Talks to Ivan's own small Google script (google-script.txt). The address and the key stay on this phone.
(function (root) {
  'use strict';
  const ADDRESS = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
  async function call(conn, body) {
    let r;
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 25000);
    try {
      // text/plain, so the browser sends it straight away; Google's script answers only simple requests.
      r = await fetch(conn.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: conn.key, ...body }), credentials: 'omit', signal: stop.signal });
    } catch { throw new Error('No answer from Google. Check your internet connection and the script address.'); } finally { clearTimeout(timer); }
    let d;
    try { d = await r.json(); } catch { throw new Error('Google sent something else than expected. Check that the script is shared with "Anyone".'); }
    if (!d || d.ok !== true) throw new Error(d && d.error === 'key' ? 'The key is not right.' : 'The script had a problem. Try again later.');
    return d;
  }
  const clean = (list) => (Array.isArray(list) ? list : []).filter((e) => e && (e.allDay ? /^\d{4}-\d\d-\d\d$/.test(e.date) && /^\d{4}-\d\d-\d\d$/.test(e.endDate) : Number.isFinite(e.start) && e.end >= e.start))
    .slice(0, 400).map((e) => ({ title: String(e.title || 'Busy').slice(0, 80), ...(e.allDay ? { allDay: true, date: e.date, endDate: e.endDate } : { start: e.start, end: e.end }) }));
  root.Cal = {
    ADDRESS,
    read: async (conn, from, to) => clean((await call(conn, { action: 'read', from, to })).events),
    send: (conn, from, to, items) => call(conn, { action: 'sync', from, to, items }),
  };
})(window);
