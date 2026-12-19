// Abhinandanam booking admin. Plain JS, no build step. Talks to /api/admin/* (behind Cloudflare Access).
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const view = $('#view');
  const dlg = $('#dlg');
  const dlgForm = $('#dlgForm');

  // ── helpers ────────────────────────────────────────────────────────────────
  let toastTimer;
  const toast = (msg, err) => {
    const t = $('#toast');
    t.textContent = msg;
    t.className = err ? 'err' : '';
    t.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.style.display = 'none'), err ? 6000 : 3000);
  };
  async function api(path, opts = {}) {
    const res = await fetch('/api/admin/' + path, { credentials: 'same-origin', ...opts, headers: { 'content-type': 'application/json', ...(opts.headers || {}) } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || 'HTTP ' + res.status);
    return body;
  }
  const send = (path, method, body) => api(path, { method, body: JSON.stringify(body) });

  const DAY = 86400000;
  const todayIST = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  const nightsBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const wday = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
  const fmt = (d) => (d ? `${WD[wday(d)]} ${+d.slice(8, 10)} ${MO[+d.slice(5, 7) - 1]}` : '');
  const fmtY = (d) => (d ? `${+d.slice(8, 10)} ${MO[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : '');
  const rs = (n) => (n === null || n === undefined || n === '' ? '—' : '₹' + Number(n).toLocaleString('en-IN'));
  const ago = (iso) => {
    const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
    return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
  };
  const SOURCE = { website: 'Website', phone: 'Phone', 'walk-in': 'Walk-in', whatsapp: 'WhatsApp', email: 'Email' };
  const srcName = (s) => SOURCE[s] || state.channels.find((c) => c.code === s)?.name || s;
  const STATUS = { held: 'Held', confirmed: 'Confirmed', 'checked-in': 'Checked in', 'checked-out': 'Checked out', cancelled: 'Cancelled', 'no-show': 'No-show' };
  const PAY = { pending: 'Awaiting payment', paid: 'Paid', refunded: 'Refunded', partly_refunded: 'Partly refunded', failed: 'Not paid' };
  const chip = (s) => `<span class="chip ${esc(s)}">${esc(STATUS[s] || s)}</span>`;
  const sw = (checked, disabled, attrs, label) =>
    `<label class="switch"><input type="checkbox" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} ${attrs} aria-label="${esc(label)}"><span class="track"></span></label>`;
  const val = (form, name) => form.elements[name]?.value?.trim() ?? '';
  const intOrNull = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

  function openDialog(html, onSubmit) {
    dlgForm.innerHTML = html;
    dlgForm.onsubmit = async (e) => {
      const btn = e.submitter;
      if (btn?.value === 'cancel') return; // closes
      e.preventDefault();
      if (!onSubmit) return dlg.close();
      try {
        btn && (btn.disabled = true);
        const keep = await onSubmit(btn?.value, dlgForm);
        if (keep !== true) dlg.close();
      } catch (err) {
        toast(err.message, true);
      } finally {
        btn && (btn.disabled = false);
      }
    };
    dlg.showModal();
    dlgForm.querySelector('[autofocus]')?.focus();
  }
  const dlgHead = (title, sub = '') => `<div class="dlg-head"><div><h3>${title}</h3>${sub ? `<div class="muted">${sub}</div>` : ''}</div><button class="btn small" value="cancel" formnovalidate aria-label="Close">✕</button></div>`;

  // ── state ──────────────────────────────────────────────────────────────────
  const state = {
    me: null,
    hotels: [],
    channels: [],
    hotel: localStorage.getItem('abh.hotel') || '',
    tab: location.hash.slice(1) || 'today',
    bookings: { q: '', from: todayIST(), to: addDays(todayIST(), 30), status: 'active', source: '' },
    cal: { from: todayIST(), days: 14 },
  };
  const curHotel = () => state.hotels.find((h) => h.slug === state.hotel);
  const rooms = (slug = state.hotel) => state.hotels.find((h) => h.slug === slug)?.rooms ?? [];
  const canManage = () => !!curHotel()?.can_manage;

  async function loadBase() {
    const [{ hotels, payments_ready }, ch] = await Promise.all([api('hotels'), api('channels').catch(() => ({ channels: [] }))]);
    state.hotels = hotels;
    state.paymentsReady = payments_ready;
    state.channels = ch.channels;
    state.channelInfo = ch;
    if (!hotels.some((h) => h.slug === state.hotel)) state.hotel = hotels[0]?.slug ?? '';
    $('#hotelPick').innerHTML = hotels.map((h) => `<option value="${esc(h.slug)}" ${h.slug === state.hotel ? 'selected' : ''}>${esc(h.name)}</option>`).join('');
    $('#hotelPick').disabled = hotels.length < 2;
  }

  // ── tabs ───────────────────────────────────────────────────────────────────
  const TABS = { today: renderToday, bookings: renderBookings, calendar: renderCalendar, rooms: renderRooms, partners: renderPartners, log: renderLog };
  async function show(tab = state.tab) {
    if (!TABS[tab]) tab = 'today';
    state.tab = tab;
    history.replaceState(null, '', '#' + tab);
    $$('.tabs [role=tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    try {
      await TABS[tab]();
    } catch (e) {
      view.innerHTML = `<div class="card alert">${esc(e.message)}</div>`;
    }
    refreshBadge();
  }
  $('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) show(b.dataset.tab);
  });
  window.addEventListener('hashchange', () => state.me && show(location.hash.slice(1)));
  $('#hotelPick').addEventListener('change', (e) => {
    state.hotel = e.target.value;
    localStorage.setItem('abh.hotel', state.hotel);
    show();
  });
  async function refreshBadge() {
    try {
      const t = await api('today?hotel=' + encodeURIComponent(state.hotel));
      const n = t.sync_todo + t.needs_review + t.sync_failed;
      const b = $('#partnerBadge');
      b.hidden = !n;
      b.textContent = n;
    } catch {}
  }

  // ── Today ──────────────────────────────────────────────────────────────────
  async function renderToday() {
    const t = await api('today?hotel=' + encodeURIComponent(state.hotel));
    const late = t.oldest_todo && Date.now() - Date.parse(t.oldest_todo) > 15 * 60000;
    const row = (b, actions) => `<tr class="click" data-ref="${esc(b.ref)}">
        <td><b>${esc(b.guest_name)}</b><div class="muted">${esc(b.ref)}${b.ota_ref ? ' · ' + esc(b.ota_ref) : ''}</div></td>
        <td>${esc(b.room_name)} × ${b.rooms}</td>
        <td class="hide-sm">${nightsBetween(b.check_in, b.check_out)} night(s) · ${b.adults + b.children} guest(s)</td>
        <td class="hide-sm">${esc(srcName(b.source))}</td>
        <td class="hide-sm">${b.guest_phone ? `<a href="tel:${esc(b.guest_phone)}">${esc(b.guest_phone)}</a>` : ''}</td>
        <td>${chip(b.status)}</td><td class="num">${actions(b)}</td></tr>`;
    const act = (ref, status, label, cls = '') => `<button class="btn small ${cls}" data-act="${status}" data-ref="${esc(ref)}" type="button">${label}</button>`;
    view.innerHTML = `
      <div class="row spread"><h2>Today · ${fmtY(t.today)}</h2><button class="btn primary" id="newBooking" type="button">+ New booking</button></div>
      ${t.overbooked.length ? `<div class="card alert"><h3>Overbooked: more rooms sold than exist</h3>
        <p>Partners booked after the room was already full. Move a guest (upgrade or sister hotel), then cancel or change one booking.</p>
        <ul class="lines">${t.overbooked.map((b) => `<li><a href="#" data-open="${esc(b.ref)}">${esc(b.ref)}</a> · ${esc(srcName(b.source))} ${esc(b.ota_ref || '')} · ${esc(b.guest_name)} · ${esc(b.room_name)} · ${fmt(b.check_in)} → ${fmt(b.check_out)}</li>`).join('')}</ul></div>` : ''}
      ${t.sync_todo ? `<div class="card alert ${late ? '' : 'amber'}"><b>${t.sync_todo} partner update${t.sync_todo > 1 ? 's' : ''} to do</b>${late ? ` · waiting since ${ago(t.oldest_todo)}` : ''}. MakeMyTrip &amp; co. may sell rooms we no longer have. <a href="#partners" data-goto="partners">Open the to-do list →</a></div>` : ''}
      ${t.sync_failed ? `<div class="card alert"><b>${t.sync_failed} automatic partner update(s) failed.</b> <a href="#partners" data-goto="partners">See why →</a></div>` : ''}
      ${t.needs_review ? `<div class="card alert amber"><b>${t.needs_review} partner email(s) need a look</b>: we couldn't read them with confidence. <a href="#partners" data-goto="partners">Review →</a></div>` : ''}
      <div class="stats">
        <div class="stat"><b>${t.in_house.rooms}</b><span>rooms occupied tonight</span></div>
        <div class="stat"><b>${t.arrivals.length}</b><span>arrivals</span></div>
        <div class="stat"><b>${t.departures.length}</b><span>departures</span></div>
        <div class="stat ${t.sync_todo ? 'warn' : ''}"><b>${t.sync_todo}</b><span>partner updates to do</span></div>
      </div>
      <h2>Arrivals</h2>
      <div class="card flush">${t.arrivals.length ? `<table><tbody>${t.arrivals.map((b) => row(b, (x) => x.status === 'confirmed' ? act(x.ref, 'checked-in', 'Check in') + ' ' + act(x.ref, 'no-show', 'No-show', 'danger') : '')).join('')}</tbody></table>` : '<p class="empty">No arrivals today.</p>'}</div>
      <h2>Departures</h2>
      <div class="card flush">${t.departures.length ? `<table><tbody>${t.departures.map((b) => row(b, (x) => (x.status === 'checked-in' ? act(x.ref, 'checked-out', 'Check out') : ''))).join('')}</tbody></table>` : '<p class="empty">No departures today.</p>'}</div>`;
    $('#newBooking').onclick = () => newBookingDialog();
  }

  view.addEventListener('click', async (e) => {
    const go = e.target.closest('[data-goto]');
    if (go) {
      e.preventDefault();
      return show(go.dataset.goto);
    }
    const op = e.target.closest('[data-open]');
    if (op) {
      e.preventDefault();
      return openBooking(op.dataset.open);
    }
    const a = e.target.closest('[data-act]');
    if (a) {
      e.stopPropagation();
      const label = a.textContent.trim();
      if (a.dataset.act === 'no-show' && !confirm('Mark as no-show? The rest of the stay is released for sale.')) return;
      try {
        await send('bookings/' + a.dataset.ref, 'PATCH', { status: a.dataset.act });
        toast(label + ': done');
        show();
      } catch (err) {
        toast(err.message, true);
      }
      return;
    }
    const tr = e.target.closest('tr[data-ref]');
    if (tr && !e.target.closest('a')) openBooking(tr.dataset.ref);
  });

  // ── Bookings ───────────────────────────────────────────────────────────────
  async function renderBookings() {
    const f = state.bookings;
    const qs = new URLSearchParams({ hotel: state.hotel, status: f.status, source: f.source, from: f.from, to: f.to, q: f.q });
    const { bookings } = await api('bookings?' + qs);
    const sources = [...Object.keys(SOURCE), ...state.channels.map((c) => c.code)];
    view.innerHTML = `
      <div class="row spread"><h2>Bookings</h2><button class="btn primary" id="newBooking" type="button">+ New booking</button></div>
      <form class="card row" id="bf">
        <label class="f">Search<input type="search" name="q" value="${esc(f.q)}" placeholder="Name, phone, code"></label>
        <label class="f">Stays from<input type="date" name="from" value="${esc(f.from)}"></label>
        <label class="f">to<input type="date" name="to" value="${esc(f.to)}"></label>
        <label class="f">Status<select name="status">${[['active', 'Active'], ['', 'All'], ['confirmed', 'Confirmed'], ['checked-in', 'Checked in'], ['checked-out', 'Checked out'], ['cancelled', 'Cancelled'], ['no-show', 'No-show']].map(([v, l]) => `<option value="${v}" ${f.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="f">Source<select name="source"><option value="">All</option>${sources.map((s) => `<option value="${esc(s)}" ${f.source === s ? 'selected' : ''}>${esc(srcName(s))}</option>`).join('')}</select></label>
        <button class="btn" type="submit">Show</button>
      </form>
      <div class="card flush">${bookings.length ? `<table><thead><tr><th>Guest</th><th>Room</th><th>Stay</th><th class="hide-sm">Source</th><th class="num hide-sm">Amount</th><th>Status</th></tr></thead><tbody>
        ${bookings.map((b) => `<tr class="click" data-ref="${esc(b.ref)}">
          <td><b>${esc(b.guest_name)}</b><div class="muted">${esc(b.ref)}${b.guest_phone ? ' · ' + esc(b.guest_phone) : ''}</div></td>
          <td>${esc(b.room_name)} × ${b.rooms}</td>
          <td>${fmt(b.check_in)} → ${fmt(b.check_out)}<div class="muted">${nightsBetween(b.check_in, b.check_out)} night(s)</div></td>
          <td class="hide-sm">${esc(srcName(b.source))}${b.ota_ref ? `<div class="muted">${esc(b.ota_ref)}</div>` : ''}</td>
          <td class="num hide-sm">${rs(b.amount)}</td>
          <td>${chip(b.status)} ${b.overbooked ? '<span class="chip bad">Overbooked</span>' : ''}</td></tr>`).join('')}
      </tbody></table>` : '<p class="empty">No bookings match.</p>'}</div>
      <p class="muted">${bookings.length} booking(s)${bookings.length === 500 ? ' (first 500)' : ''}.</p>`;
    $('#bf').onsubmit = (e) => {
      e.preventDefault();
      const fm = e.target;
      Object.assign(state.bookings, { q: val(fm, 'q'), from: val(fm, 'from'), to: val(fm, 'to'), status: val(fm, 'status'), source: val(fm, 'source') });
      renderBookings().catch((err) => toast(err.message, true));
    };
    $('#newBooking').onclick = () => newBookingDialog();
  }

  const roomOptions = (slug, selected) => rooms(slug).map((r) => `<option value="${r.id}" ${r.id === selected ? 'selected' : ''}>${esc(r.name)} (${r.total_rooms} rooms)</option>`).join('');
  const stayFields = (b = {}) => `
    <label class="f">Room type<select name="room_type_id" required>${roomOptions(b.hotel_slug || state.hotel, b.room_type_id)}</select></label>
    <label class="f">Check-in<input type="date" name="check_in" value="${esc(b.check_in || todayIST())}" required></label>
    <label class="f">Check-out<input type="date" name="check_out" value="${esc(b.check_out || addDays(todayIST(), 1))}" required></label>
    <label class="f">Rooms<input type="number" name="rooms" min="1" max="20" value="${b.rooms || 1}" required></label>
    <label class="f">Adults<input type="number" name="adults" min="1" max="60" value="${b.adults || 2}" required></label>
    <label class="f">Children<input type="number" name="children" min="0" max="40" value="${b.children ?? 0}"></label>`;
  const guestFields = (b = {}) => `
    <label class="f">Guest name<input type="text" name="guest_name" value="${esc(b.guest_name)}" required maxlength="100" autofocus></label>
    <label class="f">Phone<input type="tel" name="guest_phone" value="${esc(b.guest_phone)}"></label>
    <label class="f">Email<input type="email" name="guest_email" value="${esc(b.guest_email)}"></label>
    <label class="f">Amount (₹, incl. tax)<input type="number" name="amount" min="0" value="${b.amount ?? ''}" placeholder="website price"></label>`;
  const stayBody = (fm) => ({
    room_type_id: Number(val(fm, 'room_type_id')), check_in: val(fm, 'check_in'), check_out: val(fm, 'check_out'),
    rooms: Number(val(fm, 'rooms')), adults: Number(val(fm, 'adults')), children: Number(val(fm, 'children') || 0),
  });

  function newBookingDialog() {
    const h = curHotel();
    const chans = state.channels.filter((c) => c.mode !== 'off');
    openDialog(
      `${dlgHead('New booking', esc(h?.name))}
      <div class="grid2">
        <label class="f">Source<select name="source">${Object.entries(SOURCE).filter(([k]) => k !== 'website').map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}
          <optgroup label="Partner booking typed in by hand">${chans.map((c) => `<option value="${esc(c.code)}">${esc(c.name)}</option>`).join('')}</optgroup></select></label>
        <label class="f">Partner booking ID<input type="text" name="ota_ref" maxlength="60" placeholder="for MakeMyTrip etc."></label>
        ${stayFields()}${guestFields()}
      </div>
      <label class="f" style="margin-top:10px">Notes<textarea name="notes" maxlength="1000"></textarea></label>
      <label class="row" style="margin-top:8px"><input type="checkbox" name="force"> Allow overbooking (only if you have moved another guest)</label>
      <div class="dlg-foot"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Add booking</button></div>`,
      async (_, fm) => {
        const body = {
          hotel: state.hotel, source: val(fm, 'source'), ota_ref: val(fm, 'ota_ref') || null, ...stayBody(fm),
          guest_name: val(fm, 'guest_name'), guest_phone: val(fm, 'guest_phone'), guest_email: val(fm, 'guest_email'),
          amount: intOrNull(val(fm, 'amount')), notes: val(fm, 'notes'), force: fm.elements.force.checked,
        };
        const { booking } = await send('bookings', 'POST', body);
        toast(`Added ${booking.ref}${booking.overbooked ? ' (OVERBOOKED)' : ''}`);
        show();
      },
    );
  }

  async function openBooking(ref) {
    let d;
    try {
      d = await api('bookings/' + encodeURIComponent(ref));
    } catch (e) {
      return toast(e.message, true);
    }
    const b = d.booking;
    const active = ['held', 'confirmed', 'checked-in'].includes(b.status);
    const btn = (s, l, cls = '') => `<button class="btn ${cls}" value="status:${s}" formnovalidate>${l}</button>`;
    const statusBtns =
      b.status === 'confirmed' ? btn('checked-in', 'Check in') + btn('no-show', 'No-show', 'danger') + btn('cancelled', 'Cancel booking', 'danger')
      : b.status === 'checked-in' ? btn('checked-out', 'Check out')
      : ['cancelled', 'no-show'].includes(b.status) ? btn('confirmed', 'Reinstate')
      : '';
    const nightly = b.nightly ? JSON.parse(b.nightly) : null;
    openDialog(
      `${dlgHead(`${esc(b.guest_name)} · ${esc(b.ref)}`, `${chip(b.status)} ${b.overbooked ? '<span class="chip bad">Overbooked</span>' : ''} · ${esc(b.hotel_name)} · ${esc(srcName(b.source))}${b.ota_ref ? ' ' + esc(b.ota_ref) : ''} · added ${ago(b.created_at)} by ${esc(b.created_by || '')}`)}
      ${b.cancel_reason ? `<p class="muted">Reason: ${esc(b.cancel_reason)}</p>` : ''}
      ${b.payment_status !== 'none' ? `<p><b>Payment:</b> ${esc(PAY[b.payment_status] || b.payment_status)}${b.paid_amount ? ` · paid online ${rs(b.paid_amount)}` : ''}${b.refunded_amount ? ` · refunded ${rs(b.refunded_amount)}` : ''}${b.amount && b.paid_amount ? ` · due at hotel ${rs(Math.max(0, b.amount - b.paid_amount))}` : ''}${b.razorpay_payment_id ? ` <span class="muted">(${esc(b.razorpay_payment_id)})</span>` : ''}${b.status === 'held' && b.hold_expires_at ? ` · room held until ${esc(new Date(b.hold_expires_at).toLocaleTimeString('en-IN'))}` : ''}</p>` : ''}
      <div class="grid2">
        ${active ? stayFields(b) : `<p>${esc(b.room_name)} × ${b.rooms} · ${fmtY(b.check_in)} → ${fmtY(b.check_out)} · ${b.adults} adults, ${b.children} children</p>`}
        ${guestFields(b)}
        ${b.source !== 'website' && !SOURCE[b.source] ? `<label class="f">Partner booking ID<input type="text" name="ota_ref" value="${esc(b.ota_ref)}"></label>` : ''}
      </div>
      <label class="f" style="margin-top:10px">Notes<textarea name="notes" maxlength="1000">${esc(b.notes)}</textarea></label>
      ${active ? '<label class="row" style="margin-top:8px"><input type="checkbox" name="force"> Allow overbooking for this change</label>' : ''}
      ${nightly ? `<details style="margin-top:10px"><summary>Price per night (as quoted)</summary><ul class="lines">${nightly.map((n) => `<li>${fmt(n.night)}: ${rs(n.price)} × ${b.rooms}</li>`).join('')}</ul></details>` : ''}
      ${d.tasks.length ? `<details style="margin-top:8px"><summary>Partner updates (${d.tasks.filter((t) => t.status === 'pending' || t.status === 'failed').length} open)</summary><ul class="lines">${d.tasks.map((t) => `<li>${esc(t.channel_name)}: ${fmt(t.date_from)} – ${fmt(t.date_to)} · ${esc(t.status)}${t.done_by ? ' by ' + esc(t.done_by) : ''}</li>`).join('')}</ul></details>` : ''}
      ${d.log.length ? `<details style="margin-top:8px"><summary>History</summary><ul class="lines">${d.log.map((l) => `<li>${esc(new Date(l.at).toLocaleString('en-IN'))} · ${esc(l.actor)} · ${esc(l.action)}</li>`).join('')}</ul></details>` : ''}
      <div class="dlg-foot">${statusBtns}<span style="flex:1"></span><button class="btn" value="cancel" formnovalidate>Close</button><button class="btn primary" value="save">Save changes</button></div>`,
      async (action, fm) => {
        const force = fm.elements.force?.checked || false;
        if (action?.startsWith('status:')) {
          const status = action.slice(7);
          if ((status === 'cancelled' || status === 'no-show') && !confirm(`${status === 'cancelled' ? 'Cancel' : 'Mark no-show for'} ${b.ref}? The rooms go back on sale.`)) return true;
          let refund;
          const refundable = (b.paid_amount || 0) - (b.refunded_amount || 0);
          if ((status === 'cancelled' || status === 'no-show') && refundable > 0) {
            const ans = prompt(`Guest paid ${rs(refundable)} online. Refund how much? (0 = no refund)`, String(status === 'cancelled' ? refundable : 0));
            if (ans === null) return true;
            refund = Math.max(0, Math.min(refundable, Number(ans) || 0));
          }
          await send('bookings/' + b.ref, 'PATCH', { status, force, refund });
          toast(`${b.ref}: ${STATUS[status]}`);
          return show();
        }
        const body = {};
        const put = (k, v, old) => {
          if (v !== old && !(v === '' && (old === null || old === undefined))) body[k] = v === '' ? null : v;
        };
        if (active) {
          const s = stayBody(fm);
          for (const k of Object.keys(s)) put(k, s[k], b[k]);
        }
        put('guest_name', val(fm, 'guest_name'), b.guest_name);
        put('guest_phone', val(fm, 'guest_phone'), b.guest_phone);
        put('guest_email', val(fm, 'guest_email'), b.guest_email);
        put('amount', intOrNull(val(fm, 'amount')), b.amount);
        put('notes', val(fm, 'notes'), b.notes);
        if (fm.elements.ota_ref) put('ota_ref', val(fm, 'ota_ref'), b.ota_ref);
        if (!Object.keys(body).length) return toast('Nothing changed');
        await send('bookings/' + b.ref, 'PATCH', { ...body, force });
        toast('Saved');
        show();
      },
    );
  }

  // ── Rates & availability ───────────────────────────────────────────────────
  async function renderCalendar() {
    const c = state.cal;
    const d = await api(`calendar?hotel=${encodeURIComponent(state.hotel)}&from=${c.from}&days=${c.days}`);
    const today = todayIST();
    const th = d.days.map((n) => `<th class="${[5, 6].includes(wday(n)) ? 'wk' : ''} ${n === today ? 'today' : ''}">${WD[wday(n)]}<br><b>${+n.slice(8, 10)} ${MO[+n.slice(5, 7) - 1]}</b></th>`).join('');
    const body = d.rooms
      .map((r) => {
        const cells = (fn) => r.nights.map((n) => fn(n)).join('');
        const td = (n, cls, html, title) => `<td class="cell ${cls} ${[5, 6].includes(wday(n.night)) ? 'wk' : ''}" data-room="${r.id}" data-day="${n.night}" title="${esc(title)}">${html}</td>`;
        return `<tr class="room"><td colspan="${d.days.length + 1}">${esc(r.name)} <span class="lbl">· ${r.total_rooms} rooms · base ${rs(r.base_price)}${r.weekend_price ? ` / wknd ${rs(r.weekend_price)}` : ''}</span> ${r.on_website ? '<span class="chip on">On website</span>' : '<span class="chip off">Not on website</span>'}</td></tr>
          <tr><td class="lbl">Price per night</td>${cells((n) => td(n, n.price === null ? 'zero' : '', n.price === null ? '—' : n.price.toLocaleString('en-IN'), 'Website price incl. tax'))}</tr>
          <tr><td class="lbl">Website can sell</td>${cells((n) => n.closed ? td(n, 'closed', 'Closed', n.closed === 'all' ? 'Closed on website and partners' : 'Closed on website only') : td(n, (n.webLeft === 0 ? 'zero ' : '') + (n.sellableOverride ? 'ovr' : ''), n.webLeft, `Website sells until ${n.sellable} of ${n.total} rooms are taken${n.sellableOverride ? ' (set for this date)' : ''}`))}</tr>
          <tr><td class="lbl">Booked / rooms</td>${cells((n) => td(n, n.sold > n.total ? 'over' : '', `${n.sold}/${n.total}`, n.sold > n.total ? 'OVERBOOKED' : `${n.otaLeft} free for partners`))}</tr>`;
      })
      .join('');
    view.innerHTML = `
      <div class="row spread"><h2>Rates &amp; availability</h2>
        <div class="row">
          <button class="btn" data-cal="-1" type="button" aria-label="Earlier">←</button>
          <input type="date" id="calFrom" value="${c.from}" aria-label="Start date">
          <button class="btn" data-cal="1" type="button" aria-label="Later">→</button>
          <select id="calDays" aria-label="Days shown">${[7, 14, 31, 62].map((n) => `<option ${n === c.days ? 'selected' : ''} value="${n}">${n} days</option>`).join('')}</select>
          <button class="btn" data-cal="0" type="button">Today</button>
          ${d.can_manage ? '<button class="btn primary" id="bulk" type="button">Change prices / availability</button>' : ''}
        </div></div>
      <p class="muted">Click any day to change it. Prices are per room per night, including taxes. “Website can sell” keeps the held-back rooms for MakeMyTrip &amp; co.; underlined numbers were set for that date.</p>
      ${d.rooms.length ? `<div class="cal-wrap"><table class="cal"><thead><tr><th>Room type</th>${th}</tr></thead><tbody>${body}</tbody></table></div>` : '<p class="card empty">No room types for this hotel.</p>'}`;
    const go = (from) => {
      c.from = from;
      renderCalendar().catch((e) => toast(e.message, true));
    };
    $$('[data-cal]').forEach((b) => (b.onclick = () => go(b.dataset.cal === '0' ? today : addDays(c.from, Number(b.dataset.cal) * c.days))));
    $('#calFrom').onchange = (e) => e.target.value && go(e.target.value);
    $('#calDays').onchange = (e) => {
      c.days = Number(e.target.value);
      go(c.from);
    };
    if ($('#bulk')) $('#bulk').onclick = () => bulkDialog(d.rooms.map((r) => r.id), c.from, addDays(c.from, c.days - 1));
    $$('td.cell').forEach((td) => (td.onclick = () => (d.can_manage ? bulkDialog([Number(td.dataset.room)], td.dataset.day, td.dataset.day) : toast('View only for your role'))));
  }

  function bulkDialog(roomIds, from, to) {
    const rs_ = rooms();
    const radio = (name, v, l, checked) => `<label class="row"><input type="radio" name="${name}" value="${v}" ${checked ? 'checked' : ''}> ${l}</label>`;
    openDialog(
      `${dlgHead('Change prices &amp; availability', esc(curHotel()?.name))}
      <fieldset><legend>Room types</legend><div class="row">${rs_.map((r) => `<label class="row"><input type="checkbox" name="room" value="${r.id}" ${roomIds.includes(r.id) ? 'checked' : ''}> ${esc(r.name)}</label>`).join('')}</div></fieldset>
      <div class="row" style="margin:10px 0">
        <label class="f">From<input type="date" name="from" value="${from}" required></label>
        <label class="f">To (inclusive)<input type="date" name="to" value="${to}" required></label>
        <div class="f"><span class="f">Only on</span><div class="weekdays">${WD.map((w, i) => `<label><input type="checkbox" name="wd" value="${i}">${w}</label>`).join('')}</div></div>
      </div>
      <p class="muted" style="margin-top:-4px">Leave the weekdays empty for every day.</p>
      <div class="grid2" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr))">
        <fieldset><legend>Price</legend>
          ${radio('pmode', 'keep', 'Leave as is', true)}
          ${radio('pmode', 'set', 'Set price', false)}
          <div class="row" style="margin:4px 0 4px 22px"><label class="f">₹ per night<input type="number" name="price" min="0"></label><label class="f">Fri/Sat ₹ (optional)<input type="number" name="weekend_price" min="0"></label></div>
          ${radio('pmode', 'reset', 'Back to base price', false)}
        </fieldset>
        <fieldset><legend>Rooms for the website</legend>
          ${radio('smode', 'keep', 'Leave as is', true)}
          ${radio('smode', 'set', 'Website sells until this many are taken:', false)}
          <div style="margin:4px 0 4px 22px"><input type="number" name="sellable" min="0" max="500" aria-label="Rooms"></div>
          ${radio('smode', 'reset', 'Back to default (total − held back)', false)}
        </fieldset>
        <fieldset><legend>Open / close</legend>
          ${radio('cmode', 'keep', 'Leave as is', true)}
          ${radio('cmode', 'close', 'Close (stop sell)', false)}
          <div style="margin:4px 0 4px 22px"><label class="row"><input type="checkbox" name="all_channels" checked> Also close on MakeMyTrip &amp; partners</label>
          <input type="text" name="reason" placeholder="Reason (e.g. wedding block)" maxlength="200" style="width:100%;margin-top:4px"></div>
          ${radio('cmode', 'open', 'Reopen', false)}
        </fieldset>
      </div>
      <div class="dlg-foot"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Apply</button></div>`,
      async (_, fm) => {
        const body = {
          room_type_ids: $$('input[name=room]:checked', fm).map((i) => Number(i.value)),
          from: val(fm, 'from'), to: val(fm, 'to'),
          weekdays: $$('input[name=wd]:checked', fm).map((i) => Number(i.value)),
        };
        const pm = fm.elements.pmode.value;
        const sm = fm.elements.smode.value;
        const cm = fm.elements.cmode.value;
        if (pm === 'set') {
          if (val(fm, 'price') === '') throw new Error('Enter the price');
          body.price = Number(val(fm, 'price'));
          if (val(fm, 'weekend_price') !== '') body.weekend_price = Number(val(fm, 'weekend_price'));
        } else if (pm === 'reset') body.price = null;
        if (sm === 'set') {
          if (val(fm, 'sellable') === '') throw new Error('Enter the number of rooms');
          body.sellable = Number(val(fm, 'sellable'));
        } else if (sm === 'reset') body.sellable = null;
        if (cm !== 'keep') {
          body.close = cm === 'close';
          body.all_channels = fm.elements.all_channels.checked;
          body.reason = val(fm, 'reason');
        }
        if (pm === 'keep' && sm === 'keep' && cm === 'keep') throw new Error('Choose something to change');
        const r = await send('calendar', 'POST', body);
        toast(`Updated ${r.days} day(s) for ${r.rooms} room type(s)`);
        renderCalendar();
        refreshBadge();
      },
    );
    // typing a value picks its radio
    dlgForm.addEventListener('input', (e) => {
      const map = { price: 'pmode', weekend_price: 'pmode', sellable: 'smode', reason: 'cmode' };
      const m = map[e.target.name];
      if (m) dlgForm.elements[m].value = m === 'cmode' ? 'close' : 'set';
    });
  }

  // ── Rooms & hotels ─────────────────────────────────────────────────────────
  async function renderRooms() {
    await loadBase();
    const h = curHotel();
    if (!h) return (view.innerHTML = '<p class="card empty">No hotels for your account.</p>');
    const dis = !h.can_manage;
    const live = h.booking_enabled && h.rooms.some((r) => r.booking_enabled && r.total_rooms > r.web_buffer);
    const num = (r, f, label, min = 0, max = 500, w = 70) => `<input type="number" min="${min}" max="${max}" value="${r[f] ?? ''}" data-f="${f}" ${dis ? 'disabled' : ''} aria-label="${esc(label)}" style="width:${w}px">`;
    view.innerHTML = `
      <div class="card">
        <div class="row spread">
          <h2 style="margin:0">${esc(h.name)} <span class="chip ${live ? 'on' : 'off'}">${live ? 'Bookable on website' : 'Not bookable on website'}</span></h2>
          <label class="row">Online booking ${sw(h.booking_enabled, dis, 'data-hotel-switch', 'Online booking for ' + h.name)}</label>
        </div>
        <p class="muted">Switching off removes the hotel from website booking at once (guests see “call to book”). MakeMyTrip &amp; partners are not affected.</p>
        <label class="row" style="margin-bottom:8px">Website guests pay
          <select data-hotel-f="payment_mode" ${dis ? 'disabled' : ''} aria-label="Payment option">
            ${[['pay_at_hotel', 'at the hotel'], ['full', 'in full online (Razorpay)'], ['deposit', 'a deposit online, rest at hotel']].map(([v, l]) => `<option value="${v}" ${h.payment_mode === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          ${h.payment_mode === 'deposit' ? `deposit <input type="number" min="1" max="100" value="${h.deposit_pct}" data-hotel-f="deposit_pct" ${dis ? 'disabled' : ''} aria-label="Deposit percent" style="width:64px"> %` : ''}
          ${state.paymentsReady ? '' : '<span class="chip warn">Razorpay keys not set: pay at hotel only</span>'}
        </label>
        <label class="row">Guests may cancel online until <input type="number" min="0" max="720" value="${h.free_cancel_hours}" data-hotel-f="free_cancel_hours" ${dis ? 'disabled' : ''} aria-label="Hours"> hours before check-in day (0 = only by phone)</label>
      </div>
      <div class="card flush" style="overflow-x:auto"><table>
        <thead><tr><th>Room type</th><th class="num">Total rooms</th><th class="num">Held back</th><th class="num">Website sells</th><th class="num">Price ₹</th><th class="num">Fri/Sat ₹</th><th class="num">Adults incl.</th><th class="num">Extra adult ₹</th><th class="num">Max guests</th><th>On website</th></tr></thead>
        <tbody>${h.rooms.map((r) => `<tr data-room="${r.id}">
          <td>${esc(r.name)}</td>
          <td class="num">${num(r, 'total_rooms', 'Total ' + r.name)}</td>
          <td class="num">${num(r, 'web_buffer', r.name + ' held back')}</td>
          <td class="num">${Math.max(0, r.total_rooms - r.web_buffer)}</td>
          <td class="num">${num(r, 'base_price', r.name + ' price', 0, 10000000, 90)}</td>
          <td class="num">${num(r, 'weekend_price', r.name + ' weekend price', 0, 10000000, 90)}</td>
          <td class="num">${num(r, 'base_occupancy', r.name + ' adults included', 1, 20, 60)}</td>
          <td class="num">${num(r, 'extra_adult_price', r.name + ' extra adult', 0, 1000000, 80)}</td>
          <td class="num">${num(r, 'max_guests', r.name + ' max guests', 1, 20, 60)}</td>
          <td>${sw(r.booking_enabled, dis, 'data-f="booking_enabled"', 'Sell ' + r.name + ' on website')}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted">Enter room counts exactly as on MakeMyTrip. Prices include taxes. “Held back” rooms are never sold on the website so partners, which update with a delay, can sell the last ones. Date-specific prices and closures are in <a href="#calendar" data-goto="calendar">Rates &amp; availability</a>.</p>`;
    view.onchange = async (ev) => {
      const el = ev.target;
      if (state.tab !== 'rooms') return;
      try {
        if (el.matches('[data-hotel-switch]')) {
          await send('hotels/' + encodeURIComponent(h.slug), 'PATCH', { booking_enabled: el.checked });
          toast(el.checked ? 'Hotel open for online booking' : 'Hotel removed from online booking');
        } else if (el.dataset.hotelF) {
          await send('hotels/' + encodeURIComponent(h.slug), 'PATCH', { [el.dataset.hotelF]: el.dataset.hotelF === 'payment_mode' ? el.value : Number(el.value) });
          toast('Saved');
        } else if (el.dataset.f) {
          const id = el.closest('[data-room]').dataset.room;
          const value = el.type === 'checkbox' ? el.checked : intOrNull(el.value);
          await send('room-types/' + id, 'PATCH', { [el.dataset.f]: value });
          toast('Saved');
        }
      } catch (e) {
        toast(e.message, true);
      }
      renderRooms().catch((e) => toast(e.message, true));
    };
  }

  // ── Partners ───────────────────────────────────────────────────────────────
  async function renderPartners() {
    const [{ groups }, { messages }, ch] = await Promise.all([api('channel-tasks?hotel=' + encodeURIComponent(state.hotel)), api('inbound'), api('channels')]);
    state.channels = ch.channels;
    const review = messages.filter((m) => m.status === 'needs_review');
    const recent = messages.filter((m) => m.status !== 'needs_review').slice(0, 15);
    const card = (g) => {
      const late = Date.now() - Date.parse(g.oldest) > 15 * 60000;
      const ext = g.room.external_name ? ` (on ${esc(g.channel.name)}: “${esc(g.room.external_name)}”)` : '';
      return `<div class="card ${g.status === 'failed' ? 'alert' : late ? 'alert amber' : ''}">
        <div class="row spread"><h3>${esc(g.channel.name)} · ${esc(g.hotel)} · ${esc(g.room.name)}${ext}</h3><span class="muted">${g.kind === 'rate' ? 'Prices' : 'Availability'} · ${ago(g.oldest)}</span></div>
        <ul class="lines">${g.lines.map((l) => `<li><b>${esc(l.text)}</b></li>`).join('')}</ul>
        <p class="muted" style="margin:6px 0">${esc(g.reasons.slice(0, 4).join(' · '))}${g.reasons.length > 4 ? ` · +${g.reasons.length - 4} more` : ''}</p>
        ${g.status === 'failed' ? `<p><b>Automatic push failed:</b> ${esc(g.last_error)}</p>` : ''}
        <div class="row">
          ${g.channel.mode === 'manual' ? `<button class="btn primary" data-task="done" data-ids="${g.ids.join(',')}" type="button">Done on ${esc(g.channel.name)}</button>` : `<button class="btn" data-task="push" type="button">Retry now</button>`}
          <button class="btn" data-task="skip" data-ids="${g.ids.join(',')}" type="button">Not needed</button>
          ${g.channel.extranet_url ? `<a class="btn" href="${esc(g.channel.extranet_url)}" target="_blank" rel="noopener">Open ${esc(g.channel.name)} extranet ↗</a>` : ''}
        </div></div>`;
    };
    const covered = ch.channels.filter((c) => c.covered_by && c.mode !== 'off').map((c) => `${c.name} (updated through ${ch.channels.find((p) => p.code === c.covered_by)?.name})`);
    view.innerHTML = `
      <h2>Partner updates to do ${groups.length ? `<span class="badge">${groups.length}</span>` : ''}</h2>
      <p class="muted">Every booking, cancellation, closure and room-count change made here must reach the partners, or they may sell rooms we no longer have. Numbers below are always current: set them exactly as shown, then tick Done.${covered.length ? ' ' + esc(covered.join(', ')) + '.' : ''}</p>
      ${groups.length ? groups.map(card).join('') : '<div class="card alert ok">All partners are up to date.</div>'}

      <h2>Partner emails to review ${review.length ? `<span class="badge">${review.length}</span>` : ''}</h2>
      ${review.length ? review.map((m) => `<div class="card alert amber" data-msg="${m.id}">
          <div class="row spread"><h3>${esc(m.subject || '(no subject)')}</h3><span class="muted">${esc(m.sender || '')} · ${ago(m.created_at)}</span></div>
          <p>${esc(m.note || '')}</p>
          <details><summary>Show email</summary><pre class="body">${esc(m.body || '')}</pre></details>
          <div class="row" style="margin-top:8px"><button class="btn primary" data-fix="${m.id}" type="button">Fix and add</button><button class="btn" data-ignore="${m.id}" type="button">Ignore (not a booking)</button></div>
        </div>`).join('') : '<p class="muted">Nothing to review.</p>'}

      <h2>Recent partner messages</h2>
      <div class="card flush">${recent.length ? `<table><tbody>${recent.map((m) => `<tr><td>${esc(m.subject || '')}<div class="muted">${esc(m.sender || m.channel || '')}</div></td><td>${esc(m.status)}</td><td>${m.booking_ref ? `<a href="#" data-open="${esc(m.booking_ref)}">${esc(m.booking_ref)}</a>` : ''}</td><td class="muted">${ago(m.created_at)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">None yet. Set up the Gmail script (BOOKING-SETUP.md) to receive MakeMyTrip &amp; Goibibo bookings automatically.</p>'}</div>

      <h2>Partners</h2>
      ${!ch.intake_ready ? '<div class="card alert amber">Automatic intake of partner bookings is not set up yet (CHANNEL_INBOUND_SECRET). See BOOKING-SETUP.md → “Partner sync”.</div>' : ''}
      <div class="card flush" style="overflow-x:auto"><table>
        <thead><tr><th>Partner</th><th>How we keep it in sync</th><th>Prices too</th><th class="num">Price ±%</th><th>Extranet link</th><th class="num">Bookings</th><th></th></tr></thead>
        <tbody>${ch.channels.map((c) => `<tr data-ch="${esc(c.code)}">
          <td><b>${esc(c.name)}</b>${c.covered_by ? `<div class="muted">shares ${esc(ch.channels.find((p) => p.code === c.covered_by)?.name)} inventory</div>` : ''}</td>
          <td><select data-cf="mode" ${ch.can_configure ? '' : 'disabled'} aria-label="${esc(c.name)} sync mode">
            ${[['off', 'Not used'], ['manual', 'Staff update extranet (to-do list)'], ['webhook', 'Automatic (channel manager / API)']].map(([v, l]) => `<option value="${v}" ${c.mode === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
            ${c.mode === 'webhook' ? `<div><input type="url" data-cf="endpoint" value="${esc(c.endpoint)}" placeholder="https://…" ${ch.can_configure ? '' : 'disabled'} style="width:100%;margin-top:4px" aria-label="Endpoint"></div>` : ''}</td>
          <td><input type="checkbox" data-cf="sync_rates" ${c.sync_rates ? 'checked' : ''} ${ch.can_configure ? '' : 'disabled'} aria-label="${esc(c.name)} price sync"></td>
          <td class="num"><input type="number" data-cf="rate_adjust_pct" value="${c.rate_adjust_pct}" min="-50" max="100" ${ch.can_configure ? '' : 'disabled'} style="width:64px" aria-label="${esc(c.name)} price adjustment"></td>
          <td><input type="url" data-cf="extranet_url" value="${esc(c.extranet_url)}" placeholder="https://…" ${ch.can_configure ? '' : 'disabled'} aria-label="${esc(c.name)} extranet link"></td>
          <td class="num">${c.stats ? c.stats.bookings : 0}</td>
          <td><button class="btn small" data-names="${esc(c.code)}" type="button" ${ch.can_configure ? '' : 'disabled'}>Names</button></td></tr>`).join('')}</tbody></table></div>
      <p class="muted">“Names” = what each partner calls our hotels and rooms, so their emails match the right room. “Price ±%”: partner price = website price + this % (e.g. 15 to cover commission). Check your MakeMyTrip contract on price parity before pricing the website lower.</p>`;

    view.onclick = null;
    $$('[data-task]').forEach((b) =>
      (b.onclick = async () => {
        try {
          if (b.dataset.task === 'push') {
            const r = await send('channel-tasks', 'POST', { action: 'push' });
            toast(`Pushed ${r.pushed}, failed ${r.failed}`, r.failed > 0);
          } else {
            await send('channel-tasks', 'POST', { action: b.dataset.task, ids: b.dataset.ids.split(',').map(Number) });
            toast(b.dataset.task === 'done' ? 'Marked done' : 'Dismissed');
          }
          renderPartners();
          refreshBadge();
        } catch (e) {
          toast(e.message, true);
        }
      }),
    );
    $$('[data-ignore]').forEach((b) =>
      (b.onclick = async () => {
        try {
          await send('inbound', 'POST', { id: Number(b.dataset.ignore), action: 'ignore' });
          toast('Ignored');
          renderPartners();
          refreshBadge();
        } catch (e) {
          toast(e.message, true);
        }
      }),
    );
    $$('[data-fix]').forEach((b) => (b.onclick = () => fixDialog(review.find((m) => m.id === Number(b.dataset.fix)))));
    $$('[data-names]').forEach((b) => (b.onclick = () => namesDialog(ch.channels.find((c) => c.code === b.dataset.names))));
    $$('[data-cf]').forEach((el) =>
      (el.onchange = async () => {
        const code = el.closest('[data-ch]').dataset.ch;
        const f = el.dataset.cf;
        const value = el.type === 'checkbox' ? el.checked : f === 'rate_adjust_pct' ? Number(el.value) : el.value;
        try {
          await send('channels/' + code, 'PATCH', { [f]: value });
          toast('Saved');
        } catch (e) {
          toast(e.message, true);
        }
        renderPartners();
        refreshBadge();
      }),
    );
  }

  function fixDialog(m) {
    const p = m.parsed || {};
    const hotels = state.hotels;
    const guessHotel = hotels.find((h) => p.hotel_name && p.hotel_name.toLowerCase().includes(h.name.toLowerCase()))?.slug || state.hotel;
    const roomSel = (slug, sel) => rooms(slug).map((r) => `<option value="${r.id}" ${r.id === sel ? 'selected' : ''}>${esc(r.name)}</option>`).join('');
    openDialog(
      `${dlgHead('Add partner booking from email', esc(m.subject))}
      <details open><summary>Email</summary><pre class="body">${esc(m.body || '')}</pre></details>
      <div class="grid2" style="margin-top:10px">
        <label class="f">Partner<select name="channel">${state.channels.map((c) => `<option value="${esc(c.code)}" ${c.code === (p.channel || m.channel) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <label class="f">What happened<select name="action">${[['new', 'New booking'], ['modify', 'Booking changed'], ['cancel', 'Cancelled']].map(([v, l]) => `<option value="${v}" ${p.action === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="f">Partner booking ID<input type="text" name="ota_ref" value="${esc(p.ota_ref)}" required></label>
        <label class="f">Hotel<select name="hotel_slug">${hotels.map((h) => `<option value="${esc(h.slug)}" ${h.slug === guessHotel ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}</select></label>
        <label class="f">Room type<select name="room_type_id">${roomSel(guessHotel)}</select></label>
        <label class="f">Check-in<input type="date" name="check_in" value="${esc(p.check_in)}"></label>
        <label class="f">Check-out<input type="date" name="check_out" value="${esc(p.check_out)}"></label>
        <label class="f">Rooms<input type="number" name="rooms" min="1" value="${p.rooms || 1}"></label>
        <label class="f">Adults<input type="number" name="adults" min="1" value="${p.adults || 2}"></label>
        <label class="f">Children<input type="number" name="children" min="0" value="${p.children || 0}"></label>
        <label class="f">Guest name<input type="text" name="guest_name" value="${esc(p.guest_name)}"></label>
        <label class="f">Phone<input type="tel" name="guest_phone" value="${esc(p.guest_phone)}"></label>
        <label class="f">Email<input type="email" name="guest_email" value="${esc(p.guest_email)}"></label>
        <label class="f">Amount ₹<input type="number" name="amount" min="0" value="${p.amount ?? ''}"></label>
      </div>
      <p class="muted">Tip: if the partner's room name didn't match, add it under Partners → Names so next time it's automatic. Original room text: “${esc(p.room_name || '?')}”.</p>
      <div class="dlg-foot"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Apply</button></div>`,
      async (_, fm) => {
        const booking = {
          channel: val(fm, 'channel'), action: val(fm, 'action'), ota_ref: val(fm, 'ota_ref'), hotel_slug: val(fm, 'hotel_slug'),
          room_type_id: Number(val(fm, 'room_type_id')), check_in: val(fm, 'check_in'), check_out: val(fm, 'check_out'),
          rooms: Number(val(fm, 'rooms')), adults: Number(val(fm, 'adults')), children: Number(val(fm, 'children')),
          guest_name: val(fm, 'guest_name'), guest_phone: val(fm, 'guest_phone'), guest_email: val(fm, 'guest_email'), amount: intOrNull(val(fm, 'amount')),
        };
        const r = await send('inbound', 'POST', { id: m.id, action: 'apply', booking });
        toast(`${r.status === 'duplicate' ? 'Already in system' : 'Applied'}: ${r.booking_ref}`);
        renderPartners();
        refreshBadge();
      },
    );
    dlgForm.elements.hotel_slug.onchange = (e) => (dlgForm.elements.room_type_id.innerHTML = roomSel(e.target.value));
  }

  function namesDialog(c) {
    const hm = new Map(c.hotels.map((h) => [h.hotel_slug, h]));
    const rm = new Map(c.rooms.map((r) => [r.room_type_id, r]));
    openDialog(
      `${dlgHead(`Names on ${esc(c.name)}`, 'Only fill in what differs from our name. Codes are for channel managers.')}
      ${state.hotels.map((h) => `<fieldset style="margin-bottom:10px"><legend>${esc(h.name)}</legend>
        <div class="grid2"><label class="f">${esc(c.name)} hotel name<input type="text" data-h="${esc(h.slug)}" data-k="external_name" value="${esc(hm.get(h.slug)?.external_name)}"></label>
        <label class="f">Hotel code<input type="text" data-h="${esc(h.slug)}" data-k="external_code" value="${esc(hm.get(h.slug)?.external_code)}"></label></div>
        <table><tbody>${h.rooms.map((r) => `<tr><td>${esc(r.name)}</td><td><input type="text" data-r="${r.id}" data-k="external_name" value="${esc(rm.get(r.id)?.external_name)}" placeholder="${esc(c.name)} room name" aria-label="${esc(r.name)} name on ${esc(c.name)}"></td>
          <td><input type="text" data-r="${r.id}" data-k="external_code" value="${esc(rm.get(r.id)?.external_code)}" placeholder="code" style="width:100px" aria-label="${esc(r.name)} code"></td></tr>`).join('')}</tbody></table>
      </fieldset>`).join('')}
      <div class="dlg-foot"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="save">Save names</button></div>`,
      async (_, fm) => {
        const hotels = state.hotels.map((h) => ({ hotel_slug: h.slug, external_name: $(`[data-h="${h.slug}"][data-k=external_name]`, fm).value, external_code: $(`[data-h="${h.slug}"][data-k=external_code]`, fm).value }));
        const roomsList = state.hotels.flatMap((h) => h.rooms).map((r) => ({ room_type_id: r.id, external_name: $(`[data-r="${r.id}"][data-k=external_name]`, fm).value, external_code: $(`[data-r="${r.id}"][data-k=external_code]`, fm).value }));
        await send('channels/' + c.code, 'PATCH', { hotels, rooms: roomsList });
        toast('Names saved');
        renderPartners();
      },
    );
  }

  // ── Change log ─────────────────────────────────────────────────────────────
  async function renderLog() {
    const { entries } = await api('audit');
    view.innerHTML = `<h2>Change log</h2><div class="card flush">${entries.length ? `<table><thead><tr><th>When</th><th>Who</th><th>What</th><th>Details</th></tr></thead><tbody>${entries
      .map((e) => `<tr><td>${esc(new Date(e.at).toLocaleString('en-IN'))}</td><td>${esc(e.actor)}</td><td>${esc(e.action)}</td><td class="muted" style="max-width:520px;overflow-wrap:anywhere">${esc(e.detail?.room ? e.detail.room + ' ' : '')}${esc(JSON.stringify(e.detail?.changes ?? e.detail ?? {}))}</td></tr>`)
      .join('')}</tbody></table>` : '<p class="empty">No changes yet.</p>'}</div>`;
  }

  // ── start ──────────────────────────────────────────────────────────────────
  api('me')
    .then(async ({ admin }) => {
      state.me = admin;
      $('#who').textContent = `${admin.email} · ${admin.role}`;
      await loadBase();
      show();
    })
    .catch((e) => {
      $('#who').textContent = 'Not signed in';
      view.innerHTML = `<div class="card alert">${esc(e.message)}</div>`;
    });
})();
