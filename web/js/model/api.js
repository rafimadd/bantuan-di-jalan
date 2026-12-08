/* MODEL (frontend) versi FIREBASE.
 * Satu-satunya tempat yang bicara dengan Firebase (Authentication email + Cloud Firestore). app.js hanya memanggil Model.*.
 * Paket gratis (Spark): tidak ada server sendiri, jadi "SI" lokal (pencocokan + poin) berjalan di sini, di perangkat,
 * dan keamanan data dijaga oleh firestore.rules. Foto dan voice note disimpan kecil (base64) di dokumen, bukan di Cloud Storage
 * (Cloud Storage dan Cloud Functions butuh paket berbayar Blaze).
 * Semua id (postingan, chat, pengguna, notifikasi) adalah STRING. */
(function (w) {
  'use strict';
  var KEY = 'bdj_session_v1';
  var CATS = { montir: '\uD83D\uDD27', bengkel: '\uD83D\uDEE0\uFE0F', bensin: '\u26FD', pengendara: '\uD83D\uDE97', derek: '\u26D3\uFE0F', medis: '\uD83E\uDE79', istirahat: '\uD83D\uDEBB', lainnya: '\uD83C\uDD98' };
  var SSS = { montir: 'someone', bengkel: 'somewhere', bensin: 'something', pengendara: 'someone', derek: 'someone', medis: 'someone', istirahat: 'somewhere', lainnya: 'someone' };
  var VEHICLES = ['motor', 'mobil', 'lainnya'];
  var COLORS = ['', 'hitam', 'putih', 'silver', 'merah', 'biru', 'hijau', 'kuning', 'coklat', 'oranye', 'lainnya'];
  var MAX_PHOTO = 300000, MAX_VOICE = 600000;

  var db = null, auth = null, FV = null;
  var me = null, started = false, registering = false, leaving = false;
  var readyP = null, readyRes = null, authSeen = false;
  var C = { items: [], itemsReady: false, notifs: [], convs: [], events: [], meDoc: null, users: {}, usersAt: 0, board: [], boardAt: 0, presence: [] };
  var unsubs = [], localNotifs = [], knownItems = null, startedAt = 0;
  var serverOk = true, downT = null, lastBeat = 0, sentTimes = [];
  var msgCache = {}, msgUnsub = {}, msgFirst = {}, seenWrite = {}, liveCache = {}, liveUnsub = null, liveId = null, liveFirst = null, liveStarted = {};

  /* ---------- util ---------- */
  function netError(m) { var e = new Error(m || 'Tidak ada koneksi internet.'); e.network = true; return e; }
  function fail(m, status) { var e = new Error(m); e.status = status || 422; return e; }
  function isDown() { return !!w.BDJ_OFFLINE || navigator.onLine === false || !serverOk; }
  function guard() { if (isDown()) throw netError(); }
  function now() { return Date.now(); }
  function cfgOk() { var c = w.BDJ_FIREBASE; return !!(c && c.apiKey && String(c.apiKey).indexOf('ISI_') !== 0 && c.projectId && String(c.projectId).indexOf('ISI_') !== 0); }
  function fbError(e) {
    var code = (e && e.code) || '';
    var map = {
      'auth/email-already-in-use': 'Email ini sudah terdaftar. Silakan masuk.',
      'auth/invalid-email': 'Format email tidak valid.',
      'auth/weak-password': 'Password terlalu lemah (minimal 6 karakter, disarankan 8+ dengan huruf dan angka).',
      'auth/invalid-credential': 'Email atau password salah.', 'auth/wrong-password': 'Email atau password salah.', 'auth/user-not-found': 'Email atau password salah.',
      'auth/too-many-requests': 'Terlalu banyak percobaan gagal. Coba lagi beberapa menit lagi.',
      'auth/operation-not-allowed': 'Login Email/Password belum diaktifkan di Firebase Console (Authentication > Sign-in method).',
      'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'API key Firebase salah. Periksa web/js/firebase-config.js.'
    };
    if (code === 'auth/network-request-failed' || code === 'unavailable' || code === 'deadline-exceeded') return netError();
    var ne = new Error(map[code] || (code === 'permission-denied' ? 'Ditolak oleh aturan keamanan. Pastikan firestore.rules sudah dipublikasikan.' : ((e && e.message) || 'Terjadi kesalahan')));
    ne.status = code === 'permission-denied' ? 403 : 422; ne.code = code; return ne;
  }
  async function wrap(fn) { try { return await fn(); } catch (e) { if (e && (e.network || e.status)) throw e; throw fbError(e); } }
  function hash1000(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 1000; return h; }
  function level(p) {
    if (p < -5) return { name: 'Dalam peninjauan', next: 0 };
    if (p < 20) return { name: 'Pendatang', next: 20 };
    if (p < 50) return { name: 'Penolong', next: 50 };
    if (p < 100) return { name: 'Terpercaya', next: 100 };
    return { name: 'Pahlawan Jalan', next: null };
  }
  function col(p) { return db.collection(p); }
  function meRef() { return col('users').doc(me.id); }
  function validLatLng(lat, lng) { return typeof lat === 'number' && typeof lng === 'number' && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180; }
  function cleanText(s, multi) { s = String(s == null ? '' : s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); if (!multi) s = s.replace(/\s+/g, ' '); return s.trim(); }
  function txt(v, field, min, max, multi) { v = cleanText(v, multi); if (v.length < min || v.length > max) throw fail(field + ' harus ' + min + '-' + max + ' karakter'); return v; }

  /* =========================================================
     SI lokal (port dari Matcher.php + ReputationEngine.php): berjalan di perangkat
     ========================================================= */
  var WORDS = {
    bensin: ['bensin', 'bbm', 'pertalite', 'pertamax', 'solar', 'habis', 'jerigen', 'spbu', 'eceran', 'kehabisan'],
    derek: ['derek', 'towing', 'tow', 'evakuasi', 'angkut'],
    medis: ['p3k', 'obat', 'luka', 'pingsan', 'ambulans', 'kecelakaan', 'sakit', 'pusing', 'mual'],
    istirahat: ['toilet', 'wc', 'musala', 'mushola', 'masjid', 'sholat', 'istirahat', 'ngantuk', 'tidur', 'lapar', 'haus', 'makan', 'minum', 'warung'],
    bengkel: ['bengkel', 'servis', 'service', 'tambal'],
    pengendara: ['pengendara', 'tumpangan', 'numpang', 'antar', 'jemput', 'bareng', 'temani'],
    montir: ['mogok', 'mesin', 'montir', 'ban', 'bocor', 'kempes', 'kempis', 'aki', 'accu', 'overheat', 'radiator', 'starter', 'kopling', 'rem', 'rantai', 'knalpot']
  };
  var STOP = ['a', 'an', 'the', 'of', 'in', 'on', 'at', 'to', 'is', 'and', 'or', 'with', 'for', 'near', 'my', 'yang', 'di', 'ke', 'dan', 'atau', 'dengan', 'untuk', 'dekat', 'oleh', 'ini', 'itu', 'ada', 'saya', 'aku', 'ku', 'tolong', 'mohon', 'butuh', 'bantuan', 'minta', 'bisa', 'sedang', 'lagi', 'sini', 'sana', 'arah'];
  var SI = {
    tokens: function (s) { s = String(s).toLowerCase().replace(/[^a-z0-9\s-]/g, ' '); return s.split(/\s+/).filter(function (t) { return t && STOP.indexOf(t) < 0; }); },
    inferCat: function (toks) { var ks = Object.keys(WORDS); for (var i = 0; i < ks.length; i++) for (var j = 0; j < toks.length; j++) if (WORDS[ks[i]].indexOf(toks[j]) > -1) return ks[i]; return 'montir'; },
    profile: function (it) {
      var at = SI.tokens(it.name + ' ' + it.desc), lt = SI.tokens(it.location), cat = it.category;
      if (!WORDS[cat]) cat = SI.inferCat(at);
      var m = /km\s*\.?\s*(\d{1,4})/i.exec(String(it.location));
      return { cat: cat, words: at, locWords: lt, km: m ? parseInt(m[1], 10) : null, road: lt.filter(function (t) { return t !== 'km' && !/^\d+$/.test(t); }) };
    },
    jacc: function (a, b) {
      var A = a.filter(function (x, i) { return a.indexOf(x) === i; }), B = b.filter(function (x, i) { return b.indexOf(x) === i; });
      if (!A.length || !B.length) return 0;
      var inter = A.filter(function (x) { return B.indexOf(x) > -1; }).length, uni = A.length + B.length - inter;
      return uni ? inter / uni : 0;
    },
    dist: function (a, b) {
      if (a.lat == null || b.lat == null) return null;
      var R = 6371000, r = Math.PI / 180, dp = (b.lat - a.lat) * r, dl = (b.lng - a.lng) * r;
      var h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dl / 2) * Math.sin(dl / 2);
      return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
    },
    score: function (a, b) {
      var pa = SI.profile(a), pb = SI.profile(b), s = 0, why = [];
      var same = pa.cat === pb.cat;
      if (same) { s += .42; why.push('cat:' + pa.cat); }
      if (a.sss && a.sss === b.sss) { s += .10; why.push('sss:' + a.sss); }
      s += Math.min(.14, SI.jacc(pa.words, pb.words) * .5);
      var lw = SI.jacc(pa.locWords, pb.locWords);
      if (lw > 0) { s += Math.min(.10, lw * .3); why.push('placeword'); }
      if (pa.km !== null && pb.km !== null && pa.road.some(function (x) { return pb.road.indexOf(x) > -1; }) && Math.abs(pa.km - pb.km) <= 5) { s += .08; why.push('km:' + Math.abs(pa.km - pb.km)); }
      var hrs = Math.abs(a.ts - b.ts) / 3600000;
      if (hrs <= 6) { s += .05 * (1 - hrs / 6); why.push('time'); }
      var dm = SI.dist(a, b);
      if (dm !== null) {
        if (dm <= 1000) { s += .20; why.push('near:' + Math.round(dm)); }
        else if (dm <= 5000) { s += .14; why.push('near:' + Math.round(dm)); }
        else if (dm <= 15000) { s += .07; why.push('near:' + Math.round(dm)); }
      }
      if (!same) s = Math.min(s, .35);
      if (dm !== null && dm > 50000) s = Math.min(s, .30);
      return { score: Math.max(0, Math.min(.99, s)), why: why };
    },
    findMatches: function (nw, all) {
      var out = [];
      all.forEach(function (o) {
        if (o._id === nw._id || o.resolved || o.reporterId === nw.reporterId) return;
        var r = SI.score(nw, o);
        if (r.score >= .5) out.push({ item: o, score: r.score, why: r.why });
      });
      out.sort(function (x, y) { return y.score - x.score; });
      return out.slice(0, 5);
    }
  };

  /* ---------- tulis notifikasi / poin (dipakai SI) ---------- */
  function notifDoc(uid, kind, itemId, score, data, id) {
    var ref = id ? col('users').doc(uid).collection('notifications').doc(id) : col('users').doc(uid).collection('notifications').doc();
    return { ref: ref, data: { kind: kind, itemId: itemId || null, score: score == null ? null : score, data: data || {}, ts: now(), read: false, fromId: me.id } };
  }
  async function award(batch, uid, delta, reason, item) {
    var total = delta;
    try { var s = await col('users').doc(uid).get(); total = ((s.exists && s.data().points) || 0) + delta; } catch (e) { }
    var ev = col('users').doc(uid).collection('events').doc();
    batch.set(ev, { delta: delta, reason: reason, itemId: item._id, itemName: item.name, ts: now() });
    batch.update(col('users').doc(uid), { points: FV.increment(delta) });
    var n = notifDoc(uid, 'points', item._id, null, { delta: delta, reason: reason, name: item.name, total: total });
    batch.set(n.ref, n.data);
  }
  function todaySumMine(reason) {
    var d0 = new Date(); d0.setHours(0, 0, 0, 0);
    return C.events.filter(function (e) { return e.reason === reason && e.ts >= d0.getTime(); }).reduce(function (s, e) { return s + e.delta; }, 0);
  }
  function recentCountMine(minutes) { var since = now() - minutes * 60000; return C.items.filter(function (i) { return i.reporterId === me.id && i.createdAt > since; }).length; }
  function norm(s) { return String(s).toLowerCase().replace(/\s+/g, ' ').trim(); }
  async function onPostCreated(nw) {
    var b = db.batch();
    if (recentCountMine(10) >= 6) { await award(b, me.id, -2, 'rapid_posting', nw); return b.commit(); }
    if (/(.)\1{3,}/.test(nw.name) || (nw.name.length >= 5 && !/[aiueo]/i.test(nw.name))) { await award(b, me.id, -2, 'low_quality', nw); return b.commit(); }
    for (var i = 0; i < C.items.length; i++) {
      var o = C.items[i];
      if (o.reporterId !== me.id || o._id === nw._id) continue;
      if (Math.abs(o.ts - nw.ts) > 86400000) continue;
      if ((norm(o.name) === norm(nw.name) && norm(o.location) === norm(nw.location)) || SI.score(nw, o).score >= .85) { await award(b, me.id, -3, 'duplicate', nw); return b.commit(); }
    }
    var pts = 1;
    if (nw.photo) pts += 2;
    if (nw.desc.length >= 30 && nw.desc !== 'Tidak ada keterangan tambahan.') pts += 1;
    if (nw.lat != null) pts += 1;
    pts = Math.min(pts, Math.max(0, 10 - todaySumMine('post_quality')));
    if (pts > 0) { await award(b, me.id, pts, 'post_quality', nw); return b.commit(); }
  }
  function pairCount(a, bId, sinceMs, exceptId) {
    return C.items.filter(function (i) {
      return i.resolved && i.resolvedAt >= sinceMs && i._id !== exceptId && ((i.reporterId === a && i.partnerId === bId) || (i.reporterId === bId && i.partnerId === a));
    }).length;
  }
  async function onResolved(item, partnerId, t) {
    var b = db.batch();
    if (!partnerId) { await award(b, me.id, 1, 'closed_loop', item); await b.commit(); return false; }
    var d0 = new Date(); d0.setHours(0, 0, 0, 0);
    var helpedToday = C.items.filter(function (i) { return i.resolved && i.partnerId === partnerId && i.resolvedAt >= d0.getTime() && i._id !== item._id; }).length;
    var capped = pairCount(me.id, partnerId, t - 86400000, item._id) >= 2 || helpedToday >= 3;
    await award(b, me.id, 2, 'closed_loop', item);
    if (!capped) {
      await award(b, partnerId, 10, 'helped', item);
      if (t - item.ts <= 3600000) await award(b, partnerId, 3, 'fast_help', item);
    }
    await b.commit();
    return capped;
  }

  /* ---------- pemetaan dokumen -> bentuk yang dipakai tampilan ---------- */
  function itemOut(d) {
    var u = C.users[d.reporterId], pts = u ? (u.points || 0) : (d.reporterPoints || 0);
    return {
      id: d._id, name: d.name, status: 'need', cat: d.category, sss: d.sss, vehicle: d.vehicle || 'motor', color: d.color || '', urgent: !!d.urgent,
      location: d.location, ts: d.ts, desc: d.desc, phone: d.phone || '', icon: CATS[d.category] || d.icon, photo: d.photo || null, resolved: !!d.resolved,
      by: d.reporterName, byId: d.reporterId, partner: d.partnerName || null, partnerId: d.partnerId || null,
      lat: d.lat == null ? null : d.lat, lng: d.lng == null ? null : d.lng, rating: d.rating || null,
      byPoints: pts, byLevel: level(pts).name, mine: !!me && d.reporterId === me.id
    };
  }
  function rawItem(id) { for (var i = 0; i < C.items.length; i++) if (C.items[i]._id === id) return C.items[i]; return null; }
  var NMAP = { match: ['match', '\uD83E\uDD16'], welcome: ['match', '\uD83E\uDD16'], submitted: ['new', '\uD83D\uDCDD'], sos: ['new', '\uD83D\uDEA8'], otw: ['match', '\uD83D\uDE97'], thanks: ['done', '\u2B50'], points: ['done', '\u2B50'] };
  function notifOut(n) {
    var m = NMAP[n.kind] || ['msg', '\uD83D\uDCAC'];
    return { id: n._id, type: m[0], icon: m[1], kind: n.kind, itemId: n.itemId || null, score: n.score == null ? null : n.score, data: n.data || {}, ts: n.ts || 0, read: !!n.read };
  }
  function chatOut(c) {
    var own = c.ownerId === me.id;
    return { id: c._id, itemId: c.itemId, itemName: c.itemName, itemIcon: c.itemIcon, peerId: own ? c.otherId : c.ownerId, peerName: own ? c.otherName : c.ownerName,
      iAmOwner: own, lastType: c.lastType || null, lastText: c.lastBody || null, lastTs: c.lastTs || null, unread: (c.unread && c.unread[me.id]) || 0 };
  }
  function msgOut(m, conv) {
    var peer = conv ? (conv.ownerId === me.id ? conv.otherId : conv.ownerId) : null, seen = conv && conv.seen ? (conv.seen[peer] || 0) : 0;
    return { id: m.mid, type: m.type, text: m.body || null, media: m.media || null, lat: m.lat == null ? null : m.lat, lng: m.lng == null ? null : m.lng,
      durationS: m.durationS == null ? null : m.durationS, ts: m.ts, mine: m.senderId === me.id, read: m.senderId === me.id && seen >= m.ts };
  }

  /* ---------- listener realtime (hemat: tidak ada polling ke server) ---------- */
  function connUpdate(fromCache) {
    if (!fromCache) { serverOk = true; if (downT) { clearTimeout(downT); downT = null; } }
    else if (!downT && serverOk) { downT = setTimeout(function () { serverOk = false; downT = null; w.dispatchEvent(new Event('bdj:conn')); }, 6000); }
  }
  function listen(q, fn, opts) { unsubs.push(q.onSnapshot(opts || {}, fn, function () { })); }
  function startListeners() {
    if (started) return; started = true; startedAt = now(); knownItems = null;
    listen(col('items').orderBy('ts', 'desc').limit(100), function (snap) {
      var list = []; snap.forEach(function (d) { var o = d.data(); o._id = d.id; list.push(o); });
      C.items = list; C.itemsReady = true; connUpdate(snap.metadata.fromCache);
      if (knownItems === null) { knownItems = {}; list.forEach(function (o) { knownItems[o._id] = 1; }); return; }
      list.forEach(function (o) {      /* postingan baru dari orang lain -> peringatan "sos" lokal (tanpa tulis ke database) */
        if (knownItems[o._id]) return; knownItems[o._id] = 1;
        if (o.reporterId === me.id || (o.createdAt || 0) < startedAt || o.resolved) return;
        localNotifs.unshift({ _id: 'sos_' + o._id, kind: 'sos', itemId: o._id, score: null, ts: o.createdAt || now(), read: false,
          data: { from: o.reporterName, cat: o.category, name: o.name, loc: o.location, urgent: !!o.urgent, vehicle: o.vehicle, color: o.color || '' } });
        localNotifs = localNotifs.slice(0, 20);
      });
    }, { includeMetadataChanges: true });
    listen(meRef().collection('notifications').orderBy('ts', 'desc').limit(60), function (snap) { var l = []; snap.forEach(function (d) { var o = d.data(); o._id = d.id; l.push(o); }); C.notifs = l; });
    listen(col('conversations').where('participants', 'array-contains', me.id).limit(50), function (snap) { var l = []; snap.forEach(function (d) { var o = d.data(); o._id = d.id; l.push(o); }); C.convs = l; });
    listen(meRef().collection('events').orderBy('ts', 'desc').limit(60), function (snap) { var l = []; snap.forEach(function (d) { l.push(d.data()); }); C.events = l; });
    listen(meRef(), function (snap) { C.meDoc = snap.exists ? snap.data() : null; if (C.meDoc) C.users[me.id] = C.meDoc; });
  }
  function stopListeners() {
    unsubs.forEach(function (u) { try { u(); } catch (e) { } }); unsubs = [];
    Object.keys(msgUnsub).forEach(function (k) { try { msgUnsub[k](); } catch (e) { } }); msgUnsub = {}; msgCache = {}; msgFirst = {};
    if (liveUnsub) { try { liveUnsub(); } catch (e) { } } liveUnsub = null; liveId = null; liveCache = {};
    started = false; C = { items: [], itemsReady: false, notifs: [], convs: [], events: [], meDoc: null, users: {}, usersAt: 0, board: [], boardAt: 0, presence: [] }; localNotifs = []; knownItems = null; liveStarted = {};
  }

  /* ---------- sesi ---------- */
  var Session = {
    token: function () { return me ? 'firebase' : null; },
    user: function () {
      if (me) return { id: me.id, email: me.email, name: me.name };
      try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; }
    },
    clear: function () { try { localStorage.removeItem(KEY); } catch (e) { } }
  };
  async function loadProfile(u) {
    var data = null;
    try {
      var s = await col('users').doc(u.uid).get();
      if (s.exists) data = s.data();
      else if (!registering) {
        data = { name: (u.email || 'Pengguna').split('@')[0].slice(0, 40), points: 0, ratingSum: 0, ratingCount: 0, lastSeen: now(), createdAt: now() };
        await col('users').doc(u.uid).set(data);
      }
    } catch (e) { }
    if (!data) { try { var c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c && c.id === u.uid) data = { name: c.name }; } catch (e) { } }
    me = { id: u.uid, email: u.email, name: (data && data.name) || (u.email || 'Pengguna').split('@')[0] };
    try { localStorage.setItem(KEY, JSON.stringify(me)); } catch (e) { }
    startListeners();
  }
  function init() {
    readyP = new Promise(function (res) { readyRes = res; });
    if (!cfgOk() || typeof w.firebase === 'undefined') { readyRes(null); return; }
    try {
      w.firebase.initializeApp(w.BDJ_FIREBASE);
      auth = w.firebase.auth(); db = w.firebase.firestore(); FV = w.firebase.firestore.FieldValue;
      try { db.settings({ ignoreUndefinedProperties: true, cacheSizeBytes: 40 * 1024 * 1024 }); } catch (e) { }
      try { var p = db.enablePersistence({ synchronizeTabs: true }); if (p && p.catch) p.catch(function () { }); } catch (e) { }
    } catch (e) { readyRes(null); return; }
    auth.onAuthStateChanged(async function (u) {
      if (registering) return;
      if (u) { await loadProfile(u); authSeen = true; readyRes(me); }
      else {
        var had = !!me && !leaving; me = null; stopListeners();
        if (!authSeen) { authSeen = true; readyRes(null); }
        else if (had) w.dispatchEvent(new Event('bdj:unauthorized'));
      }
    });
  }

  w.Model = {
    Session: Session,
    ready: function () { return readyP; },
    config: async function () {
      if (!cfgOk()) { var e = new Error('Firebase belum dikonfigurasi. Isi web/js/firebase-config.js (lihat START_HERE.txt).'); e.config = true; throw e; }
      if (typeof w.firebase === 'undefined') throw netError('Library Firebase gagal dimuat. Pertama kali dibuka, perangkat harus online.');
      return { app: 'Bantuan di Jalan' };
    },
    register: async function (email, name, password) {
      guard(); name = txt(name, 'Nama', 2, 60);
      if (!auth) throw fail('Firebase belum siap');
      registering = true;
      try {
        var cred = await wrap(function () { return auth.createUserWithEmailAndPassword(String(email).trim(), password); });
        var t = now(), u = cred.user;
        me = { id: u.uid, email: u.email, name: name };
        await wrap(function () { return col('users').doc(u.uid).set({ name: name, points: 0, ratingSum: 0, ratingCount: 0, lastSeen: t, createdAt: t }); });
        try { localStorage.setItem(KEY, JSON.stringify(me)); } catch (e) { }
        startListeners();
        var n = notifDoc(u.uid, 'welcome', null, null, {});
        n.ref.set(n.data).catch(function () { });
        authSeen = true; readyRes(me);
        return Session.user();
      } finally { registering = false; }
    },
    login: async function (email, password) {
      guard();
      if (!auth) throw fail('Firebase belum siap');
      var cred = await wrap(function () { return auth.signInWithEmailAndPassword(String(email).trim(), password); });
      await loadProfile(cred.user); authSeen = true; readyRes(me);
      return Session.user();
    },
    logout: async function () { leaving = true; try { if (auth) await auth.signOut(); } finally { me = null; stopListeners(); Session.clear(); leaving = false; } },
    me: async function () { await readyP; if (!me) { var e = new Error('Belum masuk'); e.status = 401; throw e; } return Session.user(); },

    /* ---------- postingan ---------- */
    listItems: async function () {
      if (!me) throw fail('Belum masuk', 401);
      guard();
      var t0 = now(); while (!C.itemsReady && now() - t0 < 5000) await new Promise(function (r) { setTimeout(r, 150); });
      if (!C.itemsReady) throw netError();
      return C.items.map(itemOut);
    },
    createItem: async function (d) {
      guard();
      var t = now(), ts = (typeof d.ts === 'number' ? d.ts : t); if (ts > t + 120000) ts = t; if (ts < t - 7 * 86400000) throw fail('Waktu terlalu lama');
      if (recentCountMine(60) >= 20) throw fail('Terlalu banyak postingan. Coba lagi nanti.', 429);
      var cat = d.category || 'montir'; if (!CATS[cat]) throw fail('Kebutuhan tidak valid');
      var vehicle = d.vehicle || 'motor'; if (VEHICLES.indexOf(vehicle) < 0) throw fail('Kendaraan tidak valid');
      var color = d.color || ''; if (COLORS.indexOf(color) < 0) throw fail('Warna tidak valid');
      var lat = null, lng = null;
      if (d.lat != null || d.lng != null) { if (!validLatLng(d.lat, d.lng)) throw fail('Lokasi tidak valid'); lat = Math.round(d.lat * 1e4) / 1e4; lng = Math.round(d.lng * 1e4) / 1e4; }
      var photo = null;
      if (d.photo) { if (typeof d.photo !== 'string' || d.photo.indexOf('data:image/jpeg;base64,') !== 0) throw fail('Foto harus berformat JPEG'); if (d.photo.length > MAX_PHOTO) throw fail('Ukuran foto terlalu besar'); photo = d.photo; }
      var phone = null; if (d.phone) { var digits = String(d.phone).replace(/[^0-9+]/g, ''); if (!/^(\+?62|0)8\d{7,12}$/.test(digits)) throw fail('Nomor HP tidak valid'); phone = digits; }
      var doc = {
        reporterId: me.id, reporterName: me.name, reporterPoints: (C.meDoc && C.meDoc.points) || 0,
        name: txt(d.name, 'Judul', 2, 80), status: 'need', category: cat, sss: SSS[cat], vehicle: vehicle, color: color, urgent: !!d.urgent,
        location: txt(d.location, 'Lokasi', 2, 120), ts: ts, desc: (d.desc || '') === '' ? 'Tidak ada keterangan tambahan.' : txt(d.desc, 'Keterangan', 1, 500, true),
        phone: phone, icon: CATS[cat], photo: photo, lat: lat, lng: lng, resolved: false, partnerId: null, partnerName: null, resolvedAt: null, rating: null, createdAt: t
      };
      var ref = await wrap(function () { return col('items').add(doc); });
      doc._id = ref.id;
      /* SI: konfirmasi + pencocokan (ke pembuat dan pemilik postingan serupa) + poin */
      try {
        var b = db.batch(), n0 = notifDoc(me.id, 'submitted', doc._id, null, { type: 'need', name: doc.name, loc: doc.location }); b.set(n0.ref, n0.data);
        SI.findMatches(doc, C.items).forEach(function (m) {
          var o = m.item;
          var a1 = notifDoc(me.id, 'match', o._id, m.score, { srcId: doc._id, src: doc.name, other: o.name, otherLoc: o.location, otherStatus: 'need', otherSss: o.sss, why: m.why }); b.set(a1.ref, a1.data);
          var a2 = notifDoc(o.reporterId, 'match', doc._id, m.score, { srcId: o._id, src: o.name, other: doc.name, otherLoc: doc.location, otherStatus: 'need', otherSss: doc.sss, why: m.why }); b.set(a2.ref, a2.data);
        });
        await b.commit();
        await onPostCreated(doc);
      } catch (e) { }
      if (knownItems) knownItems[doc._id] = 1;
      return itemOut(doc);
    },
    resolveItem: async function (id, partnerId) {
      guard();
      var it = rawItem(id); if (!it) throw fail('Postingan tidak ditemukan', 404);
      if (it.reporterId !== me.id) throw fail('Hanya pembuat postingan yang boleh melakukan ini', 403);
      if (it.resolved) throw fail('Postingan ini sudah selesai', 409);
      var partnerName = null;
      if (partnerId) {
        if (partnerId === me.id) throw fail('Pilih orang yang pernah menghubungimu lewat chat di postingan ini');
        var cv = C.convs.filter(function (c) { return c.itemId === id && c.otherId === partnerId; })[0];
        var okMsg = false;
        if (cv) { var s = await wrap(function () { return col('conversations').doc(cv._id).collection('messages').where('senderId', '==', partnerId).limit(1).get(); }); okMsg = !s.empty; }
        if (!okMsg) throw fail('Pilih orang yang pernah menghubungimu lewat chat di postingan ini');
        partnerName = cv.otherName;
      }
      var t = now(), b = db.batch();
      b.update(col('items').doc(id), { resolved: true, partnerId: partnerId || null, partnerName: partnerName, resolvedAt: t });
      try { var lv = await col('items').doc(id).collection('live').get(); lv.forEach(function (d) { b.delete(d.ref); }); } catch (e) { }
      await wrap(function () { return b.commit(); });
      Object.assign(it, { resolved: true, partnerId: partnerId || null, partnerName: partnerName, resolvedAt: t });
      var capped = false; try { capped = await onResolved(it, partnerId || null, t); } catch (e) { }
      return { item: itemOut(it), capped: capped };
    },
    deleteItem: async function (id) {
      guard();
      var it = rawItem(id); if (it && it.reporterId !== me.id) throw fail('Hanya pembuat postingan yang boleh melakukan ini', 403);
      try { var lv = await col('items').doc(id).collection('live').get(); var b = db.batch(); lv.forEach(function (d) { b.delete(d.ref); }); await b.commit(); } catch (e) { }
      await wrap(function () { return col('items').doc(id).delete(); });
      return { ok: true };
    },
    collab: async function (id) {
      var it = rawItem(id); if (!it) throw fail('Postingan tidak ditemukan', 404);
      return SI.findMatches(it, C.items).map(function (m) {
        var o = m.item, d = SI.dist(it, o);
        return { id: o._id, name: o.name, status: 'need', sss: o.sss, icon: CATS[o.category] || o.icon, by: o.reporterName, byId: o.reporterId, score: Math.round(m.score * 100) / 100, distanceM: d === null ? null : Math.round(d) };
      });
    },
    rate: async function (id, stars, comment) {
      guard();
      var it = rawItem(id); if (!it) throw fail('Postingan tidak ditemukan', 404);
      if (it.reporterId !== me.id) throw fail('Hanya pembuat postingan yang boleh melakukan ini', 403);
      if (!it.resolved) throw fail('Tutup postingan dulu sebelum memberi rating', 409);
      if (!it.partnerId) throw fail('Tidak ada penolong untuk dinilai');
      if (it.rating) throw fail('Rating sudah pernah diberikan', 409);
      stars = parseInt(stars, 10); if (!(stars >= 1 && stars <= 5)) throw fail('Rating harus 1 sampai 5 bintang');
      var c = cleanText(comment || '', true); if (c.length > 200) throw fail('Ucapan maksimal 200 karakter');
      var t = now(), b = db.batch();
      b.update(col('items').doc(id), { rating: stars, ratingComment: c, ratedAt: t });
      b.update(col('users').doc(it.partnerId), { ratingSum: FV.increment(stars), ratingCount: FV.increment(1) });
      var n = notifDoc(it.partnerId, 'thanks', id, null, { from: me.name, stars: stars, comment: c, name: it.name }); b.set(n.ref, n.data);
      var pts = stars >= 5 ? 3 : (stars === 4 ? 2 : 0);
      if (pts > 0 && pairCount(me.id, it.partnerId, t - 86400000, id) < 2) await award(b, it.partnerId, pts, 'rating_good', it);
      await wrap(function () { return b.commit(); });
      it.rating = stars; it.ratingComment = c;
      return itemOut(it);
    },

    /* ---------- lokasi langsung penolong ---------- */
    liveUpdate: async function (id, lat, lng) {
      guard();
      var it = rawItem(id); if (!it) throw fail('Postingan tidak ditemukan', 404);
      if (it.reporterId === me.id) throw fail('Pembuat postingan tidak perlu membagikan lokasi', 403);
      if (it.resolved) throw fail('Postingan ini sudah selesai', 409);
      if (!validLatLng(lat, lng)) throw fail('Lokasi tidak valid');
      await wrap(function () { return col('items').doc(id).collection('live').doc(me.id).set({ name: me.name, lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5, updatedAt: now() }); });
      if (!liveStarted[id]) { liveStarted[id] = 1; var n = notifDoc(it.reporterId, 'otw', id, null, { from: me.name, name: it.name }); n.ref.set(n.data).catch(function () { }); }
      return { ok: true };
    },
    liveStop: async function (id) { delete liveStarted[id]; try { await col('items').doc(id).collection('live').doc(me.id).delete(); } catch (e) { } return { ok: true }; },
    liveHelpers: async function (id) {
      if (liveId !== id) {
        if (liveUnsub) { try { liveUnsub(); } catch (e) { } }
        liveId = id; liveCache = {}; var first = false;
        liveFirst = new Promise(function (res) {
          liveUnsub = col('items').doc(id).collection('live').onSnapshot(function (snap) { var m = {}; snap.forEach(function (d) { m[d.id] = d.data(); }); liveCache = m; if (!first) { first = true; res(); } }, function () { if (!first) { first = true; res(); } });
        });
      }
      await Promise.race([liveFirst, new Promise(function (r) { setTimeout(r, 3000); })]);
      var t = now();
      return Object.keys(liveCache).map(function (uid) { var l = liveCache[uid]; return { id: uid, name: l.name, lat: l.lat, lng: l.lng, ageSec: Math.max(0, Math.round((t - l.updatedAt) / 1000)), _t: l.updatedAt }; })
        .filter(function (h) { return t - h._t <= 180000; });
    },

    /* ---------- notifikasi ---------- */
    listNotifications: async function () {
      if (!me) throw fail('Belum masuk', 401);
      return C.notifs.map(notifOut).concat(localNotifs.map(notifOut)).sort(function (a, b) { return b.ts - a.ts; });
    },
    markNotificationsRead: async function () {
      localNotifs.forEach(function (n) { n.read = true; });
      var un = C.notifs.filter(function (n) { return !n.read; }).slice(0, 40); if (!un.length || isDown()) return { ok: true };
      var b = db.batch(); un.forEach(function (n) { b.update(meRef().collection('notifications').doc(n._id), { read: true }); });
      un.forEach(function (n) { n.read = true; });
      await wrap(function () { return b.commit(); }); return { ok: true };
    },
    deleteNotification: async function (id) {
      if (String(id).indexOf('sos_') === 0) { localNotifs = localNotifs.filter(function (n) { return n._id !== id; }); return { ok: true }; }
      await wrap(function () { return meRef().collection('notifications').doc(id).delete(); }); return { ok: true };
    },

    /* ---------- reputasi ---------- */
    reputation: async function () {
      if (!me) throw fail('Belum masuk', 401);
      var d = C.meDoc || { points: 0, ratingSum: 0, ratingCount: 0 }, t = now();
      if (t - C.boardAt > 60000 && !isDown()) {
        C.boardAt = t;
        try { var s = await col('users').orderBy('points', 'desc').limit(5).get(); var l = []; s.forEach(function (x) { var o = x.data(); C.users[x.id] = Object.assign(C.users[x.id] || {}, o); l.push({ id: x.id, name: o.name, points: o.points || 0, me: x.id === me.id }); }); C.board = l; } catch (e) { }
      }
      var thanks = C.notifs.filter(function (n) { return n.kind === 'thanks'; }).slice(0, 3).map(function (n) { return { from: n.data.from, stars: n.data.stars, comment: n.data.comment || '', item: n.data.name, ts: n.ts }; });
      var pts = d.points || 0;
      return {
        points: pts, level: level(pts),
        events: C.events.slice(0, 15).map(function (e) { return { delta: e.delta, reason: e.reason, itemId: e.itemId || null, ts: e.ts }; }),
        rating: { avg: d.ratingCount ? Math.round(d.ratingSum / d.ratingCount * 10) / 10 : 0, count: d.ratingCount || 0 },
        thanks: thanks, leaderboard: C.board.map(function (x) { x.me = x.id === me.id; return x; })
      };
    },

    /* ---------- chat ---------- */
    chats: async function () {
      if (!me) throw fail('Belum masuk', 401);
      return C.convs.slice().sort(function (a, b) { return (b.lastTs || b.createdAt || 0) - (a.lastTs || a.createdAt || 0); }).map(chatOut);
    },
    openChat: async function (itemId) {
      guard();
      var it = rawItem(itemId); if (!it) throw fail('Postingan tidak ditemukan', 404);
      if (it.reporterId === me.id) throw fail('Kamu tidak bisa chat dengan dirimu sendiri', 403);
      var cid = itemId + '_' + me.id, ex = C.convs.filter(function (c) { return c._id === cid; })[0];
      if (ex) return chatOut(ex);
      var s = await wrap(function () { return col('conversations').doc(cid).get(); });
      if (s.exists) { var o = s.data(); o._id = cid; return chatOut(o); }
      if (it.resolved) throw fail('Postingan ini sudah selesai', 409);
      var doc = { itemId: itemId, itemName: it.name, itemIcon: CATS[it.category] || it.icon, ownerId: it.reporterId, ownerName: it.reporterName, otherId: me.id, otherName: me.name,
        participants: [it.reporterId, me.id], lastType: null, lastBody: null, lastTs: null, unread: {}, seen: {}, createdAt: now() };
      await wrap(function () { return col('conversations').doc(cid).set(doc); });
      doc._id = cid; C.convs.push(doc); return chatOut(doc);
    },
    chatMessages: async function (chatId, after) {
      if (!me) throw fail('Belum masuk', 401);
      var cv = C.convs.filter(function (c) { return c._id === chatId; })[0];
      if (!cv) { var s = await wrap(function () { return col('conversations').doc(chatId).get(); }); if (!s.exists) throw fail('Chat tidak ditemukan', 404); cv = s.data(); cv._id = chatId; C.convs.push(cv); }
      if (!msgUnsub[chatId]) {
        msgCache[chatId] = []; var got = false;
        msgFirst[chatId] = new Promise(function (res) {
          msgUnsub[chatId] = col('conversations').doc(chatId).collection('messages').orderBy('ts').limit(300).onSnapshot(function (snap) { var l = []; snap.forEach(function (d) { l.push(d.data()); }); msgCache[chatId] = l; if (!got) { got = true; res(); } }, function () { if (!got) { got = true; res(); } });
        });
      }
      await Promise.race([msgFirst[chatId], new Promise(function (r) { setTimeout(r, 4000); })]);
      var t = now(), unread = (cv.unread && cv.unread[me.id]) || 0;
      if ((unread > 0 || t - (seenWrite[chatId] || 0) > 8000) && !isDown()) {      /* tandai sudah dibaca + "sedang membuka chat" */
        seenWrite[chatId] = t; var up = {}; up['seen.' + me.id] = t; up['unread.' + me.id] = 0;
        col('conversations').doc(chatId).update(up).catch(function () { });
        cv.seen = cv.seen || {}; cv.seen[me.id] = t; cv.unread = cv.unread || {}; cv.unread[me.id] = 0;
      }
      var msgs = (msgCache[chatId] || []).filter(function (m) { return m.mid > (after || 0); }).map(function (m) { return msgOut(m, cv); });
      return { chat: chatOut(cv), messages: msgs };
    },
    sendChat: async function (chatId, payload) {
      guard();
      var cv = C.convs.filter(function (c) { return c._id === chatId; })[0]; if (!cv) throw fail('Chat tidak ditemukan', 404);
      var t = now(); sentTimes = sentTimes.filter(function (x) { return t - x < 60000; });
      if (sentTimes.length >= 30) throw fail('Terlalu banyak pesan. Pelan-pelan dulu.', 429);
      var type = payload.type || 'text', body = null, media = null, lat = null, lng = null, dur = null;
      if (['text', 'image', 'location', 'voice'].indexOf(type) < 0) throw fail('Jenis pesan tidak valid');
      if (type === 'text') body = txt(payload.text, 'Pesan', 1, 1000, true);
      else if (type === 'image') {
        if (typeof payload.photo !== 'string' || payload.photo.indexOf('data:image/jpeg;base64,') !== 0) throw fail('Foto harus berformat JPEG');
        if (payload.photo.length > MAX_PHOTO) throw fail('Ukuran foto terlalu besar'); media = payload.photo;
        body = (payload.text || '') === '' ? null : txt(payload.text, 'Keterangan', 1, 200, true);
      } else if (type === 'location') {
        if (!validLatLng(payload.lat, payload.lng)) throw fail('Lokasi tidak valid'); lat = Math.round(payload.lat * 1e5) / 1e5; lng = Math.round(payload.lng * 1e5) / 1e5;
      } else {
        dur = parseInt(payload.duration, 10); if (!(dur >= 1 && dur <= 120)) throw fail('Durasi voice note tidak valid');
        if (typeof payload.audio !== 'string' || payload.audio.indexOf('data:audio') !== 0) throw fail('Data suara tidak valid');
        if (payload.audio.length > MAX_VOICE) throw fail('Voice note terlalu besar (maks sekitar 30 detik)'); media = payload.audio;
      }
      var last = (msgCache[chatId] || []).slice(-1)[0], ts = Math.max(t, last ? last.ts + 1 : 0);
      var m = { senderId: me.id, type: type, body: body, media: media, lat: lat, lng: lng, durationS: dur, ts: ts, mid: ts * 1000 + hash1000(me.id), createdAt: t };
      var peer = cv.ownerId === me.id ? cv.otherId : cv.ownerId, b = db.batch();
      b.set(col('conversations').doc(chatId).collection('messages').doc(), m);
      var up = { lastType: type, lastBody: body, lastTs: ts }; up['unread.' + peer] = FV.increment(1);
      b.update(col('conversations').doc(chatId), up);
      var peerSeen = (cv.seen && cv.seen[peer]) || 0;
      if (t - peerSeen >= 10000) {      /* beri tahu lawan bicara, kecuali dia sedang membuka chat ini */
        var n = notifDoc(peer, 'chat', cv.itemId, null, { chatId: chatId, from: me.name, item: cv.itemName, mtype: type, preview: type === 'text' ? String(body).slice(0, 80) : '' }, 'chat_' + chatId);
        b.set(n.ref, n.data);
      }
      await wrap(function () { return b.commit(); });
      sentTimes.push(t);
      (msgCache[chatId] = msgCache[chatId] || []).push(m);
      return msgOut(m, cv);
    },
    transcribe: async function () { throw fail('Transkrip voice note tidak tersedia di versi Firebase gratis (butuh server).'); },

    /* ---------- kehadiran (online) ---------- */
    heartbeat: async function () {
      if (!me) throw fail('Belum masuk', 401);
      guard(); var t = now();
      if (t - lastBeat > 80000) { lastBeat = t; try { await meRef().update({ lastSeen: t }); } catch (e) { } }
      if (t - C.usersAt > 80000) {
        C.usersAt = t;
        try { var s = await col('users').where('lastSeen', '>', t - 900000).limit(60).get(); C.presence = []; s.forEach(function (d) { var o = d.data(); C.users[d.id] = Object.assign(C.users[d.id] || {}, o); C.presence.push(d.id); }); }
        catch (e) { throw fbError(e); }
      }
      var ids = (C.presence || []).slice(); if (ids.indexOf(me.id) < 0) ids.push(me.id);
      var users = ids.map(function (id) {
        var o = C.users[id] || {}, ago = id === me.id ? 0 : Math.max(0, Math.round((now() - (o.lastSeen || 0)) / 1000));
        return { id: id, name: o.name || (id === me.id ? me.name : '?'), online: ago <= 150, agoSec: ago, me: id === me.id };
      });
      return { users: users, onlineCount: users.filter(function (u) { return u.online; }).length };
    }
  };
  init();
})(window);
