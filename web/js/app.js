(function(){
  var currentDetailId = null;
  var items = [];
  var reportType = 'need', reportCat = 'montir', reportSss = 'someone', reportPos = null, reportVeh = 'motor', reportUrgent = false, reportColor = '';
  var activeFilter = 'all';
  var photoData = null;
  var currentTab = 'home';
  var firstRender = true;
  var toastTimer = null;

  /* Kategori bantuan di jalan. sss = tebakan awal Someone / Something / Somewhere untuk kategori itu. */
  var CATS = {
    montir:     {icon:'\uD83D\uDD27',             id:'Montir',    en:'Mechanic',  sss:'someone'},
    bengkel:    {icon:'\uD83D\uDEE0\uFE0F',       id:'Bengkel',   en:'Workshop',  sss:'somewhere'},
    bensin:     {icon:'\u26FD',                   id:'Bensin',    en:'Fuel',      sss:'something'},
    pengendara: {icon:'\uD83D\uDE97',             id:'Pengendara', en:'Driver',   sss:'someone'},
    derek:      {icon:'\u26D3\uFE0F',             id:'Derek',     en:'Towing',    sss:'someone'},
    medis:      {icon:'\uD83E\uDE79',             id:'Medis / P3K', en:'First aid', sss:'someone'},
    istirahat:  {icon:'\uD83D\uDEBB',             id:'Istirahat', en:'Rest stop', sss:'somewhere'},
    lainnya:    {icon:'\uD83C\uDD98',             id:'Lainnya',   en:'Other',     sss:'someone'}
  };
    var VEHICLES = {motor:{icon:'\uD83C\uDFCD\uFE0F', id:'Motor'}, mobil:{icon:'\uD83D\uDE97', id:'Mobil'}, lainnya:{icon:'\uD83D\uDE9B', id:'Lainnya'}};
  var COLORS = {hitam:{id:'Hitam',hex:'#222428'}, putih:{id:'Putih',hex:'#FFFFFF'}, silver:{id:'Silver / abu',hex:'#BFC5CC'}, merah:{id:'Merah',hex:'#E03B2F'}, biru:{id:'Biru',hex:'#2F6FE0'},
    hijau:{id:'Hijau',hex:'#2F9F5B'}, kuning:{id:'Kuning',hex:'#F2C230'}, coklat:{id:'Coklat',hex:'#8A5A33'}, oranye:{id:'Oranye',hex:'#F08A24'}, lainnya:{id:'Warna lain',hex:'#9A9AA5'}};
  function colName(c){ return COLORS[c] ? COLORS[c].id.toLowerCase() : ''; }
  function vehLabel(v){ return (VEHICLES[v] || VEHICLES.motor).id; }
  function fixIcon(it){ if(it && CATS[it.cat]) it.icon = CATS[it.cat].icon; return it; }   /* ikon selalu mengikuti kategori */
  var SSS_LABEL = {someone:['Seseorang','Someone'], something:['Sesuatu','Something'], somewhere:['Tempat','Somewhere']};
  function catLabel(c){ var k = CATS[c] || CATS.montir; return prefs.lang==='id' ? k.id : k.en; }
  function sssLabel(s){ return (SSS_LABEL[s] || SSS_LABEL.someone)[prefs.lang==='id' ? 0 : 1]; }

  var PHOTO_HINT =
    '<span class="hint"><svg width="26" height="24" viewBox="0 0 26 24" fill="none"><path d="M3 8.5C3 7.4 3.9 6.5 5 6.5H7.2L8.6 4.3C8.9 3.8 9.4 3.5 10 3.5H16C16.6 3.5 17.1 3.8 17.4 4.3L18.8 6.5H21C22.1 6.5 23 7.4 23 8.5V19C23 20.1 22.1 21 21 21H5C3.9 21 3 20.1 3 19V8.5Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="13" cy="13.5" r="3.6" stroke="currentColor" stroke-width="1.8"/></svg>Tambah foto<small>Membantu penolong memahami situasinya</small></span>' +
    '<input type="file" accept="image/*" id="photoInput">';

  var PIN_SVG = '<svg width="14" height="16" viewBox="0 0 14 16" fill="none"><path d="M7 15C7 15 12.5 10.3 12.5 6.3C12.5 3.4 10 1.3 7 1.3C4 1.3 1.5 3.4 1.5 6.3C1.5 10.3 7 15 7 15Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="7" cy="6.3" r="2" stroke="currentColor" stroke-width="1.7"/></svg>';

  /* ---------- data layer: shared database via PHP API (see js/model/api.js) ---------- */
  var pendingItemDel = {}, itemsSig = '';
  var nearOn = false, userPos = null;        /* mode "terdekat dulu" (GPS) */
  /* Alasan "SI" lokal memberi poin + / -   [EN, ID] */
  var REP_REASONS = {
    post_quality:  ['Good post (photo, details and GPS help others)', 'Postingan bagus (foto, detail, GPS membantu orang lain)'],
    duplicate:     ['Looks like a duplicate of your recent post', 'Mirip postinganmu yang baru (duplikat)'],
    low_quality:   ['The title looks like gibberish', 'Judul terlihat asal-asalan'],
    rapid_posting: ['Too many posts in a short time', 'Terlalu banyak postingan dalam waktu singkat'],
    helped:        ['You helped someone on the road', 'Kamu menolong orang di jalan'],
    fast_help:     ['Fast response: helped within 60 minutes', 'Respons cepat: menolong dalam 60 menit'],
    closed_loop:   ['Thanks for closing your post', 'Terima kasih sudah menutup postinganmu'],
    rating_good:   ['Good rating from the person you helped', 'Rating bagus dari orang yang kamu tolong']
  };
  function itemDist(it){ return (userPos && it.lat!=null && it.lng!=null) ? Geo.dist(userPos, {lat:it.lat, lng:it.lng}) : null; }
  function distCmp(a, b){
    var da = itemDist(a), db = itemDist(b);
    if(da===null && db===null) return (b.ts||0)-(a.ts||0);
    if(da===null) return 1; if(db===null) return -1;
    return da - db;
  }
  function distTag(it){
    var d = nearOn ? itemDist(it) : null;
    return d===null ? '' : '<span class="ethtag" style="color:#1E7A48;background:rgba(47,143,91,.14)">📍 '+Geo.fmt(d)+'</span>';
  }
  function find(id){ return items.filter(function(i){ return i.id===id; })[0]; }
  function replaceItem(u){
    fixIcon(u);
    items = items.some(function(i){ return i.id===u.id; }) ? items.map(function(i){ return i.id===u.id ? u : i; }) : [u].concat(items);
    itemsSig = '';
  }
  function errText(e){ return (e && e.message) ? e.message : 'Terjadi kesalahan'; }
  async function refreshItems(force){
    var list;
    try{ list = await Model.listItems(); }catch(e){ Net.mark(e); return false; }
    Net.ok();
    list = list.filter(function(i){ return !pendingItemDel[i.id]; }).map(fixIcon);
    var sig = JSON.stringify(list);
    if(sig===itemsSig && !force) return false;
    itemsSig = sig; items = list; Net.cacheItems(list);
    renderList();
    if(currentTab==='detail' && currentDetailId){
      if(find(currentDetailId)) openDetail(currentDetailId); else showTab('home');
    }
    return true;
  }

  var TAB_INDEX = {home:0, report:1, chats:2, notif:3};

  function showTab(tab){
    var prev = currentTab;
    var hl = tab==='detail' ? 'home' : (tab==='chat' ? 'chats' : tab);

    document.querySelectorAll('.tabbtn').forEach(function(b){
      b.classList.toggle('on', b.dataset.tab===hl);
    });
    document.getElementById('tabbar').style.setProperty('--ti', TAB_INDEX[hl]);

    if(tab===prev) return;
    currentTab = tab;
    if(tab==='notif'){ renderNotifs(); markAllRead(); }
    if(tab==='chats' && typeof Chat!=='undefined'){ Chat.renderList(); Chat.refreshList(); }
    document.querySelector('.screen').classList.toggle('chatting', tab==='chat');   /* sembunyikan tab bar di layar percakapan */
    if(typeof syncTop==='function'){ syncTop(); updateEdge(); }

    var deep = (tab==='detail' || tab==='chat');
    var anim = deep ? 'in-right' : ((prev==='detail' || prev==='chat') ? 'in-left' : 'in-fade');
    ['home','report','detail','notif','chats','chat'].forEach(function(t){
      var p = document.getElementById('panel-'+t);
      p.classList.remove('in-fade','in-right','in-left');
      var on = (t===tab);
      p.classList.toggle('active', on);
      if(on) p.classList.add(anim);
    });
    if(typeof updateEdge==='function'){ updateEdge(); accum = 0; setMini(false); }
  }

  function escapeHtml(s){
    return String(s).replace(/[&<>"']/g, function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }

  /* Foto disimpan sebagai teks kecil di Firestore (gratis, tanpa Cloud Storage): usahakan <= ~250 KB */
  function fitJpeg(cv){
    var q = .72, out = cv.toDataURL('image/jpeg', q);
    while(out.length > 250000 && q > .35){ q -= .1; out = cv.toDataURL('image/jpeg', q); }
    if(out.length > 250000){
      var c2 = document.createElement('canvas'); c2.width = Math.round(cv.width*.7); c2.height = Math.round(cv.height*.7);
      c2.getContext('2d').drawImage(cv, 0, 0, c2.width, c2.height); out = c2.toDataURL('image/jpeg', .6);
    }
    return out;
  }
  function whenOf(it){ return it.ts ? timeAgo(it.ts) : it.time; }
  function statusOf(it){ return it.resolved ? 'resolved' : it.status; }
  function badgeHtml(it){
    var s = statusOf(it);
    var label = s==='resolved' ? 'Selesai' : (s==='offer' ? 'Siap bantu' : 'Butuh');
    return '<span class="badge '+s+'">'+label+'</span>';
  }
  function vehTag(it){
    var v = VEHICLES[it.vehicle] || VEHICLES.motor, c = COLORS[it.color];
    return '<span class="sss-tag">'+(c ? '<i class="cdot" style="background:'+c.hex+'"></i>' : v.icon+' ')+escapeHtml(v.id+(c ? ' '+c.id.split(' ')[0].toLowerCase() : ''))+'</span>';
  }
  function sssTag(it){ return (it.urgent && !it.resolved ? '<span class="sss-tag urg">DARURAT</span>' : '') + '<span class="sss-tag'+(it.status==='need'?' q':'')+'">'+escapeHtml(sssLabel(it.sss))+'</span>'; }

  function dayKey(it){
    if(!it.ts) return 'Sebelumnya';
    var a = new Date(); a.setHours(0,0,0,0);
    var b = new Date(it.ts); b.setHours(0,0,0,0);
    return dayLabel(Math.max(0, Math.round((a-b)/86400000)));
  }
  function renderList(){
    var list = document.getElementById('list');
    var q = document.getElementById('searchInput').value.trim().toLowerCase();
    var filtered = items.filter(function(it){
      var matchFilter = activeFilter==='all' ||
        (activeFilter==='resolved' ? it.resolved : (it.status===activeFilter && !it.resolved));
      var matchQuery = !q || it.name.toLowerCase().indexOf(q)>-1 || it.location.toLowerCase().indexOf(q)>-1 || catLabel(it.cat).toLowerCase().indexOf(q)>-1;
      return matchFilter && matchQuery;
    });
    renderBrief();
    if(filtered.length===0){
      list.innerHTML = '<div class="empty"><span class="big">\uD83D\uDEE3\uFE0F</span>Belum ada postingan yang cocok.<br>Coba kata kunci lain atau ganti filter.</div>';
      return;
    }
    var animate = firstRender;
    firstRender = false;
    if(nearOn && userPos) filtered.sort(distCmp); else filtered.sort(function(x,y){ return (y.ts||0)-(x.ts||0); });
    var groups = [], gmap = {}, n = 0;
    filtered.forEach(function(it){
      var k = (nearOn && userPos) ? 'Terdekat dulu' : dayKey(it);
      if(!gmap[k]){ gmap[k] = {label:k, items:[]}; groups.push(gmap[k]); }
      gmap[k].items.push(it);
    });
    list.innerHTML = groups.map(function(g){
      return '<section class="dgroup"><div class="dhead">'+escapeHtml(g.label)+'</div>' + g.items.map(function(it){
        var thumb = it.photo ? '<img src="'+escapeHtml(it.photo)+'" alt="">' : it.icon;
        var delay = animate ? ' style="animation-delay:'+(120 + (n++)*70)+'ms"' : '';
        var w = it.resolved ? 75 : 150;
        var act = (it.resolved ? '' : '<button class="sw-ret" data-act="ret">Selesai</button>') + '<button class="sw-del" data-act="del">Hapus</button>';
        /* tombol geser hanya ada di postingan SAYA (server menerapkan aturan yang sama) */
        var swipe = it.mine ? '<div class="swact"><div class="swin" style="--w:'+w+'px">'+act+'</div></div>' : '';
        return '<div class="swrap'+(animate ? ' rise' : '')+'"'+delay+' data-id="'+it.id+'" data-w="'+w+'" data-mine="'+(it.mine?1:0)+'">' + swipe +
          '<button class="rowcard" data-id="'+it.id+'">' +
            '<div class="thumb t-'+statusOf(it)+'">'+thumb+'</div>' +
            '<div class="info"><p class="t1">'+escapeHtml(it.name)+'</p>' +
            '<p class="t2">'+sssTag(it)+vehTag(it)+distTag(it)+(it.mine ? '<span class="ethtag" style="color:var(--green-deep);background:rgba(47,143,91,.14)">Kamu</span>' : '')+escapeHtml(it.location)+' · '+escapeHtml(whenOf(it))+'</p></div>' +
            badgeHtml(it) +
          '</button></div>';
      }).join('') + '</section>';
    }).join('') + '<p class="hintline">Geser ke kiri pada postinganmu untuk menandai selesai / menghapus</p>';
    Array.prototype.forEach.call(list.querySelectorAll('.swrap'), function(wrap){
      var id = wrap.dataset.id;
      var card = wrap.querySelector('.rowcard');
      card.addEventListener('click', function(){
        if(suppressClick) return;
        if(wrap._open && wrap._open()){ wrap._close(); return; }
        openDetail(id);
      });
      attachLongPress(card, id);
      if(wrap.querySelector('.swact')) attachSwipe(wrap, id);
    });
  }

  /* long press -> action sheet */
  var suppressClick = false;
  var pendingDeleteId = null;
  function attachLongPress(card, id){
    var timer = null, sx = 0, sy = 0;
    function cancel(){ clearTimeout(timer); card.classList.remove('pressing'); }
    card.addEventListener('pointerdown', function(e){
      if(e.button > 0) return;
      suppressClick = false;
      sx = e.clientX; sy = e.clientY;
      card.classList.add('pressing');
      timer = setTimeout(function(){
        suppressClick = true;
        card.classList.remove('pressing');
        try{ if(navigator.vibrate) navigator.vibrate(12); }catch(err){}
        openSheet(id);
      }, 500);
    });
    card.addEventListener('pointermove', function(e){
      if(Math.abs(e.clientX-sx) > 8 || Math.abs(e.clientY-sy) > 8) cancel();
    });
    card.addEventListener('pointerup', function(){
      cancel();
      if(suppressClick) setTimeout(function(){ suppressClick = false; }, 300);
    });
    card.addEventListener('pointerleave', cancel);
    card.addEventListener('pointercancel', cancel);
    card.addEventListener('contextmenu', function(e){ e.preventDefault(); });
  }
  /* swipe actions */
  var openWrap = null;
  document.addEventListener('pointerdown', function(e){
    if(openWrap && !openWrap.contains(e.target)){ openWrap._close(); }
  });
  function attachSwipe(wrap, id){
    var W = parseInt(wrap.dataset.w,10), cur = 0, x0 = 0, y0 = 0, s0 = 0, track = false, drag = false;
    function set(v){ cur = v; wrap.style.setProperty('--sx', v+'px'); }
    wrap._open = function(){ return cur < -4; };
    wrap._close = function(){ set(0); if(openWrap===wrap) openWrap = null; };
    wrap.addEventListener('pointerdown', function(e){
      if(e.button > 0 || e.target.closest('.swact')) return; /* swipe works with touch, pen, and mouse drag */
      suppressClick = false;
      x0 = e.clientX; y0 = e.clientY; s0 = cur; track = true; drag = false;
    });
    wrap.addEventListener('pointermove', function(e){
      if(!track) return;
      var dx = e.clientX - x0, dy = e.clientY - y0;
      if(!drag){
        if(Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)){
          drag = true; wrap.classList.add('dragging');
          try{ wrap.setPointerCapture(e.pointerId); }catch(err){}
        } else return;
      }
      var v = s0 + dx;
      if(v > 0) v = v * .2;
      else if(v < -W) v = -W + (v + W) * .25;
      set(v);
    });
    function end(){
      if(!track) return;
      track = false;
      if(!drag) return;
      drag = false; wrap.classList.remove('dragging');
      if(cur < -W * .4){
        if(openWrap && openWrap !== wrap) openWrap._close();
        set(-W); openWrap = wrap;
      } else { wrap._close(); }
      suppressClick = true;
      setTimeout(function(){ suppressClick = false; }, 300);
    }
    wrap.addEventListener('pointerup', end);
    wrap.addEventListener('pointercancel', end);
    wrap.querySelector('.swact').addEventListener('click', function(e){
      var b = e.target.closest('button');
      if(!b) return;
      if(b.dataset.act === 'del') removeItem(id); else askResolve(id);
    });
  }
  /* Menutup postingan. Bila ada orang yang chat denganmu, pilih siapa yang membantu supaya SI bisa membagikan poin. */
  function askResolve(id){
    var it = find(id);
    if(!it || !it.mine || it.resolved) return;
    var cands = Chat.partnersFor(id);
    if(!cands.length){ doResolve(id, null); return; }
    var need = it.status==='need';
    document.getElementById('helperTitle').textContent = need ? 'Siapa yang membantumu?' : 'Siapa yang kamu bantu?';
    document.getElementById('helperNote').textContent = 'Poin menolong diberikan oleh SI setelah dicek: orang itu harus pernah chat denganmu di postingan ini.';
    document.getElementById('helperList').innerHTML = cands.map(function(c){
      return '<button class="helprow" data-pid="'+c.peerId+'"><div class="avatar">'+escapeHtml((c.peerName||'?').charAt(0).toUpperCase())+'</div><div><b>'+escapeHtml(c.peerName)+'</b><small>'+(need?'Penolong':'Yang ditolong')+'</small></div><span class="go">Pilih</span></button>';
    }).join('') + '<button class="helprow" data-pid=""><div class="avatar">\u2013</div><div><b>Bukan salah satu dari mereka</b><small>Dibantu orang lain / selesai sendiri</small></div></button>';
    var sh = document.getElementById('helperSheet'); sh.classList.add('open'); sh.setAttribute('aria-hidden','false');
    document.getElementById('helperList').onclick = function(e){
      var b = e.target.closest('.helprow'); if(!b) return;
      closeHelper(); doResolve(id, b.dataset.pid ? b.dataset.pid : null);
    };
  }
  function closeHelper(){ var sh = document.getElementById('helperSheet'); sh.classList.remove('open'); sh.setAttribute('aria-hidden','true'); }
  document.getElementById('helperBg').addEventListener('click', closeHelper);
  document.getElementById('helperCancel').addEventListener('click', closeHelper);
  async function doResolve(id, partnerId){
    try{
      var r = await Model.resolveItem(id, partnerId);
      replaceItem(r.item); renderList();
      if(currentTab==='detail') openDetail(id);
      showToast(r.capped ? 'Selesai. Poin tidak ditambah (batas harian / pasangan sama)' : (partnerId ? 'Selesai. Terima kasih sudah saling membantu!' : 'Postingan ditandai selesai'));
      if(partnerId && r.item.status==='need') Rate.open(r.item);
      refreshNotifs(); Reputation.refresh();
    }catch(e){ showToast(errText(e)); }
  }
  function removeItem(id){
    var idx = items.findIndex(function(i){ return i.id===id; });
    var removed = items[idx];
    if(!removed) return;
    if(!removed.mine){ showToast('Hanya pembuat yang bisa menghapus postingan ini'); return; }
    items = items.filter(function(i){ return i.id!==id; });
    pendingItemDel[id] = 1; itemsSig = '';
    renderList();
    var timer = setTimeout(async function(){      /* kirim ke server setelah masa Urungkan habis */
      try{ await Model.deleteItem(id); delete pendingItemDel[id]; }
      catch(e){ delete pendingItemDel[id]; items.splice(Math.min(idx, items.length), 0, removed); itemsSig=''; renderList(); showToast(errText(e)); }
    }, 4600);
    showToast('Postingan dihapus', function(){
      clearTimeout(timer); delete pendingItemDel[id];
      items.splice(Math.min(idx, items.length), 0, removed); itemsSig=''; renderList();
    });
  }
  function openSheet(id){
    var it = items.filter(function(i){ return i.id===id; })[0];
    if(!it) return;
    if(!it.mine){ showToast('Hanya pembuat yang bisa menghapus postingan ini'); return; }
    pendingDeleteId = id;
    document.getElementById('sheetTitle').textContent = it.name;
    var sh = document.getElementById('sheet');
    sh.classList.add('open');
    sh.setAttribute('aria-hidden','false');
  }
  function closeSheet(){
    var sh = document.getElementById('sheet');
    sh.classList.remove('open');
    sh.setAttribute('aria-hidden','true');
    pendingDeleteId = null;
  }
  document.getElementById('sheetBg').addEventListener('click', closeSheet);
  document.getElementById('sheetCancel').addEventListener('click', closeSheet);
  document.addEventListener('keydown', function(e){ if(e.key==='Escape') closeSheet(); });
  document.getElementById('sheetDelete').addEventListener('click', function(){
    if(pendingDeleteId===null) return;
    var id = pendingDeleteId;
    closeSheet();
    removeItem(id);
  });

  function openExternal(url){
    if(window.BDJNative && typeof window.BDJNative.openExternal==='function'){ window.BDJNative.openExternal(url); }
    else window.open(url, '_blank', 'noopener');
  }
  function openDetail(id){
    var it = find(id);
    if(!it) return;
    currentDetailId = id;
    var body = document.getElementById('detailBody');
    if(currentTab!=='detail') body.scrollTop = 0;
    var heroContent = it.photo ? '<img src="'+escapeHtml(it.photo)+'" alt="">' : '<span class="emo">'+it.icon+'</span>';
    var initial = escapeHtml((it.by||'?').charAt(0).toUpperCase());
    var on = Presence.isOnline(it.byId), need = it.status==='need';
    var actions;
    if(it.resolved && it.mine && need && it.partnerId && !it.rating) var rateBtn = '<button class="fullbtn primary" id="rateBtn" style="margin-top:10px">\u2B50 Beri rating &amp; ucapan terima kasih</button>';
    if(it.resolved) actions = '<button class="fullbtn disabled" disabled>\u2713 Sudah selesai'+(it.partner ? ' \u00B7 '+(need?'dibantu oleh ':'membantu ')+escapeHtml(it.partner) : '')+'</button>';
    else if(it.mine) actions = '<button class="fullbtn soft" id="markResolved">\u2713 '+(need?'Sudah dibantu / selesai':'Selesai membantu')+'</button>';
    else actions = '<button class="fullbtn primary" id="chatBtn">\uD83D\uDCAC '+(need?'Saya bisa bantu \u00B7 Chat':'Minta bantuan \u00B7 Chat')+'</button>' +
      (need ? '<button class="fullbtn soft" id="otwBtn" style="margin-top:10px">'+(Live.active(it.id) ? '\u23F9 Berhenti membagikan lokasi' : '\uD83D\uDE97 Saya menuju lokasi (bagikan lokasi langsung)')+'</button>' : '') +
      (waNumber(it.phone) ? '<button class="fullbtn soft" id="contactBtn" style="margin-top:10px">WhatsApp</button>' : '');
    if(it.mine && Chat.countFor(it.id) > 0) actions += '<button class="fullbtn soft" id="goChats" style="margin-top:10px">\uD83D\uDCAC Pesan untuk postingan ini ('+Chat.countFor(it.id)+')</button>';
    if(it.mine) actions += '<button class="fullbtn soft" id="delBtn" style="margin-top:10px;color:var(--coral)">Hapus postingan</button>';
    body.innerHTML =
      '<div class="hero t-'+statusOf(it)+'">'+heroContent+'</div>' +
      '<div class="detailtitle"><h2>'+escapeHtml(it.name)+'</h2>'+badgeHtml(it)+'</div>' +
      '<p class="metaline">'+sssTag(it)+'<span>'+escapeHtml(catLabel(it.cat))+' \u00B7 '+(need?'yang dibutuhkan: ':'yang ditawarkan: ')+escapeHtml(sssLabel(it.sss).toLowerCase())+' \u00B7 kendaraan: '+escapeHtml(vehLabel(it.vehicle)+(it.color ? ' '+colName(it.color) : ''))+'</span></p>' +
      '<p class="metaline">'+PIN_SVG+'<span>'+escapeHtml(it.location)+' \u00B7 '+escapeHtml(whenOf(it))+'</span></p>' +
      (it.lat!=null ? '<p class="metaline"><a href="#" id="mapLink" class="maplink">\uD83D\uDCCD Buka lokasi / rute di Maps</a></p>' : '') +
      '<p class="desc">'+escapeHtml(it.desc)+'</p>' +
      (it.rating ? '<p class="ratedline">Rating untuk penolong: <span class="st">'+'\u2605'.repeat(it.rating)+'\u2606'.repeat(5-it.rating)+'</span></p>' : '') +
      '<div class="personrow" data-uid="'+it.byId+'"><div class="avatar">'+initial+'<span class="dot'+(on?'':' off')+'" id="detDot"></span></div><div class="who"><span>Dibuat oleh '+escapeHtml(it.by)+(it.mine?' (kamu)':'')+'</span><em id="detPres" class="'+(on?'on':'')+'">'+escapeHtml(Presence.statusText(it.byId))+'</em><em class="trust">\u2B50 '+it.byPoints+' poin \u00B7 '+escapeHtml(it.byLevel)+'</em></div></div>' +
      '<div id="collabBox"></div><div id="liveBox"></div>' + actions + (typeof rateBtn !== 'undefined' ? rateBtn : '');
    var mr = document.getElementById('markResolved');
    if(mr) mr.addEventListener('click', function(){ askResolve(id); });
    var db = document.getElementById('delBtn');
    if(db) db.addEventListener('click', function(){ showTab('home'); removeItem(id); });
    var cb = document.getElementById('contactBtn');
    if(cb) cb.addEventListener('click', function(){
      var num = waNumber(it.phone);
      if(!num){ showToast('Postingan ini tidak punya nomor kontak'); return; }
      var msg = encodeURIComponent('Halo, saya lihat postingan "'+it.name+'" di Bantuan di Jalan.');
      openExternal('https://wa.me/'+num+'?text='+msg);
    });
    var chb = document.getElementById('chatBtn');
    if(chb) chb.addEventListener('click', function(){ Chat.openForItem(it); });
    var gcb = document.getElementById('goChats');
    if(gcb) gcb.addEventListener('click', function(){ showTab('chats'); });
    var ml = document.getElementById('mapLink');
    if(ml) ml.addEventListener('click', function(e){ e.preventDefault(); openExternal('https://www.google.com/maps/dir/?api=1&destination='+it.lat+','+it.lng); });
    var ob = document.getElementById('otwBtn');
    if(ob) ob.addEventListener('click', function(){ if(Live.active(id)) Live.stop(id); else Live.start(id); openDetail(id); });
    var rb = document.getElementById('rateBtn');
    if(rb) rb.addEventListener('click', function(){ Rate.open(it); });
    loadCollab(it); Live.renderOwner(it);
    showTab('detail');
  }

  var undoFn = null;
  function copyText(text, msg){
    function done(){ showToast(msg || 'Disalin'); }
    function fallback(){
      var ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly',''); ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(ta); ta.select();
      try{ document.execCommand('copy'); done(); }catch(e){ showToast('Salin manual: '+text); }
      document.body.removeChild(ta);
    }
    if(navigator.clipboard && window.isSecureContext){ navigator.clipboard.writeText(text).then(done, fallback); } else fallback();
  }
  function showToast(msg, undo){
    var t = document.getElementById('toast');
    var ub = document.getElementById('toastUndo');
    document.getElementById('toastText').textContent = msg;
    undoFn = undo || null;
    ub.hidden = !undo;
    t.classList.toggle('has-undo', !!undo);
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ t.classList.remove('show'); undoFn = null; }, undo ? 4500 : 1900);
  }
  document.getElementById('toastUndo').addEventListener('click', function(){
    var fn = undoFn; undoFn = null;
    document.getElementById('toast').classList.remove('show');
    if(fn) fn();
  });
  function waNumber(raw){
    var d = String(raw||'').replace(/\D/g,'');
    if(!d) return '';
    if(d.charAt(0)==='0') d = '62' + d.slice(1);
    else if(d.slice(0,2)==='8') d = '62' + d;
    return d.length >= 9 && d.length <= 15 ? d : '';
  }


  /* ---------- notifications ---------- */
  var notifs = [];            /* cache of the server notifications of the signed-in user */
  var knownNotifIds = null, pendingNotifDel = {};
  function timeAgo(ts){
    var sec = Math.max(0, Math.floor((Date.now()-ts)/1000));
    if(sec < 45) return 'Baru saja';
    var min = Math.round(sec/60);
    if(min < 60) return min+' menit lalu';
    var hr = Math.round(min/60);
    if(hr < 24) return hr+' jam lalu';
    return Math.round(hr/24)+' hari lalu';
  }
  function renderNotifs(){
    var el = document.getElementById('notifList');
    if(!notifs.length){
      el.innerHTML = '<div class="empty"><span class="big">🔔</span>Belum ada notifikasi.<br>Semuanya sudah terbaca.</div>';
      return;
    }
    el.innerHTML = notifs.map(function(n, i){
      var unread = !n.read, t = AI.text(n, prefs.lang);
      var tag = (n.kind==='match' || n.kind==='sos') ? '<span class="aitag'+(n.score>=.7?' prio-high':'')+'">SI'+(n.score>=.7?' · '+(prefs.lang==='id'?'PRIORITAS':'PRIORITY'):'')+'</span>' : '';
      var conf = n.kind==='match' ? '<div class="conf"><div class="bar"><i style="width:'+Math.round(n.score*100)+'%"></i></div>'+Math.round(n.score*100)+'%</div>' : '';
      var isChat = n.kind==='chat' && n.data && n.data.chatId;
      var clickable = (n.itemId || isChat) ? ' clickable' : '';
      return '<div class="notifrow'+(unread?' fresh':'')+clickable+'" data-nid="'+n.id+'"'+(n.itemId?' data-item="'+n.itemId+'"':'')+(isChat?' data-chat="'+n.data.chatId+'"':'')+(unread?' style="animation-delay:'+(i*60)+'ms"':'')+'>' +
        '<div class="noticon '+n.type+'">'+n.icon+'</div>' +
        '<div class="nbody"><p class="t1">'+escapeHtml(t.title)+tag+'</p><p class="t2">'+escapeHtml(t.body)+'</p>'+conf+'<p class="t3">'+timeAgo(n.ts)+'</p></div>' +
        (unread ? '<span class="unreaddot"></span>' : '') +
        '<div class="nactions">' +
          '<button class="nbtn say" data-say="'+n.id+'" aria-label="Bacakan"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg></button>' +
          '<button class="nbtn del" data-del="'+n.id+'" aria-label="Hapus notifikasi"><svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2 2L10 10M10 2L2 10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>' +
        '</div>' +
      '</div>';
    }).join('');
  }
  function updateBadge(animate){
    var count = notifs.filter(function(n){ return !n.read; }).length;
    var el = document.getElementById('notifCount');
    el.textContent = count > 9 ? '9+' : count;
    el.classList.toggle('hide', count === 0);
    if(animate && count > 0){
      el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
      var bell = document.querySelector('.tabbtn[data-tab="notif"] svg');
      bell.classList.remove('ring'); void bell.getBoundingClientRect(); bell.classList.add('ring');
      bell.addEventListener('animationend', function done(){ bell.classList.remove('ring'); bell.removeEventListener('animationend', done); });
    }
  }
  function markAllRead(){
    var had = notifs.some(function(n){ return !n.read; });
    notifs.forEach(function(n){ n.read = true; });
    updateBadge(false);
    if(had) Model.markNotificationsRead().catch(function(){});
  }
  async function refreshNotifs(){
    var list;
    try{ list = await Model.listNotifications(); }catch(e){ return; }
    list = list.filter(function(n){ return !pendingNotifDel[n.id]; });
    var fresh = knownNotifIds ? list.filter(function(n){ return !knownNotifIds[n.id] && !n.read; }) : [];
    knownNotifIds = {}; list.forEach(function(n){ knownNotifIds[n.id] = 1; });
    var changed = JSON.stringify(list) !== JSON.stringify(notifs);
    notifs = list;
    if(currentTab==='notif'){
      if(fresh.length){ notifs.forEach(function(n){ n.read = true; }); Model.markNotificationsRead().catch(function(){}); }
      if(changed) renderNotifs();
    }
    updateBadge(fresh.length > 0 && currentTab!=='notif');
    if(fresh.length){
      if(fresh.some(function(n){ return n.kind==='points'; })) Reputation.refresh();
      var texts = fresh.slice(0,3).map(function(n){ var t = AI.text(n, prefs.lang); return t.title + '. ' + t.body; });
      if(currentTab!=='notif') showToast(AI.text(fresh[0], prefs.lang).title);
      if(prefs.tts) TTS.speakAll(texts);
      /* di Android: notifikasi sistem saat aplikasi sedang di latar belakang */
      if(document.hidden && window.BDJNative && typeof window.BDJNative.notify === 'function'){
        fresh.filter(function(n){ return n.kind==='chat' || n.kind==='sos'; }).slice(0,3).forEach(function(n){ var t = AI.text(n, prefs.lang); try{ window.BDJNative.notify(t.title, t.body); }catch(e){} });
      }
    }
  }
  /* Saat sebuah chat dibuka, notifikasi chat itu dianggap sudah dibaca: dihapus dari daftar. */
  function clearChatNotifs(chatId){
    var gone = notifs.filter(function(n){ return n.kind==='chat' && n.data && n.data.chatId===chatId; });
    if(!gone.length) return;
    notifs = notifs.filter(function(n){ return gone.indexOf(n) < 0; });
    gone.forEach(function(n){ Model.deleteNotification(n.id).catch(function(){}); });
    updateBadge(false);
    if(currentTab==='notif') renderNotifs();
  }
  function removeNotif(id){
    var idx = notifs.findIndex(function(n){ return n.id===id; });
    if(idx < 0) return;
    var removed = notifs[idx];
    notifs.splice(idx, 1); pendingNotifDel[id] = 1;
    updateBadge(false); renderNotifs();
    var timer = setTimeout(async function(){
      try{ await Model.deleteNotification(id); }catch(e){}
      delete pendingNotifDel[id];
    }, 4600);
    showToast('Notifikasi dihapus', function(){
      clearTimeout(timer); delete pendingNotifDel[id];
      notifs.splice(Math.min(idx, notifs.length), 0, removed);
      updateBadge(false); renderNotifs();
    });
  }
  document.getElementById('notifList').addEventListener('click', function(e){
    var d = e.target.closest('[data-del]');
    if(d){ removeNotif(d.dataset.del); return; }
    var sy = e.target.closest('[data-say]');
    if(sy){
      var n = notifs.filter(function(x){ return x.id===sy.dataset.say; })[0];
      if(!n) return;
      if(sy.classList.contains('on')){ TTS.stop(); return; }
      var tx = AI.text(n, prefs.lang);
      TTS.speak(tx.title + '. ' + tx.body, sy);
      return;
    }
    var crow = e.target.closest('.notifrow[data-chat]');
    if(crow){ Chat.openById(crow.dataset.chat); return; }
    var row = e.target.closest('.notifrow[data-item]');
    if(row){ var iid = row.dataset.item; if(find(iid)) openDetail(iid); else showToast('Postingan itu sudah tidak ada'); }
  });

  /* tabs */
  document.querySelectorAll('.tabbtn').forEach(function(b){
    b.addEventListener('click', function(){ setMini(false); showTab(b.dataset.tab); });
  });
  document.getElementById('backFromDetail').addEventListener('click', function(){ showTab('home'); });

  /* top glass edge: lights up when content slides under the status bar */
  var screenEl = document.querySelector('.screen');
  var D = 22, accum = 0;
  function setMini(m){ document.getElementById('tabbar').classList.toggle('mini', m); }
  function updateEdge(){
    var panel = document.querySelector('.screenpanel.active');
    var c = panel && panel.querySelector('.content');
    if(!c) return;
    var st = Math.max(0, c.scrollTop);
    var p = panel.querySelector('.largetitle') ? Math.min(1, st / D) : 0;
    var hd = panel.querySelector('.navheader'), lt = panel.querySelector('.largetitle');
    hd.style.setProperty('--p', p.toFixed(3));
    if(lt){
      var pt = Math.min(1, st / 44); pt = pt * pt * (3 - 2 * pt);
      hd.style.setProperty('--pt', pt.toFixed(3));
      hd.style.setProperty('--tx', ((hd.clientWidth - 36 - lt.offsetWidth * .567) / 2).toFixed(1) + 'px');
    }
    screenEl.style.setProperty('--collapse', (p * D).toFixed(2) + 'px');
    screenEl.classList.toggle('edge', st > 2);
  }
  function onScroll(e){
    updateEdge();
    var el = e.currentTarget, st = Math.max(0, el.scrollTop);
    var d = st - (el._lt || 0); el._lt = st;
    if(st < 24){ accum = 0; setMini(false); return; }
    if(d * accum < 0) accum = 0;
    accum += d;
    if(accum > 28) setMini(true); else if(accum < -14) setMini(false);
  }
  document.querySelector('.statusbar').addEventListener('click', function(){
    var c = document.querySelector('.screenpanel.active .content');
    if(c) c.scrollTo({top:0, behavior:'smooth'});
  });
  function syncTop(){
    var sb = document.querySelector('.statusbar').offsetHeight;
    document.querySelectorAll('.screenpanel').forEach(function(p){
      var h = p.querySelector('.navheader').offsetHeight;
      if(h > 0) p.style.setProperty('--top', (sb + h) + 'px');
    });
    var act = document.querySelector('.screenpanel.active .navheader');
    if(act && act.offsetHeight > 0) screenEl.style.setProperty('--tgh', (sb + act.offsetHeight + 18) + 'px');
  }
  document.querySelectorAll('.content').forEach(function(c){
    c.addEventListener('scroll', onScroll, {passive:true});
  });
  if(window.ResizeObserver){
    var ro = new ResizeObserver(syncTop);
    document.querySelectorAll('.navheader').forEach(function(h){ ro.observe(h); });
  }
  window.addEventListener('resize', syncTop);
  if(document.fonts && document.fonts.ready) document.fonts.ready.then(syncTop);

  /* search + filter */
  document.getElementById('searchInput').addEventListener('input', renderList);
  var filterBtns = document.querySelectorAll('#filterSeg button');
  Array.prototype.forEach.call(filterBtns, function(c, idx){
    c.addEventListener('click', function(){
      filterBtns.forEach(function(x){ x.classList.remove('on'); });
      c.classList.add('on');
      document.getElementById('filterSeg').style.setProperty('--i', idx);
      activeFilter = c.dataset.filter;
      renderList();
    });
  });

  /* Laporan hanya untuk MINTA bantuan. Satu pilihan: Montir / Bengkel / Bensin / Pengendara (SSS ikut otomatis). */
  function setType(type){
    reportType = 'need';
    document.getElementById('submitReport').textContent = 'Kirim permintaan bantuan';
  }
  function setCat(c){
    if(!CATS[c]) c = 'montir';
    reportCat = c; reportSss = CATS[c].sss;
    Array.prototype.forEach.call(document.querySelectorAll('#catChips button'), function(b){ b.classList.toggle('on', b.dataset.cat===c); });
  }
  function setSss(s){ reportSss = s; }
  function buildChips(){
    document.getElementById('catChips').innerHTML = Object.keys(CATS).map(function(k){
      return '<button type="button" data-cat="'+k+'">'+CATS[k].icon+'<small>'+escapeHtml(catLabel(k))+'</small></button>';
    }).join('');
    document.getElementById('vehChips').innerHTML = Object.keys(VEHICLES).map(function(k){
      return '<button type="button" data-veh="'+k+'">'+VEHICLES[k].icon+'<small>'+VEHICLES[k].id+'</small></button>';
    }).join('');
    document.getElementById('colChips').innerHTML = Object.keys(COLORS).map(function(k){
      return '<button type="button" data-col="'+k+'" aria-label="'+COLORS[k].id+'" style="--c:'+COLORS[k].hex+'"></button>';
    }).join('');
    setCat(reportCat); setVeh(reportVeh); setUrgent(reportUrgent); setColor(reportColor);
  }
  function setColor(c){
    reportColor = COLORS[c] ? c : '';
    Array.prototype.forEach.call(document.querySelectorAll('#colChips button'), function(b){ b.classList.toggle('on', b.dataset.col===reportColor); });
  }
  document.getElementById('colChips').addEventListener('click', function(e){ var b = e.target.closest('button'); if(b) setColor(b.dataset.col===reportColor ? '' : b.dataset.col); });
  function setVeh(v){
    if(!VEHICLES[v]) v = 'motor';
    reportVeh = v;
    Array.prototype.forEach.call(document.querySelectorAll('#vehChips button'), function(b){ b.classList.toggle('on', b.dataset.veh===v); });
  }
  function setUrgent(on){ reportUrgent = !!on; document.getElementById('urgentSwitch').classList.toggle('on', reportUrgent); }
  document.getElementById('vehChips').addEventListener('click', function(e){ var b = e.target.closest('button'); if(b) setVeh(b.dataset.veh); });
  document.getElementById('urgentSwitch').addEventListener('click', function(){ setUrgent(!reportUrgent); });
  document.getElementById('catChips').addEventListener('click', function(e){ var b = e.target.closest('button'); if(b) setCat(b.dataset.cat); });

  /* photo */
  function resetPhotoBox(){
    var box = document.getElementById('photobox');
    box.innerHTML = PHOTO_HINT;
    document.getElementById('photoInput').addEventListener('change', handlePhotoChange);
  }
  function handlePhotoChange(e){
    var file = e.target.files && e.target.files[0];
    if(!file) return;
    try{
      var reader = new FileReader();
      reader.onload = function(ev){
        var img = new Image();
        img.onload = function(){
          var r = Math.min(1, 800 / Math.max(img.width, img.height));
          var cv = document.createElement('canvas');
          cv.width = Math.round(img.width * r); cv.height = Math.round(img.height * r);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          photoData = fitJpeg(cv);
          var box = document.getElementById('photobox');
          box.innerHTML = '<img src="'+photoData+'" alt=""><span class="chip">Ganti foto</span><input type="file" accept="image/*" id="photoInput">';
          document.getElementById('photoInput').addEventListener('change', handlePhotoChange);
          if(window.Smart) Smart.onPhoto(photoData);
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    }catch(err){}
  }

  /* kirim laporan. Tanpa sinyal -> masuk antrean (Net) dan bisa disebar lewat Bluetooth/WiFi (Mesh). */
  function resetForm(){
    document.getElementById('fName').value=''; document.getElementById('fLoc').value='';
    document.getElementById('fTime').value=''; pickedTs = null;
    document.getElementById('fPhone').value=''; document.getElementById('fDesc').value='';
    photoData = null; reportPos = null; document.getElementById('gpsBtn').classList.remove('ok'); setVeh('motor'); setUrgent(false); setColor('');
    resetPhotoBox(); Smart.reset();
  }
  document.getElementById('submitReport').addEventListener('click', async function(){
    var btn = this, label = btn.textContent;
    var nameEl = document.getElementById('fName'), locEl = document.getElementById('fLoc');
    var name = nameEl.value.trim(), loc = locEl.value.trim();
    var phone = document.getElementById('fPhone').value.trim(), desc = document.getElementById('fDesc').value.trim();
    var err = document.getElementById('formError');
    function fail(msg, focusEl){
      err.textContent = msg; err.style.display = 'block';
      err.classList.remove('shake'); void err.offsetWidth; err.classList.add('shake');
      if(focusEl) focusEl.focus();
    }
    if(!name || !loc){ fail('Isi judul dan lokasi dulu ya.', !name ? nameEl : locEl); return; }
    if(phone && !waNumber(phone)){ fail('Masukkan nomor WhatsApp yang valid atau kosongkan.', document.getElementById('fPhone')); return; }
    err.style.display = 'none';
    var payload = { name:name, status:reportType, category:reportCat, sss:reportSss, vehicle:reportVeh, color:reportColor, urgent:reportUrgent, location:loc, ts:pickedTs || Date.now(), phone:phone, desc:desc, photo:photoData };
    if(reportPos){ payload.lat = reportPos.lat; payload.lng = reportPos.lng; }
    btn.classList.add('busy'); btn.textContent = 'Mengirim\u2026';
    var created = null, queued = false;
    try{
      created = await Model.createItem(payload);
    }catch(e){
      if(e && e.network){ Net.enqueue(payload); queued = true; }
      else { btn.classList.remove('busy'); btn.textContent = label; fail(errText(e)); return; }
    }
    btn.classList.remove('busy'); btn.textContent = label;
    if(created) replaceItem(created);
    resetForm(); renderList(); showTab('home');
    document.querySelector('#panel-home .content').scrollTop = 0;
    if(queued){
      showToast('Tidak ada sinyal. Laporan disimpan dan dikirim otomatis saat online.');
      Mesh.broadcastOutbox();
    } else { refreshNotifs(); Reputation.refresh(); showToast(payload.status==='need' ? 'Permintaan bantuan terkirim' : 'Tawaran bantuan terkirim'); }
  });

  /* wheel date-time picker */
  var pickedTs = null;
  var ROW = 36, DAYS = 14;
  var wDay = document.getElementById('wDay'), wHour = document.getElementById('wHour'), wMin = document.getElementById('wMin');
  var picker = document.getElementById('picker');
  var MON = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  var WD = ['Min','Sen','Sel','Rab','Kam','Jum','Sab'];
  function pad(n){ return (n<10?'0':'')+n; }
  function dayLabel(off){
    if(off===0) return 'Hari ini';
    if(off===1) return 'Kemarin';
    var d = new Date(); d.setDate(d.getDate()-off);
    return WD[d.getDay()]+', '+d.getDate()+' '+MON[d.getMonth()];
  }
  function fill(el, labels){ el.innerHTML = labels.map(function(l){ return '<div>'+l+'</div>'; }).join(''); }
  function buildDays(){
    var days = [], i;
    for(i=DAYS-1;i>=0;i--) days.push(dayLabel(i));
    fill(wDay, days);
  }
  (function(){
    var hrs = [], mins = [], i;
    for(i=0;i<24;i++) hrs.push(pad(i));
    for(i=0;i<60;i++) mins.push(pad(i));
    fill(wHour, hrs); fill(wMin, mins);
  })();
  function paint(w){
    var c = w.scrollTop + 90;
    Array.prototype.forEach.call(w.children, function(it, i){
      var d = Math.abs((72 + i*ROW + ROW/2) - (c + 0)) / ROW;
      d = Math.abs(72 + i*ROW + ROW/2 - (w.scrollTop + 90 + 0)) / ROW;
      it.style.opacity = Math.max(.25, 1 - d*.28).toFixed(2);
      it.style.transform = 'scale('+Math.max(.82, 1 - d*.07).toFixed(3)+')';
    });
  }
  [wDay, wHour, wMin].forEach(function(w){
    var raf = 0;
    w.addEventListener('scroll', function(){
      if(raf) return;
      raf = requestAnimationFrame(function(){ raf = 0; paint(w); });
    }, {passive:true});
  });
  function setWheels(ts){
    var d = new Date(ts);
    var now = new Date(); now.setHours(0,0,0,0);
    var base = new Date(d); base.setHours(0,0,0,0);
    var off = Math.min(DAYS-1, Math.max(0, Math.round((now - base)/86400000)));
    wDay.scrollTop = (DAYS-1-off)*ROW;
    wHour.scrollTop = d.getHours()*ROW;
    wMin.scrollTop = d.getMinutes()*ROW;
    [wDay, wHour, wMin].forEach(paint);
  }
  function openPicker(){
    buildDays();
    picker.classList.add('open'); picker.setAttribute('aria-hidden','false');
    setWheels(pickedTs || Date.now());
    requestAnimationFrame(function(){ setWheels(pickedTs || Date.now()); });
  }
  function closePicker(){ picker.classList.remove('open'); picker.setAttribute('aria-hidden','true'); }
  function idx(w, max){ return Math.min(max, Math.max(0, Math.round(w.scrollTop/ROW))); }
  document.getElementById('fTime').addEventListener('click', openPicker);
  document.getElementById('fTime').addEventListener('keydown', function(e){ if(e.key==='Enter' || e.key===' '){ e.preventDefault(); openPicker(); } });
  document.getElementById('pickerBg').addEventListener('click', closePicker);
  document.getElementById('pickCancel').addEventListener('click', closePicker);
  document.addEventListener('keydown', function(e){ if(e.key==='Escape') closePicker(); });
  document.getElementById('pickDone').addEventListener('click', function(){
    var off = DAYS-1-idx(wDay, DAYS-1);
    var d = new Date(); d.setDate(d.getDate()-off);
    d.setHours(idx(wHour,23), idx(wMin,59), 0, 0);
    if(d.getTime() > Date.now()) d = new Date();
    pickedTs = d.getTime();
    document.getElementById('fTime').value = dayLabel(off)+', '+pad(d.getHours())+':'+pad(d.getMinutes());
    closePicker();
  });

  /* live clock */
  var clockEl = document.getElementById('clock');
  function tickClock(){
    var d = new Date();
    var h = d.getHours() % 12 || 12;
    var m = String(d.getMinutes()).padStart(2,'0');
    clockEl.textContent = h+':'+m;
    setTimeout(tickClock, (60 - d.getSeconds())*1000 - d.getMilliseconds() + 20);
  }
  tickClock();
  if(navigator.getBattery){
    navigator.getBattery().then(function(bt){
      function u(){
        var f = document.getElementById('batFill');
        f.setAttribute('width', Math.max(2.5, 20*bt.level).toFixed(1));
        f.setAttribute('fill', bt.charging ? '#30D158' : (bt.level <= .2 ? '#FF3B30' : 'currentColor'));
      }
      u(); bt.addEventListener('levelchange', u); bt.addEventListener('chargingchange', u);
    }).catch(function(){});
  }


  /* =========================================================
     PREFS (voice alerts)
     ========================================================= */
  var prefs = {tts:false, lang:'id'};
  try{ var pr = JSON.parse(localStorage.getItem('bdj_prefs_v1')||'null'); if(pr) prefs = {tts:!!pr.tts, lang:pr.lang==='en'?'en':'id'}; }catch(e){}
  function savePrefs(){ try{ localStorage.setItem('bdj_prefs_v1', JSON.stringify(prefs)); }catch(e){} }
  function T(en, id){ return prefs.lang==='id' ? id : en; }   /* teks dua bahasa (mengikuti pilihan EN/ID) */

  /* =========================================================
     TTS  (Web Speech API in browsers; Android TextToSpeech via BDJNative inside the app)
     ========================================================= */
  var TTS = (function(){
    var native = !!(window.BDJNative && typeof window.BDJNative.speak === 'function');
    var ok = native || ('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window);
    var voices = [], activeBtn = null;
    function loadV(){ if(!native && ok) voices = speechSynthesis.getVoices() || []; }
    if(!native && ok){ loadV(); speechSynthesis.onvoiceschanged = loadV; }
    function pick(lang){
      var code = lang==='id' ? 'id' : 'en';
      var m = voices.filter(function(v){ return v.lang.toLowerCase().indexOf(code)===0; });
      return m.filter(function(v){ return v.localService; })[0] || m[0] || null;
    }
    function clearBtn(){ if(activeBtn){ activeBtn.classList.remove('on'); activeBtn = null; } }
    function stop(){
      if(native){ try{ window.BDJNative.stopSpeak(); }catch(e){} }
      else if(ok) speechSynthesis.cancel();
      clearBtn();
    }
    function speak(text, btn){
      if(!ok){ showToast('Suara (TTS) tidak didukung di sini'); return; }
      stop();
      if(btn){ activeBtn = btn; btn.classList.add('on'); }
      if(native){ window.BDJNative.speak(text, prefs.lang); return; }
      var u = new SpeechSynthesisUtterance(text);
      u.lang = prefs.lang==='id' ? 'id-ID' : 'en-US';
      var v = pick(prefs.lang); if(v) u.voice = v;
      u.onend = u.onerror = function(){ if(btn) btn.classList.remove('on'); if(activeBtn===btn) activeBtn = null; };
      speechSynthesis.speak(u);
    }
    function speakAll(texts){
      if(!ok){ showToast('Suara (TTS) tidak didukung di sini'); return; }
      stop();
      if(native){ window.BDJNative.speak(texts.join('. '), prefs.lang); return; }
      texts.forEach(function(t){
        var u = new SpeechSynthesisUtterance(t);
        u.lang = prefs.lang==='id' ? 'id-ID' : 'en-US';
        var v = pick(prefs.lang); if(v) u.voice = v;
        speechSynthesis.speak(u);
      });
    }
    window.__bdjTtsDone = clearBtn;      /* called by Kotlin when speech ends */
    return {speak:speak, stop:stop, speakAll:speakAll, supported:ok};
  })();

  /* =========================================================
     AI  (on-device smart matching + bilingual message generator)
     No server needed: NLP-style scoring = category + keywords + place + time
     ========================================================= */
  var AI = (function(){
    /* Pencocokan berjalan di perangkat: SI di web/js/model/api.js. Di sini hanya teks yang dibacakan / ditampilkan. */
    var WHY = {
      en:{cat:function(k){ return 'same kind of help ('+k+')'; }, sss:function(k){ return 'same need type ('+k+')'; }, placeword:function(){ return 'similar place or road'; }, km:function(k){ return 'within '+k+' km on the same road'; }, time:function(){ return 'posted around the same time'; }, near:function(k){ return 'very close ('+k+' m)'; }},
      id:{cat:function(k){ return 'jenis bantuan sama ('+k+')'; }, sss:function(k){ return 'jenis kebutuhan sama ('+k+')'; }, placeword:function(){ return 'lokasi / jalan mirip'; }, km:function(k){ return 'selisih '+k+' km di jalan yang sama'; }, time:function(){ return 'dibuat di waktu berdekatan'; }, near:function(k){ return 'sangat dekat ('+k+' m)'; }}
    };
    function why(keys, lang){
      return keys.map(function(k){ var p = k.split(':'); var f = WHY[lang][p[0]]; return f ? f(p[1]) : ''; }).filter(Boolean).join(', ');
    }
    function text(n, lang){
      var id = lang==='id', d = n.data || {};
      if(n.kind==='welcome') return id
        ? {title:'SI lokal aktif', body:'Saya memantau permintaan dan tawaran bantuan (Someone, Something, Somewhere) lalu memberi tahu jika ada yang cocok. Ketuk ikon speaker untuk mendengarnya.'}
        : {title:'Local SI is on', body:'I watch help requests and offers (Someone, Something, Somewhere) and tell you when one matches. Tap the speaker icon to hear any alert.'};
      if(n.kind==='submitted'){
        var need = d.type==='need';
        return id ? {title:(need?'Permintaan bantuan':'Tawaran bantuan')+' terkirim', body:'"'+d.name+'" di '+d.loc+' sudah terdaftar.'}
                  : {title:(need?'Help request':'Help offer')+' submitted', body:'"'+d.name+'" at '+d.loc+' is now listed.'};
      }
      if(n.kind==='match'){
        var pct = Math.round(n.score*100), w = why(d.why||[], lang);
        return id
          ? {title:'Pengendara lain di dekatmu ('+pct+'%)', body:'Ada permintaan serupa "'+d.other+'" di '+d.otherLoc+'. Kalian bisa saling bantu. Alasan: '+(w||'kata kunci mirip')+'.'}
          : {title:'Another rider nearby ('+pct+'%)', body:'A similar request "'+d.other+'" at '+d.otherLoc+'. You can help each other. Why: '+(w||'similar keywords')+'.'};
      }
      if(n.kind==='otw') return id ? {title:'Penolong menuju lokasimu', body:d.from+' sedang menuju lokasimu untuk "'+d.name+'". Buka postingannya untuk melihat posisinya.'}
                                   : {title:'A helper is on the way', body:d.from+' is heading to you for "'+d.name+'". Open the post to see their position.'};
      if(n.kind==='thanks'){
        var stars = '\u2605'.repeat(d.stars)+'\u2606'.repeat(5-d.stars);
        return id ? {title:'\u2B50 '+d.from+' berterima kasih', body:'Kamu diberi '+d.stars+' bintang ('+stars+') untuk "'+d.name+'"'+(d.comment ? ': \u201C'+d.comment+'\u201D' : '.')}
                  : {title:'\u2B50 '+d.from+' says thanks', body:'You got '+d.stars+' stars ('+stars+') for "'+d.name+'"'+(d.comment ? ': \u201C'+d.comment+'\u201D' : '.')};
      }
      if(n.kind==='sos'){
        return id ? {title:(d.urgent?'DARURAT! ':'')+'Ada yang butuh bantuan', body:d.from+' butuh '+d.cat+': "'+d.name+'" di '+d.loc+'. Ketuk untuk membantu.'}
                  : {title:'Someone needs help', body:d.from+' needs '+d.cat+': "'+d.name+'" at '+d.loc+'. Tap to help.'};
      }
      if(n.kind==='chat'){
        var pv = d.mtype==='image' ? '📷 '+(id?'Foto':'Photo') : d.mtype==='location' ? '📍 '+(id?'Lokasi':'Location')
               : d.mtype==='voice' ? '🎤 '+(id?'Pesan suara':'Voice note') : (d.preview||'');
        return {title:(id?'Pesan baru dari ':'New message from ')+d.from, body:'“'+d.item+'”: '+pv};
      }
      if(n.kind==='points'){
        var dl = d.delta, sg = dl>0 ? '+' : '−', rs = REP_REASONS[d.reason];
        return {title: sg+Math.abs(dl)+(id?' poin reputasi':' reputation points'), body: (rs ? rs[id?1:0] : d.reason)+(d.name?' — "'+d.name+'"':'')+(d.total!=null ? ' · total '+d.total : '')};
      }
      return {title:n.title||'Notifikasi', body:n.body||''};
    }
    return {text:text};
  })();

  /* =========================================================
     PRESENCE  (real, from the server: heartbeat every 20 s; online = active in the last 45 s)
     ========================================================= */
  var Presence = (function(){
    var users = [], onlineCount = 1, timer = null;
    function meId(){ var u = Model.Session.user(); return u ? u.id : -1; }
    function byId(id){ return users.filter(function(u){ return u.id===id; })[0]; }
    function isOnline(uid){ if(uid===meId()) return true; var u = byId(uid); return !!(u && u.online); }
    function ago(sec){
      var m = Math.max(1, Math.round(sec/60));
      if(m < 60) return m+' menit lalu';
      var h = Math.round(m/60); if(h < 24) return h+' jam lalu';
      return Math.round(h/24)+' hari lalu';
    }
    function statusText(uid){
      if(uid===meId()) return 'Online sekarang (kamu)';
      var u = byId(uid);
      if(!u) return 'Belum terlihat baru-baru ini';
      return u.online ? 'Online sekarang' : 'Terakhir terlihat '+ago(u.agoSec);
    }
    function row(u){
      var nm = u.me ? 'Kamu' : u.name;
      return '<div class="uprow"><div class="avatar">'+escapeHtml(u.name.charAt(0).toUpperCase())+'<span class="dot'+(u.online?'':' off')+'"></span></div><div><div class="nm">'+escapeHtml(nm)+'</div><div class="st">'+(u.online?'Online sekarang':'Terakhir terlihat '+ago(u.agoSec))+'</div></div></div>';
    }
    function renderList(){
      var sorted = users.slice().sort(function(a,b){ return (b.me?1:0)-(a.me?1:0) || (b.online?1:0)-(a.online?1:0) || a.agoSec-b.agoSec; });
      document.getElementById('upList').innerHTML = sorted.map(row).join('') || '<div class="upnote">Belum ada pengguna.</div>';
      document.getElementById('presTitle').textContent = onlineCount+' aktif sekarang';
      document.getElementById('upNote').textContent = 'Langsung dari server: pengguna dianggap online jika aplikasinya menghubungi server dalam 45 detik terakhir.';
    }
    function render(){
      var c = document.getElementById('presCount'); if(c) c.textContent = onlineCount;
      var sh = document.getElementById('presSheet');
      if(sh && sh.classList.contains('open')) renderList();
      var pr = document.querySelector('#detailBody .personrow');
      if(pr && currentTab==='detail'){
        var uid = pr.dataset.uid, on = isOnline(uid);
        var line = document.getElementById('detPres'), dot = document.getElementById('detDot');
        if(line){ line.textContent = statusText(uid); line.classList.toggle('on', on); }
        if(dot) dot.classList.toggle('off', !on);
      }
    }
    async function beat(){
      try{ var r = await Model.heartbeat(); users = r.users; onlineCount = Math.max(1, r.onlineCount); render(); }catch(e){}
    }
    function start(){ stop(); beat(); timer = setInterval(function(){ if(!document.hidden) beat(); }, 20000); }
    function stop(){ if(timer){ clearInterval(timer); timer = null; } users = []; onlineCount = 1; render(); }
    function open(){ renderList(); var sh = document.getElementById('presSheet'); sh.classList.add('open'); sh.setAttribute('aria-hidden','false'); beat(); }
    function close(){ var sh = document.getElementById('presSheet'); sh.classList.remove('open'); sh.setAttribute('aria-hidden','true'); }
    document.getElementById('presBtn').addEventListener('click', open);
    document.getElementById('presBg').addEventListener('click', close);
    document.getElementById('presDone').addEventListener('click', close);
    document.addEventListener('keydown', function(e){ if(e.key==='Escape') close(); });
    return {isOnline:isOnline, statusText:statusText, start:start, stop:stop, close:close};
  })();

  /* notif prefs wiring */
  function syncPrefsUi(){
    document.getElementById('ttsSwitch').classList.toggle('on', prefs.tts);
    Array.prototype.forEach.call(document.querySelectorAll('#langSeg button'), function(b){ b.classList.toggle('on', b.dataset.l===prefs.lang); });
  }
  document.getElementById('ttsSwitch').addEventListener('click', function(){
    prefs.tts = !prefs.tts; savePrefs(); syncPrefsUi();
    if(prefs.tts){ TTS.speak(prefs.lang==='id' ? 'Notifikasi suara aktif.' : 'Voice alerts are on.'); } else TTS.stop();
  });
  Array.prototype.forEach.call(document.querySelectorAll('#langSeg button'), function(b){
    b.addEventListener('click', function(){ prefs.lang = b.dataset.l; savePrefs(); syncPrefsUi(); renderNotifs(); Reputation.rerender(); buildChips(); renderList(); });
  });
  syncPrefsUi();
  setType('need'); buildChips();

  /* =========================================================
     GEO  (GPS: Android native bridge in the app, navigator.geolocation in browsers)
     ========================================================= */
  var Geo = (function(){
    var native = !!(window.BDJNative && typeof window.BDJNative.getLocation === 'function'), pending = null;
    window.__bdjLocation = function(lat, lng, acc){ if(pending){ pending.resolve({lat:lat, lng:lng, acc:acc}); pending = null; } };
    window.__bdjLocationError = function(msg){ if(pending){ pending.reject(new Error(msg)); pending = null; } };
    function get(){
      return new Promise(function(resolve, reject){
        if(native){
          pending = {resolve:resolve, reject:reject};
          try{ window.BDJNative.getLocation(); }catch(e){ pending = null; reject(e); return; }
          setTimeout(function(){ if(pending){ pending.reject(new Error('Lokasi terlalu lama didapat')); pending = null; } }, 25000);
          return;
        }
        if(!navigator.geolocation){ reject(new Error('Lokasi tidak didukung di sini')); return; }
        navigator.geolocation.getCurrentPosition(
          function(p){ resolve({lat:p.coords.latitude, lng:p.coords.longitude, acc:p.coords.accuracy}); },
          function(e){ reject(new Error(e.code===1 ? 'Izin lokasi ditolak' : 'Tidak bisa mendapatkan lokasimu')); },
          {enableHighAccuracy:true, timeout:15000, maximumAge:60000});
      });
    }
    function dist(a, b){                      /* haversine, meters */
      var R = 6371000, r = Math.PI/180, dp = (b.lat-a.lat)*r, dl = (b.lng-a.lng)*r;
      var h = Math.sin(dp/2)*Math.sin(dp/2) + Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin(dl/2)*Math.sin(dl/2);
      return 2*R*Math.asin(Math.min(1, Math.sqrt(h)));
    }
    function fmt(m){ return m < 1000 ? Math.max(10, Math.round(m/10)*10)+' m' : (m/1000).toFixed(1)+' km'; }
    return {get:get, dist:dist, fmt:fmt};
  })();

  /* =========================================================
     INTENT  (SI lokal: mengubah kalimat yang diucapkan / diketik menjadi isian form; Indonesia + Inggris)
     Contoh: "Ban motor saya bocor di Tol Cikampek KM 40"  ->  Butuh bantuan, Ban, Sesuatu, lokasi terisi
     ========================================================= */
  var Intent = (function(){
    var CAT_WORDS = [   /* urutan = prioritas */
      ['medis',      ['p3k','obat','luka','pingsan','ambulans','ambulance','kecelakaan','sakit','pusing','mual','berdarah','medic','injured']],
      ['derek',      ['derek','towing','tow','evakuasi','diangkut','angkut']],
      ['bensin',     ['bensin','bbm','pertalite','pertamax','solar','jerigen','spbu','fuel','petrol','gasoline','kehabisan']],
      ['bengkel',    ['bengkel','servis','service','workshop','garage','tambal ban']],
      ['istirahat',  ['toilet','wc','musala','musholla','mushola','masjid','sholat','salat','shalat','istirahat','rest area','restarea','ngantuk','mengantuk','tidur','lapar','haus','makan','minum','warung','restroom']],
      ['pengendara', ['pengendara','tumpangan','numpang','antar','jemput','bareng','temani','teman jalan','rider','driver']],
      ['montir',     ['mogok','mesin','montir','ban','bocor','kempes','kempis','aki','accu','overheat','radiator','starter','kopling','rem','rantai','knalpot','tire','flat','mechanic','engine','breakdown','stuck']]
    ];
    var VEHICLES = ['motor','mobil','truk','bus','pickup','angkot','minibus'];
    var PREP = ['di','at','in','near','dekat','sekitar','around','depan','samping'], START = ['tol','jalan','jl','rest','km','spbu','simpang','jembatan','pintu'];
    var ARTICLES = ['the','a','an','sebuah','si'];
    var STOPLOC = ['tadi','sekarang','kemarin','yesterday','today','pagi','siang','sore','malam','dan','yang','when','saat','waktu','tolong','please','butuh','bisa','sedang','lagi','tidak','nggak','ga','karena','soalnya','saya','aku','ku'];
    function norm(t){ return ' '+String(t).toLowerCase().replace(/[^a-z0-9\s-]/g,' ').replace(/\s+/g,' ').trim()+' '; }
    function words(t){ return norm(t).trim().split(' ').filter(Boolean); }
    function has(n, w){ return n.indexOf(' '+w+' ') > -1; }
    function cap(x){ return x ? x.charAt(0).toUpperCase()+x.slice(1) : x; }
    function isCatWord(w){ return CAT_WORDS.some(function(c){ return c[1].indexOf(w) > -1; }); }
    function detectCat(n){
      for(var i=0;i<CAT_WORDS.length;i++){ if(CAT_WORDS[i][1].some(function(w){ return has(n, w); })) return CAT_WORDS[i][0]; }
      return 'montir';
    }
    function findLoc(w){
      var i, j, loc;
      function collect(from){
        loc = [];
        for(j=from; j<w.length && loc.length<6 && STOPLOC.indexOf(w[j])<0; j++){
          if(!loc.length && ARTICLES.indexOf(w[j])>-1) continue;
          if(loc.length && isCatWord(w[j]) && w[j] !== 'km') break;
          loc.push(w[j]);
        }
        return loc.length ? loc.map(function(x){ return x==='km' ? 'KM' : cap(x); }).join(' ') : '';
      }
      for(i=0;i<w.length;i++){ if(PREP.indexOf(w[i])>-1){ var r = collect(i+1); if(r) return r; } }
      for(i=0;i<w.length;i++){ if(START.indexOf(w[i])>-1){ var r2 = collect(i); if(r2) return r2; } }
      return '';
    }
    function title(cat, text){
      var n = norm(text || ''), t;
      if(cat==='bensin') t = 'Kehabisan bensin';
      else if(cat==='bengkel') t = 'Butuh bengkel terdekat';
      else if(cat==='pengendara') t = 'Butuh bantuan pengendara lain';
      else if(cat==='derek') t = 'Butuh derek / evakuasi kendaraan';
      else if(cat==='medis') t = 'Butuh pertolongan medis / P3K';
      else if(cat==='istirahat') t = (has(n,'ngantuk') || has(n,'mengantuk') || has(n,'tidur')) ? 'Mengantuk, cari tempat istirahat' : 'Butuh tempat istirahat (toilet / musala)';
      else if(cat==='lainnya') t = 'Butuh bantuan lain';
      else if(has(n,'ban') || has(n,'bocor') || has(n,'kempes') || has(n,'kempis')) t = 'Ban bocor / kempis';
      else if(has(n,'aki') || has(n,'accu')) t = 'Aki bermasalah';
      else t = 'Kendaraan mogok, butuh montir';
      var veh = VEHICLES.filter(function(v){ return has(n, v); })[0];
      return t + (veh && cat !== 'bengkel' ? ' ('+veh+')' : '');
    }
    function parse(text){
      var n = norm(text), cat = detectCat(n);
      var veh = null;
      if(['motor','sepeda motor','matic','scooter'].some(function(w){ return has(n, w); })) veh = 'motor';
      else if(['mobil','truk','pickup','bus','angkot','minibus','van','car'].some(function(w){ return has(n, w); })) veh = 'mobil';
      var colMap = {hitam:'hitam',putih:'putih',silver:'silver',abu:'silver',merah:'merah',biru:'biru',hijau:'hijau',kuning:'kuning',coklat:'coklat',cokelat:'coklat',oranye:'oranye',orange:'oranye'};
      var color = ''; words(text).some(function(w){ if(colMap[w]){ color = colMap[w]; return true; } return false; });
      var urgent = cat==='medis' || ['darurat','kecelakaan','bahaya','terbakar','luka','pingsan','segera','urgent','emergency','accident'].some(function(w){ return has(n, w); });
      var pm = String(text).replace(/[\s.-]/g,'').match(/(?:\+?62|0)8\d{8,12}/);
      var am = n.match(/ (\d{1,3}) (menit|jam) (?:yang )?lalu /), ago = am ? parseInt(am[1],10) * (am[2]==='jam' ? 60 : 1) : null;
      return {status:'need', cat:cat, sss:CATS[cat].sss, name:title(cat, text), location:findLoc(words(text)), desc:String(text).trim(),
              vehicle:veh, color:color, urgent:urgent, phone:pm ? pm[0].replace(/^\+?62/, '0') : '', agoMin:ago};
    }
    return {parse:parse, title:title};
  })();

  /* =========================================================
     VISION  (SI lokal untuk foto: warna dominan di perangkat + pengenalan objek MobileNet bila ada internet)
     ========================================================= */
  var Vision = (function(){
    var modelP = null;
    var COLOR_LABEL = {black:['black','hitam'], white:['white','putih'], red:['red','merah'], blue:['blue','biru'], green:['green','hijau'], brown:['brown','coklat'],
      gray:['gray','abu-abu'], yellow:['yellow','kuning'], pink:['pink','pink'], orange:['orange','oranye'], purple:['purple','ungu']};
    function loadImg(src){ return new Promise(function(res, rej){ var im = new Image(); im.onload = function(){ res(im); }; im.onerror = rej; im.src = src; }); }
    function colorName(r, g, b){
      var mx = Math.max(r,g,b)/255, mn = Math.min(r,g,b)/255, l = (mx+mn)/2, d = mx-mn;
      var s = d===0 ? 0 : d/(1-Math.abs(2*l-1)), h = 0;
      if(d){
        var rr = r/255, gg = g/255, bb = b/255;
        if(mx===rr) h = ((gg-bb)/d)%6; else if(mx===gg) h = (bb-rr)/d+2; else h = (rr-gg)/d+4;
        h = (h*60+360)%360;
      }
      if(l < .15) return 'black'; if(l > .88) return 'white';
      if(s < .14) return l < .35 ? 'black' : (l > .7 ? 'white' : 'gray');
      if(h < 15 || h >= 345) return l > .7 ? 'pink' : 'red';
      if(h < 40) return l < .4 ? 'brown' : 'orange';
      if(h < 70) return 'yellow'; if(h < 170) return 'green'; if(h < 260) return 'blue'; if(h < 300) return 'purple';
      return 'pink';
    }
    function dominant(img){
      var cv = document.createElement('canvas'); cv.width = cv.height = 40;
      var cx = cv.getContext('2d'), sw = img.width*.5, sh = img.height*.5;      /* potong tengah: objeknya, bukan latar */
      cx.drawImage(img, (img.width-sw)/2, (img.height-sh)/2, sw, sh, 0, 0, 40, 40);
      var px = cx.getImageData(0,0,40,40).data, r = 0, g = 0, b = 0, n = px.length/4;
      for(var i=0;i<px.length;i+=4){ r += px[i]; g += px[i+1]; b += px[i+2]; }
      return colorName(r/n, g/n, b/n);
    }
    /* label ImageNet -> kategori bantuan di jalan */
    var MAP = [['car wheel','montir'],['disc brake','montir'],['tire','montir'],['oil filter','montir'],['wrench','montir'],['screwdriver','montir'],['hammer','montir'],
      ['moped','montir'],['motor scooter','montir'],['sports car','montir'],['pickup','montir'],['minivan','montir'],['jeep','montir'],['cab','montir'],['racer','montir'],['limousine','montir'],
      ['convertible','montir'],['go-kart','montir'],['trailer truck','montir'],['moving van','montir'],['school bus','montir'],['minibus','montir'],['mountain bike','montir'],
      ['gas pump','bensin'],['gasoline pump','bensin'],['tow truck','derek'],['wrecker','derek'],['ambulance','medis'],['band aid','medis'],['medicine chest','medis'],['mosque','istirahat'],['toilet seat','istirahat'],['toilet tissue','istirahat'],['street sign','pengendara'],['traffic light','pengendara'],['crash helmet','pengendara']];
    function mapLabel(name){
      var n = String(name).toLowerCase();
      for(var i=0;i<MAP.length;i++){ if(new RegExp('\\b'+MAP[i][0].replace(/[-]/g,'\\-')+'\\b').test(n)) return MAP[i][1]; }
      return null;
    }
    function loadScript(src){ return new Promise(function(res, rej){ var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function(){ rej(new Error('load failed')); }; document.head.appendChild(s); }); }
    async function classify(img){            /* usaha terbaik; butuh internet saat pertama kali (unduh model) */
      try{
        if(!modelP){
          modelP = (async function(){
            await loadScript('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js');
            await loadScript('https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js');
            return await window.mobilenet.load({version:2, alpha:1.0});
          })();
          modelP.catch(function(){ modelP = null; });
        }
        var model = await Promise.race([modelP, new Promise(function(_, rej){ setTimeout(function(){ rej(new Error('timeout')); }, 12000); })]);
        var preds = await model.classify(img, 5);
        for(var i=0;i<preds.length;i++){ var cat = mapLabel(preds[i].className); if(cat && preds[i].probability > .12) return {cat:cat, prob:preds[i].probability, raw:preds[i].className}; }
      }catch(e){}
      return null;
    }
    async function analyze(dataUrl, lang){
      var li = lang==='id' ? 1 : 0, img = await loadImg(dataUrl), color = dominant(img), obj = await classify(img);
      var cl = COLOR_LABEL[color][li], res = {color:cl, cat:obj ? obj.cat : null, name:'', desc:''};
      if(obj){
        res.name = Intent.title(obj.cat, obj.raw);
        res.desc = lang==='id' ? 'Dibuat otomatis dari foto: tampak terkait "'+obj.raw.split(',')[0]+'", warna dominan '+cl+'.' : 'Auto-generated from photo: looks related to "'+obj.raw.split(',')[0]+'", dominant colour '+cl+'.';
      } else {
        res.desc = lang==='id' ? 'Dibuat otomatis dari foto: warna dominan '+cl+'.' : 'Auto-generated from photo: dominant colour '+cl+'.';
      }
      return res;
    }
    return {analyze:analyze, colorName:colorName};
  })();

  /* =========================================================
     SMART  (form laporan: tombol Bicara = mikrofon + STT, Kamera = foto + SI, Lokasiku = GPS)
     ========================================================= */
  var Smart = (function(){
    var note = document.getElementById('smartNote'), micBtn = document.getElementById('micBtn'), gpsBtn = document.getElementById('gpsBtn');
    var listening = false, rec = null;
    var nativeSTT = !!(window.BDJNative && typeof window.BDJNative.listen === 'function');
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    function say(t){ note.hidden = !t; note.textContent = t || ''; }
    function showPhoto(dataUrl){
      photoData = dataUrl;
      var box = document.getElementById('photobox');
      box.innerHTML = '<img src="'+dataUrl+'" alt=""><span class="chip">Ganti foto</span><input type="file" accept="image/*" id="photoInput">';
      document.getElementById('photoInput').addEventListener('change', handlePhotoChange);
      onPhoto(dataUrl);
    }
    /* KAMERA -> SI: tebak kategori + judul + keterangan dari foto */
    async function onPhoto(dataUrl){
      say('\u2728 Menganalisis foto\u2026');
      try{
        var r = await Vision.analyze(dataUrl, prefs.lang);
        var nm = document.getElementById('fName'), ds = document.getElementById('fDesc');
        if(r.cat){ setCat(r.cat); if(!nm.value.trim() && r.name) nm.value = r.name; }
        if(!ds.value.trim()) ds.value = r.desc;
        say(r.cat ? '\u2728 Dari fotomu SI menebak: '+catLabel(r.cat)+'. Ubah kalau kurang tepat.' : '\u2728 Warna dominan terdeteksi ('+r.color+'). Pengenalan objek butuh internet; pilih kategorinya sendiri ya.');
      }catch(e){ say(''); }
    }
    /* MIKROFON -> STT -> SI: isi form dari kalimat yang diucapkan */
    function applyIntent(r){
      var filled = ['kebutuhan', 'judul'];
      setType(r.status); setCat(r.cat);
      document.getElementById('fName').value = r.name;
      if(r.location){ document.getElementById('fLoc').value = r.location; filled.push('lokasi'); }
      document.getElementById('fDesc').value = r.desc; filled.push('keterangan');
      if(r.vehicle){ setVeh(r.vehicle); filled.push('kendaraan'); }
      if(r.color){ setColor(r.color); filled.push('warna'); }
      setUrgent(!!r.urgent); if(r.urgent) filled.push('darurat');
      if(r.phone){ document.getElementById('fPhone').value = r.phone; filled.push('nomor WhatsApp'); }
      if(r.agoMin !== null){
        var d0 = new Date(Date.now() - r.agoMin*60000), off = Math.round((new Date().setHours(0,0,0,0) - new Date(d0).setHours(0,0,0,0))/86400000);
        pickedTs = d0.getTime(); document.getElementById('fTime').value = dayLabel(Math.max(0,off))+', '+pad(d0.getHours())+':'+pad(d0.getMinutes()); filled.push('waktu');
      }
      if(!reportPos){ lockGps(true); filled.push('GPS (sedang dikunci)'); }
      say('\u2728 SI mengisi: '+filled.join(', ')+'. Periksa dan ubah kalau perlu. Foto bisa ditambah sendiri.');
    }
    function micOff(){ listening = false; micBtn.classList.remove('on'); }
    function onSpeech(t, fin){
      if(!t) return;
      say('\uD83C\uDFA4 \u201C'+t+'\u201D');
      if(fin){ micOff(); applyIntent(Intent.parse(t)); }
    }
    function onSpeechError(msg){ micOff(); say(''); showToast(msg); }
    function toggleMic(){
      if(listening){
        if(nativeSTT){ try{ window.BDJNative.stopListen(); }catch(e){} } else if(rec){ try{ rec.stop(); }catch(e){} }
        micOff(); return;
      }
      if(nativeSTT){
        listening = true; micBtn.classList.add('on');
        say('\uD83C\uDFA4 Mendengarkan\u2026 ucapkan masalahmu, mis. \u201Cban motor saya bocor di Tol Cikampek KM 40\u201D');
        try{ window.BDJNative.listen(prefs.lang); }catch(e){ onSpeechError('Pengenal suara tidak tersedia'); }
        return;
      }
      if(!SR){ showToast('Pengenal suara tidak didukung di browser ini. Pakai aplikasi Android atau Chrome.'); return; }
      rec = new SR(); rec.lang = prefs.lang==='id' ? 'id-ID' : 'en-US'; rec.interimResults = true; rec.continuous = false;
      rec.onresult = function(ev){
        var t = '', fin = false;
        for(var i=ev.resultIndex;i<ev.results.length;i++){ t += ev.results[i][0].transcript; if(ev.results[i].isFinal) fin = true; }
        onSpeech(t, fin);
      };
      rec.onerror = function(ev){ onSpeechError(ev.error==='not-allowed' ? 'Izin mikrofon ditolak' : (ev.error==='no-speech' ? 'Tidak ada suara terdengar' : 'Gagal mengenali suara ('+ev.error+')')); };
      rec.onend = micOff;
      listening = true; micBtn.classList.add('on');
      say('\uD83C\uDFA4 Mendengarkan\u2026 ucapkan masalahmu');
      try{ rec.start(); }catch(e){ micOff(); }
    }
    micBtn.addEventListener('click', toggleMic);
    window.__bdjSpeech = function(text, fin){ onSpeech(text, fin === '1'); };
    window.__bdjSpeechError = function(msg){ onSpeechError(msg); };
    /* GPS: kunci posisi untuk laporan ini (dipakai SI untuk mencari kolaborasi terdekat) */
    async function lockGps(auto){
      gpsBtn.classList.add('on');
      try{
        var p = await Geo.get();
        reportPos = {lat:p.lat, lng:p.lng};
        gpsBtn.classList.remove('on'); gpsBtn.classList.add('ok');
        if(!auto) say('\uD83D\uDCCD Lokasi terkunci'+(p.acc ? ' (\u00B1'+Math.round(p.acc)+' m)' : '')+': '+p.lat.toFixed(4)+', '+p.lng.toFixed(4));
        var lc = document.getElementById('fLoc'); if(!lc.value.trim()) lc.value = 'Koordinat '+p.lat.toFixed(4)+', '+p.lng.toFixed(4);
      }catch(e){ gpsBtn.classList.remove('on'); if(!auto) showToast(e.message); }
    }
    gpsBtn.addEventListener('click', function(){ lockGps(false); });
    document.getElementById('camBtn').addEventListener('click', function(){
      window.__photoTarget = 'report';
      if(window.BDJNative && typeof window.BDJNative.takePhoto === 'function') window.BDJNative.takePhoto();
      else document.getElementById('camInput').click();
    });
    document.getElementById('camInput').addEventListener('change', handlePhotoChange);
    /* Foto dari kamera Android bisa untuk laporan ATAU untuk chat. __photoTarget menentukan tujuannya. */
    window.__bdjPhotoTaken = function(dataUrl){
      if(window.__photoTarget === 'chat'){ window.__photoTarget = 'report'; Chat.onPhoto(dataUrl); }
      else showPhoto(dataUrl);
    };
    window.__bdjPhotoError = function(msg){ if(msg !== 'cancelled') showToast(msg); };
    function reset(){ document.getElementById('camInput').value = ''; say(''); if(listening) toggleMic(); }
    return {onPhoto:onPhoto, reset:reset};
  })();
  window.Smart = Smart;

  /* nearest-first toggle on Home */
  document.getElementById('nearBtn').addEventListener('click', async function(){
    var b = this;
    if(nearOn){ nearOn = false; b.classList.remove('on'); renderList(); return; }
    try{ userPos = await Geo.get(); nearOn = true; b.classList.add('on'); renderList(); showToast('Diurutkan dari yang terdekat'); }
    catch(e){ showToast(e.message); }
  });

  /* kolaborasi terdekat (SI + GPS) di detail postingan */
  async function loadCollab(it){
    if(it.resolved) return;
    var list;
    try{ list = await Model.collab(it.id); }catch(e){ return; }
    var box = document.getElementById('collabBox');
    if(!box || currentDetailId!==it.id) return;
    list = list.slice(0, 3);
    if(!list.length){ box.innerHTML = ''; return; }
    box.innerHTML = '<div class="collab"><div class="collabh">\uD83E\uDD1D Kolaborasi terdekat <span class="aitag">SI + GPS</span></div>' + list.map(function(x){
      return '<button class="collabrow" data-cid="'+x.id+'"><div class="cinfo"><b>'+escapeHtml((x.icon||'')+' '+x.name)+'</b><small>'+(x.status==='offer'?'Siap membantu':'Butuh bantuan')+' \u00B7 '+escapeHtml(sssLabel(x.sss))+' \u00B7 '+escapeHtml(x.by)+(Presence.isOnline(x.byId)?' \u00B7 online':'')+'</small></div><div class="cmeta">'+Math.round(x.score*100)+'%<small>'+(x.distanceM===null ? 'tanpa GPS' : Geo.fmt(x.distanceM))+'</small></div></button>';
    }).join('') + '</div>';
    Array.prototype.forEach.call(box.querySelectorAll('[data-cid]'), function(b){
      b.addEventListener('click', function(){ var id = b.dataset.cid; if(find(id)) openDetail(id); else showToast('Postingan itu sudah tidak tersedia'); });
    });
  }

  /* reputation card (Alerts tab) */
  var Reputation = (function(){
    var last = null, BOUNDS = [0, 20, 50, 100];
    function render(r){
      last = r; var id = prefs.lang==='id';
      document.getElementById('repPts').textContent = r.points+(id?' poin':' pts');
      document.getElementById('repLvl').textContent = r.level.name;
      document.getElementById('repNext').textContent = r.level.next ? (id?'Level berikut di ':'Next level at ')+r.level.next : (id?'Level tertinggi':'Top level');
      var low = 0; BOUNDS.forEach(function(b){ if(r.points >= b) low = b; });
      var pct = r.level.next ? Math.max(0, Math.min(100, (r.points-low)/(r.level.next-low)*100)) : 100;
      document.getElementById('repBar').style.width = pct+'%';
      document.getElementById('repEvents').innerHTML = r.events.slice(0,5).map(function(e){
        var rs = REP_REASONS[e.reason], txt = rs ? rs[id?1:0] : e.reason;
        return '<div class="evrow"><span class="evd '+(e.delta>0?'pos':'neg')+'">'+(e.delta>0?'+':'−')+Math.abs(e.delta)+'</span><span>'+escapeHtml(txt)+'</span><small>'+timeAgo(e.ts)+'</small></div>';
      }).join('') || '<div class="evrow"><span></span><span>'+(id?'Belum ada aktivitas. Buat laporan lengkap untuk mendapat poin.':'No activity yet. File a detailed report to earn points.')+'</span></div>';
      document.getElementById('repBoard').innerHTML = '🏆 <b>Top</b> · ' + r.leaderboard.map(function(u, i){ return (i+1)+'. '+escapeHtml(u.me ? (id?'Kamu':'You') : u.name)+' '+u.points; }).join(' · ');
    }
    function stars(n){ return '\u2605'.repeat(n)+'\u2606'.repeat(5-n); }
    function renderRating(r){
      var id = prefs.lang==='id', box = document.getElementById('repThanks'); if(!box || !r.rating) return;
      var head = r.rating.count ? '\u2B50 <b>'+r.rating.avg.toFixed(1)+'</b> '+(id?'rata-rata dari ':'average from ')+r.rating.count+(id?' ulasan':' reviews') : '\u2B50 '+(id?'Belum ada rating. Bantu orang lain untuk mendapatkannya.':'No ratings yet. Help someone to get one.');
      box.innerHTML = head + (r.thanks||[]).map(function(t){ return '<div style="margin-top:6px"><span style="color:#F5B301">'+stars(t.stars)+'</span> '+escapeHtml(t.from)+(t.comment ? ': \u201C'+escapeHtml(t.comment)+'\u201D' : '')+'</div>'; }).join('');
    }
    async function refresh(){ try{ var r = await Model.reputation(); render(r); renderRating(r); }catch(e){} }
    return {refresh:refresh, rerender:function(){ if(last){ render(last); renderRating(last); } }};
  })();

  /* =========================================================
     CHAT  (chat di dalam aplikasi: teks, foto kamera, share lokasi, voice note)
     Data selalu lewat Model.* (api.js). Server yang memutuskan siapa boleh membaca.
     ========================================================= */
  var Chat = (function(){
    var chats = [], cur = null, pending = null, sending = false, stopping = false;
    var listTimer = null, msgTimer = null, recTimer = null, recStart = 0, recording = false;
    var MAX_REC = 20;                                   /* detik, batas voice note (disimpan kecil di Firestore) */
    var nativeRec = !!(window.BDJNative && typeof window.BDJNative.startRecord === 'function');
    var listEl = document.getElementById('chatList'), msgsEl = document.getElementById('chatMsgs'), bodyEl = document.getElementById('chatBody');
    var txt = document.getElementById('cText'), sendBtn = document.getElementById('cSend'), strip = document.getElementById('attachStrip');
    var micBtn = document.getElementById('cMic'), locBtn = document.getElementById('cLoc'), photoBtn = document.getElementById('cPhoto');
    var viewer = document.getElementById('imgViewer');
    var mr = null, mrChunks = [], mrCancel = false, mrStream = null;      /* perekam suara versi browser laptop */

    function clock(ts){ var d = new Date(ts); return pad(d.getHours())+':'+pad(d.getMinutes()); }
    function fmtDur(s){ s = Math.max(0, Math.round(s || 0)); return Math.floor(s/60)+':'+pad(s%60); }
    function dayName(ts){
      var a = new Date(); a.setHours(0,0,0,0);
      var b = new Date(ts); b.setHours(0,0,0,0);
      var diff = Math.round((a-b)/86400000);
      if(diff <= 0) return T('Today', 'Hari ini');
      if(diff === 1) return T('Yesterday', 'Kemarin');
      return b.getDate()+' '+MON[b.getMonth()]+' '+b.getFullYear();
    }

    /* ---------- daftar chat ---------- */
    function preview(c){
      if(c.lastType === 'image') return '📷 '+T('Photo', 'Foto');
      if(c.lastType === 'location') return '📍 '+T('Location', 'Lokasi');
      if(c.lastType === 'voice') return '🎤 '+T('Voice note', 'Pesan suara');
      return c.lastText || T('No messages yet', 'Belum ada pesan');
    }
    function renderList(){
      if(!chats.length){
        listEl.innerHTML = '<div class="chempty">💬<br>'+T('No chats yet.<br>Open a post and tap the Chat button.', 'Belum ada chat.<br>Buka sebuah postingan lalu tekan tombol Chat.')+'</div>';
        return;
      }
      listEl.innerHTML = chats.map(function(c){
        return '<button class="chrow" data-id="'+c.id+'"><div class="avatar">'+escapeHtml((c.peerName || '?').charAt(0).toUpperCase())+'</div>' +
          '<div class="chmain"><div class="chtop"><b>'+escapeHtml(c.peerName)+'</b><small>'+(c.lastTs ? timeAgo(c.lastTs) : '')+'</small></div>' +
          '<div class="chitem">'+escapeHtml(c.itemIcon+' '+c.itemName)+'</div><div class="chlast">'+escapeHtml(preview(c))+'</div></div>' +
          (c.unread ? '<span class="chunread">'+c.unread+'</span>' : '')+'</button>';
      }).join('');
    }
    function updateBadge(){
      var n = chats.reduce(function(s, c){ return s + (c.unread || 0); }, 0);
      var el = document.getElementById('chatCount');
      el.textContent = n > 99 ? '99+' : n;
      el.classList.toggle('hide', n === 0);
    }
    async function refreshList(){
      try{ chats = await Model.chats(); }catch(e){ return; }
      updateBadge(); renderBrief();
      if(currentTab === 'chats') renderList();
    }
    function partnersFor(itemId){ return chats.filter(function(c){ return c.itemId === itemId && c.iAmOwner; }).map(function(c){ return {peerId:c.peerId, peerName:c.peerName}; }); }
    function countFor(itemId){ return chats.filter(function(c){ return c.itemId === itemId; }).length; }

    /* ---------- layar percakapan ---------- */
    function renderHead(c){
      document.getElementById('chatHead').innerHTML = '<div class="avatar">'+escapeHtml((c.peerName || '?').charAt(0).toUpperCase())+'</div>' +
        '<div><b>'+escapeHtml(c.peerName)+'</b><small>'+escapeHtml(c.itemIcon+' '+c.itemName)+'</small></div>';
    }
    function bubble(m){
      var inner = '';
      if(m.type === 'image'){
        inner = '<img class="cimg" src="'+escapeHtml(m.media)+'" data-zoom="'+escapeHtml(m.media)+'" alt="">' + (m.text ? '<span>'+escapeHtml(m.text)+'</span>' : '');
      }else if(m.type === 'location'){
        var la = Number(m.lat), ln = Number(m.lng);
        inner = '<div class="cloc"><span>📍</span><div><b>'+T('Shared location', 'Lokasi dibagikan')+'</b><br><small>'+la.toFixed(5)+', '+ln.toFixed(5)+'</small></div></div>' +
          '<button type="button" class="cmap" data-map="'+la+','+ln+'">'+T('Open in Maps', 'Buka di Maps')+'</button>';
      }else if(m.type === 'voice'){
        inner = '<audio controls preload="none" src="'+escapeHtml(m.media)+'"></audio><span class="cdur">🎤 '+fmtDur(m.durationS)+'</span>' +
          (m.text ? '<div class="ctrans">'+escapeHtml(m.text)+'</div>' : '');
      }else{
        inner = escapeHtml(m.text || '');
      }
      var tick = m.mine ? (m.read ? ' ✓✓' : ' ✓') : '';
      return '<div class="cb '+(m.mine ? 'mine' : 'theirs')+'" data-mid="'+m.id+'">'+inner+'<span class="ct">'+clock(m.ts)+tick+'</span></div>';
    }
    function appendMessages(list, forceScroll){
      if(!cur) return;
      var nearBottom = bodyEl.scrollHeight - bodyEl.scrollTop - bodyEl.clientHeight < 140;
      var html = '', mine = false;
      list.forEach(function(m){
        if(cur.seen[m.id]) return;                       /* sudah tampil (misal dari balasan kirim + polling) */
        cur.seen[m.id] = 1;
        if(m.id > cur.lastId) cur.lastId = m.id;
        if(m.mine) mine = true;
        var day = new Date(m.ts).toDateString();
        if(day !== cur.day){ cur.day = day; html += '<div class="cday">'+escapeHtml(dayName(m.ts))+'</div>'; }
        html += bubble(m);
      });
      if(!html) return;
      msgsEl.insertAdjacentHTML('beforeend', html);
      if(forceScroll || mine || nearBottom) bodyEl.scrollTop = bodyEl.scrollHeight;
    }
    async function loadMessages(first){
      var c = cur; if(!c) return;
      var r;
      try{ r = await Model.chatMessages(c.chat.id, c.lastId); }catch(e){ if(first) showToast(errText(e)); return; }
      if(cur !== c) return;                              /* pengguna sudah keluar dari chat ini */
      c.chat = r.chat; renderHead(r.chat);
      if(r.messages.length){ appendMessages(r.messages, first); clearChatNotifs(c.chat.id); }
    }
    function openConversation(c){
      cancelRecording();
      cur = {chat:c, lastId:0, seen:{}, day:''};
      clearChatNotifs(c.id);
      pending = null; showAttach();
      msgsEl.innerHTML = ''; txt.value = ''; autoGrow();
      renderHead(c);
      showTab('chat');
      loadMessages(true);
      clearInterval(msgTimer);
      msgTimer = setInterval(function(){ if(!document.hidden && currentTab === 'chat') loadMessages(false); }, 3000);
    }
    async function openById(id){
      var find1 = function(){ return chats.filter(function(x){ return x.id === id; })[0]; };
      var c = find1();
      if(!c){ await refreshList(); c = find1(); }
      if(c) openConversation(c); else showToast(T('That chat is no longer available', 'Chat itu sudah tidak tersedia'));
    }
    async function openForItem(it){
      try{ openConversation(await Model.openChat(it.id)); }catch(e){ showToast(errText(e)); }
    }
    function leave(){
      cancelRecording();
      clearInterval(msgTimer); msgTimer = null;
      cur = null; pending = null; showAttach();
      refreshList();
      showTab('chats');
    }

    /* ---------- kirim ---------- */
    function setBusy(b){ sending = b; sendBtn.disabled = b; strip.classList.toggle('busy', b); }
    async function send(payload){
      var c = cur;
      if(!c || sending) return false;
      setBusy(true);
      try{
        var m = await Model.sendChat(c.chat.id, payload);
        if(cur === c) appendMessages([m], true);
        return true;
      }catch(e){ showToast(errText(e)); return false; }
      finally{ setBusy(false); }
    }
    function autoGrow(){ txt.style.height = 'auto'; txt.style.height = Math.min(96, txt.scrollHeight)+'px'; }
    async function sendText(){
      var t = txt.value.trim();
      if(!t) return;
      if(await send({type:'text', text:t})){ txt.value = ''; autoGrow(); }
    }
    async function sendPending(){
      var p = pending; if(!p) return;
      var payload = p.type === 'image' ? {type:'image', photo:p.dataUrl}
                  : p.type === 'location' ? {type:'location', lat:p.lat, lng:p.lng}
                  : {type:'voice', audio:p.dataUrl, duration:p.sec};
      if(await send(payload)){ pending = null; showAttach(); }
    }

    /* ---------- lampiran (foto / lokasi / voice) ditampilkan dulu sebelum dikirim ---------- */
    function showAttach(){
      if(recording){
        strip.hidden = false;
        strip.innerHTML = '<div class="ainfo"><b><span class="recdot"></span>'+T('Recording…', 'Merekam…')+' <span id="recT">'+fmtDur((Date.now()-recStart)/1000)+'</span></b>' +
          T('Tap Stop when you are done (max 60 s)', 'Tekan Stop jika sudah selesai (maks. 60 detik)')+'</div>' +
          '<button type="button" class="asend" id="aStop">Stop</button><button type="button" class="acancel" id="aCancel">✕</button>';
        return;
      }
      if(!pending){ strip.hidden = true; strip.innerHTML = ''; return; }
      var thumb = '', info = '';
      if(pending.type === 'image'){
        thumb = '<img src="'+pending.dataUrl+'" alt="">';
        info = '<b>'+T('Photo ready', 'Foto siap')+'</b>'+T('Send this photo?', 'Kirim foto ini?');
      }else if(pending.type === 'location'){
        info = '<b>📍 '+T('Your current location', 'Lokasi kamu saat ini')+'</b>'+pending.lat.toFixed(5)+', '+pending.lng.toFixed(5)+(pending.acc ? ' (±'+Math.round(pending.acc)+' m)' : '');
      }else{
        info = '<b>🎤 '+T('Voice note', 'Pesan suara')+' · '+fmtDur(pending.sec)+'</b><audio controls src="'+pending.dataUrl+'"></audio>';
      }
      strip.hidden = false;
      strip.innerHTML = thumb+'<div class="ainfo">'+info+'</div><button type="button" class="asend" id="aSend">'+T('Send', 'Kirim')+'</button><button type="button" class="acancel" id="aCancel">✕</button>';
    }
    function cancelPending(){ if(recording) cancelRecording(); pending = null; showAttach(); }

    /* ---------- foto (kamera) ---------- */
    function onPhoto(dataUrl){
      if(!cur || recording) return;
      pending = {type:'image', dataUrl:dataUrl}; showAttach();
    }
    function fileToJpeg(file, done){
      var reader = new FileReader();
      reader.onload = function(ev){
        var img = new Image();
        img.onload = function(){
          var r = Math.min(1, 800 / Math.max(img.width, img.height));
          var cv = document.createElement('canvas');
          cv.width = Math.round(img.width * r); cv.height = Math.round(img.height * r);
          cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
          done(fitJpeg(cv));
        };
        img.onerror = function(){ showToast(T('Could not read the photo', 'Foto tidak bisa dibaca')); };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    }

    /* ---------- lokasi (GPS) ---------- */
    async function shareLocation(){
      if(!cur || recording) return;
      locBtn.classList.add('on');
      try{
        var p = await Geo.get();
        pending = {type:'location', lat:p.lat, lng:p.lng, acc:p.acc}; showAttach();
      }catch(e){ showToast(e.message); }
      locBtn.classList.remove('on');
    }

    /* ---------- voice note ---------- */
    function recTick(){
      var sec = (Date.now() - recStart) / 1000, el = document.getElementById('recT');
      if(el) el.textContent = fmtDur(sec);
      if(sec >= MAX_REC) stopRecording();
    }
    function recordingUi(on){
      recording = on; stopping = false;
      micBtn.classList.toggle('on', on);
      clearInterval(recTimer); recTimer = null;
      if(on){ recStart = Date.now(); recTimer = setInterval(recTick, 250); }
      showAttach();
    }
    function voiceReady(dataUrl, sec){
      recordingUi(false);
      if(dataUrl.length > 1100000){ showToast(T('Voice note is too long', 'Voice note terlalu panjang')); return; }
      pending = {type:'voice', dataUrl:dataUrl, sec:Math.max(1, sec)}; showAttach();
    }
    async function browserStart(){
      if(!navigator.mediaDevices || !window.MediaRecorder){ showToast(T('Voice notes are not supported in this browser', 'Voice note tidak didukung di browser ini')); return; }
      try{ mrStream = await navigator.mediaDevices.getUserMedia({audio:true}); }
      catch(e){ showToast(T('Microphone permission denied', 'Izin mikrofon ditolak')); return; }
      mrChunks = []; mrCancel = false;
      mr = new MediaRecorder(mrStream);
      mr.ondataavailable = function(e){ if(e.data && e.data.size) mrChunks.push(e.data); };
      mr.onstop = function(){
        mrStream.getTracks().forEach(function(t){ t.stop(); });
        if(mrCancel) return;
        var sec = Math.round((Date.now() - recStart) / 1000);
        var fr = new FileReader();
        fr.onload = function(){ voiceReady(fr.result, sec); };
        fr.readAsDataURL(new Blob(mrChunks, {type: mr.mimeType || 'audio/webm'}));
      };
      mr.start(); recordingUi(true);
    }
    function startRecording(){
      if(recording || sending || !cur) return;
      pending = null;
      if(nativeRec){
        try{ window.BDJNative.startRecord(); }catch(e){ showToast(T('Voice notes are not available', 'Voice note tidak tersedia')); }
        return;                                           /* __bdjRecStarted dipanggil Android saat rekaman mulai */
      }
      browserStart();
    }
    function stopRecording(){
      if(!recording || stopping) return;
      stopping = true;
      clearInterval(recTimer); recTimer = null;
      if(nativeRec){ try{ window.BDJNative.stopRecord(); }catch(e){ recordingUi(false); } return; }   /* hasil lewat __bdjVoiceDone */
      if(mr && mr.state !== 'inactive') mr.stop();
    }
    function cancelRecording(){
      if(!recording) return;
      if(nativeRec){ try{ window.BDJNative.cancelRecord(); }catch(e){} }
      else if(mr){ mrCancel = true; if(mr.state !== 'inactive') mr.stop(); }
      recordingUi(false);
    }
    window.__bdjRecStarted = function(){ recordingUi(true); };
    window.__bdjVoiceDone = function(dataUrl, sec){ voiceReady(dataUrl, parseInt(sec, 10) || 1); };
    window.__bdjVoiceError = function(msg){ recordingUi(false); showToast(msg); };

    /* ---------- transkrip voice note (suara jadi teks, diproses server) ---------- */
    async function transcribe(btn){
      var c = cur; if(!c || btn.disabled) return;
      var mid = parseInt(btn.dataset.trans, 10), label = btn.textContent;
      btn.disabled = true; btn.textContent = T('Transcribing…', 'Mentranskrip…');
      try{
        var m = await Model.transcribe(c.chat.id, mid);
        if(cur !== c) return;
        var node = msgsEl.querySelector('.cb[data-mid="'+mid+'"]');
        if(node) node.outerHTML = bubble(m);
      }catch(e){
        showToast(errText(e));
        btn.disabled = false; btn.textContent = label;
      }
    }

    /* ---------- pemasangan tombol ---------- */
    listEl.addEventListener('click', function(e){
      var b = e.target.closest('.chrow'); if(!b) return;
      var id = b.dataset.id;
      var c = chats.filter(function(x){ return x.id === id; })[0];
      if(c) openConversation(c);
    });
    msgsEl.addEventListener('click', function(e){
      var z = e.target.closest('[data-zoom]');
      if(z){ document.getElementById('imgViewerImg').src = z.dataset.zoom; viewer.classList.add('open'); viewer.setAttribute('aria-hidden', 'false'); return; }
      var tr = e.target.closest('[data-trans]');
      if(tr){ transcribe(tr); return; }
      var m = e.target.closest('[data-map]');
      if(m) openExternal('https://www.google.com/maps?q='+m.dataset.map);
    });
    function closeViewer(){
      if(!viewer.classList.contains('open')) return false;
      viewer.classList.remove('open'); viewer.setAttribute('aria-hidden', 'true'); return true;
    }
    viewer.addEventListener('click', closeViewer);
    document.getElementById('backFromChat').addEventListener('click', leave);
    sendBtn.addEventListener('click', sendText);
    txt.addEventListener('input', autoGrow);
    txt.addEventListener('keydown', function(e){
      if(e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)){ e.preventDefault(); sendText(); }
    });
    photoBtn.addEventListener('click', function(){
      if(!cur || recording) return;
      if(window.BDJNative && typeof window.BDJNative.takePhoto === 'function'){ window.__photoTarget = 'chat'; window.BDJNative.takePhoto(); }
      else document.getElementById('chatCamInput').click();
    });
    document.getElementById('chatCamInput').addEventListener('change', function(e){
      var f = e.target.files && e.target.files[0];
      e.target.value = '';
      if(f) fileToJpeg(f, onPhoto);
    });
    locBtn.addEventListener('click', shareLocation);
    micBtn.addEventListener('click', function(){ if(recording) stopRecording(); else startRecording(); });
    strip.addEventListener('click', function(e){
      var b = e.target.closest('button'); if(!b) return;
      if(b.id === 'aSend') sendPending();
      else if(b.id === 'aStop') stopRecording();
      else if(b.id === 'aCancel') cancelPending();
    });

    function start(){
      stop();
      refreshList();
      listTimer = setInterval(function(){ if(!document.hidden) refreshList(); }, 6000);
    }
    function stop(){
      clearInterval(listTimer); clearInterval(msgTimer); listTimer = msgTimer = null;
      cancelRecording();
      chats = []; cur = null; pending = null; showAttach(); updateBadge(); renderList();
    }
    function unreadList(){ return chats.filter(function(c){ return c.unread > 0; }).map(function(c){ return {id:c.id, peerName:c.peerName, itemName:c.itemName, itemIcon:c.itemIcon, unread:c.unread, preview:preview(c)}; }); }
    document.getElementById('quickReplies').addEventListener('click', function(e){
      var b = e.target.closest('button'); if(!b || !cur) return;
      txt.value = b.textContent; sendText();
    });
    return {unreadList:unreadList, renderList:renderList, refreshList:refreshList, start:start, stop:stop, openForItem:openForItem, openById:openById, countFor:countFor, partnersFor:partnersFor,
            leave:leave, onPhoto:onPhoto, closeViewer:closeViewer};
  })();

  /* =========================================================
     LIVE  (penolong membagikan lokasi langsung ke SATU postingan; pembuat postingan melihat posisinya)
     ========================================================= */
  var Live = (function(){
    var timers = {};
    function active(id){ return !!timers[id]; }
    async function push(id){
      try{ var p = await Geo.get(); await Model.liveUpdate(id, p.lat, p.lng); }
      catch(e){
        if(e && !e.network){ stop(id, true); if(currentDetailId===id) openDetail(id); showToast(errText(e)); }
      }
    }
    function start(id){
      if(timers[id]) return;
      showToast('Lokasimu dibagikan ke pemilik postingan sampai kamu berhenti atau postingan selesai');
      push(id); timers[id] = setInterval(function(){ push(id); }, 10000);
    }
    function stop(id, silent){
      clearInterval(timers[id]); delete timers[id];
      if(!silent) Model.liveStop(id).catch(function(){});
    }
    function stopAll(){ Object.keys(timers).forEach(function(k){ stop(k); }); }
    async function renderOwner(it){
      var box = document.getElementById('liveBox');
      if(!box || !it || !it.mine || it.resolved || it.status!=='need') { if(box) box.innerHTML = ''; return; }
      var list; try{ list = await Model.liveHelpers(it.id); }catch(e){ return; }
      box = document.getElementById('liveBox'); if(!box || currentDetailId!==it.id) return;
      if(!list.length){ box.innerHTML = ''; return; }
      box.innerHTML = '<div class="livecard"><b><span class="pulse"></span>Penolong menuju lokasimu</b>' + list.map(function(h){
        var dm = it.lat!=null ? Geo.fmt(Geo.dist({lat:h.lat,lng:h.lng}, {lat:it.lat,lng:it.lng})) + ' dari lokasimu \u00B7 ' : '';
        return '<div class="lrow"><span><b style="display:inline">'+escapeHtml(h.name)+'</b><br><small>'+dm+'diperbarui '+(h.ageSec<5 ? 'barusan' : h.ageSec+' dtk lalu')+'</small></span><button class="minibtn" data-lat="'+h.lat+'" data-lng="'+h.lng+'">Maps</button></div>';
      }).join('') + '</div>';
      Array.prototype.forEach.call(box.querySelectorAll('[data-lat]'), function(b){
        b.addEventListener('click', function(){ openExternal('https://www.google.com/maps/search/?api=1&query='+b.dataset.lat+','+b.dataset.lng); });
      });
    }
    setInterval(function(){
      if(document.hidden || !Model.Session.token() || currentTab!=='detail' || !currentDetailId) return;
      var it = find(currentDetailId); if(it) renderOwner(it);
    }, 8000);
    return {active:active, start:start, stop:stop, stopAll:stopAll, renderOwner:renderOwner};
  })();

  /* =========================================================
     RATE  (rating bintang + ucapan terima kasih untuk penolong, setelah postingan ditutup)
     ========================================================= */
  var Rate = (function(){
    var cur = null, stars = 5, sheet = document.getElementById('rateSheet'), box = document.getElementById('rateStars');
    function paint(){ Array.prototype.forEach.call(box.querySelectorAll('button'), function(b, i){ b.classList.toggle('on', i < stars); }); }
    function open(it){
      cur = it; stars = 5;
      box.innerHTML = [1,2,3,4,5].map(function(n){ return '<button type="button" data-n="'+n+'" aria-label="'+n+' bintang">\u2605</button>'; }).join('');
      paint();
      document.getElementById('rateTitle').textContent = 'Beri rating untuk '+(it.partner || 'penolong');
      document.getElementById('rateText').value = '';
      sheet.classList.add('open'); sheet.setAttribute('aria-hidden','false');
    }
    function close(){ sheet.classList.remove('open'); sheet.setAttribute('aria-hidden','true'); }
    box.addEventListener('click', function(e){ var b = e.target.closest('button'); if(b){ stars = parseInt(b.dataset.n,10); paint(); } });
    document.getElementById('rateQuick').addEventListener('click', function(e){ var b = e.target.closest('button'); if(b) document.getElementById('rateText').value = b.textContent; });
    document.getElementById('rateBg').addEventListener('click', close);
    document.getElementById('rateCancel').addEventListener('click', close);
    document.getElementById('rateSend').addEventListener('click', async function(){
      if(!cur) return;
      var btn = this; btn.classList.add('busy');
      try{
        var it = await Model.rate(cur.id, stars, document.getElementById('rateText').value.trim());
        replaceItem(it); close(); renderList();
        if(currentTab==='detail' && currentDetailId===it.id) openDetail(it.id);
        showToast('Terima kasih! Rating terkirim ke '+(it.partner || 'penolong'));
      }catch(e){ showToast(errText(e)); }
      btn.classList.remove('busy');
    });
    return {open:open};
  })();

  /* =========================================================
     NET  (syarat no. 6, bagian 1: tanpa sinyal -> laporan masuk antrean lokal, terkirim otomatis saat online;
           daftar terakhir tetap bisa dibaca dari cache)
     ========================================================= */
  var Net = (function(){
    var OKEY = 'bdj_outbox_v1', CKEY = 'bdj_items_cache_v1_';
    var box = [], down = false, flushing = false, bar = document.getElementById('netBar');
    try{ box = JSON.parse(localStorage.getItem(OKEY) || '[]') || []; }catch(e){ box = []; }
    function uid(){ var u = Model.Session.user(); return u ? u.id : 0; }
    function save(){ try{ localStorage.setItem(OKEY, JSON.stringify(box)); }catch(e){ showToast('Memori penuh, laporan offline tidak tersimpan'); } }
    function isDown(){ return down || !!window.BDJ_OFFLINE; }
    function render(){
      var n = box.length, off = isDown();
      if(!off && !n){ bar.hidden = true; return; }
      bar.className = 'netbar' + (off ? '' : ' ok');
      bar.innerHTML = '<span>' + (off ? '\uD83D\uDCE1 Tidak ada sinyal.' + (n ? ' '+n+' laporan menunggu dikirim.' : ' Daftar terakhir tetap bisa dibaca.') : '\u2705 Sinyal kembali. Mengirim '+n+' laporan\u2026') + '</span>' +
        (off && n ? '<button type="button" id="netMesh">Sebar via BT/WiFi</button>' : '');
      bar.hidden = false; renderBrief();
    }
    bar.addEventListener('click', function(e){ if(e.target.id === 'netMesh') Mesh.broadcastOutbox(true); });
    function mark(e){ if(e && e.network){ down = true; render(); } }
    function ok(){ if(down){ down = false; render(); } if(box.length && !window.BDJ_OFFLINE) flush(); }
    function enqueue(p){ box.push({qid: Date.now()+'-'+Math.floor(Math.random()*1e6), p:p, at:Date.now()}); save(); render(); }
    async function flush(){
      if(flushing || !box.length) return;
      flushing = true; var sent = 0;
      while(box.length){
        try{ var it = await Model.createItem(box[0].p); replaceItem(it); box.shift(); sent++; save(); }
        catch(err){
          if(err && err.network) break;
          showToast('Laporan antrean ditolak server: '+errText(err)); box.shift(); save();
        }
      }
      flushing = false; render();
      if(sent){ renderList(); refreshNotifs(); Reputation.refresh(); showToast(sent+' laporan antrean terkirim'); }
    }
    function cacheItems(list){ try{ localStorage.setItem(CKEY+uid(), JSON.stringify(list.slice(0,120))); }catch(e){} }
    function cached(){ try{ return JSON.parse(localStorage.getItem(CKEY+uid()) || '[]') || []; }catch(e){ return []; } }
    window.addEventListener('online', function(){ refreshItems(true); });
    window.addEventListener('offline', function(){ down = true; render(); });
    return {mark:mark, ok:ok, enqueue:enqueue, flush:flush, render:render, cacheItems:cacheItems, cached:cached, outbox:function(){ return box.slice(); }, isDown:isDown};
  })();

  /* =========================================================
     MESH  (syarat no. 6, bagian 2: tanpa internet, SOS disebar ke perangkat terdekat lewat Bluetooth/WiFi)
     Android: Google Nearby Connections (BDJNative.mesh*). Browser: simulasi antar tab lewat BroadcastChannel.
     Infrared tidak dipakai (kebanyakan HP tidak punya IR blaster).
     ========================================================= */
  var Mesh = (function(){
    var native = !!(window.BDJNative && typeof window.BDJNative.meshStart === 'function');
    var sim = null, on = false, peers = 0, IKEY = 'bdj_mesh_inbox_v1', inbox = [], mine = {};
    var meId = ''; try{ meId = sessionStorage.getItem('bdj_mesh_id') || ''; if(!meId){ meId = Math.random().toString(36).slice(2,10); sessionStorage.setItem('bdj_mesh_id', meId); } }catch(e){ meId = Math.random().toString(36).slice(2,10); }
    var noteEl = document.getElementById('meshNote'), sw = document.getElementById('meshSwitch');
    function loadInbox(){
      try{ inbox = (JSON.parse(localStorage.getItem(IKEY) || '[]') || []).filter(function(x){ return x && Date.now() - x.at < 12*3600000 && String(x.mid).indexOf(meId+'-') !== 0; }); }catch(e){ inbox = []; }
    }
    function saveInbox(){ try{ localStorage.setItem(IKEY, JSON.stringify(inbox)); }catch(e){} }
    function note(t){ noteEl.textContent = t; }
    function userName(){ var u = Model.Session.user(); return u ? u.name : 'Pengendara'; }
    function update(){ sw.classList.toggle('on', on); }
    function str(v, n){ return String(v == null ? '' : v).slice(0, n); }
    function compact(p){
      return {name:str(p.name,80), status:p.status==='offer'?'offer':'need', cat:CATS[p.category||p.cat]?(p.category||p.cat):'montir', sss:SSS_LABEL[p.sss]?p.sss:'someone',
              location:str(p.location,120), desc:str(p.desc,300), lat:typeof p.lat==='number'?p.lat:null, lng:typeof p.lng==='number'?p.lng:null, ts:Number(p.ts)||Date.now()};
    }
    function send(obj){
      var s = JSON.stringify(obj);
      try{ if(native) window.BDJNative.meshSend(s); else if(sim) sim.postMessage(s); }catch(e){}
    }
    function handle(raw){
      var m; try{ m = JSON.parse(raw); }catch(e){ return; }
      if(!m || typeof m !== 'object') return;
      var id = prefs.lang === 'id';
      if(m.t === 'sos' && m.p && m.mid){
        if(String(m.mid).indexOf(meId+'-') === 0 || inbox.some(function(x){ return x.mid === m.mid; })) return;
        var p = compact(m.p);
        inbox.unshift({mid:str(m.mid,60), fromName:str(m.fromName,40) || '?', p:p, at:Date.now()}); inbox = inbox.slice(0,20); saveInbox();
        var tx = id ? 'Ada pengendara di dekatmu yang '+(p.status==='need'?'butuh bantuan':'siap membantu')+': '+p.name+', di '+p.location+'.'
                    : 'A rider nearby '+(p.status==='need'?'needs help':'offers help')+': '+p.name+', at '+p.location+'.';
        showToast(tx); if(prefs.tts) TTS.speak(tx);
        renderBrief();
      } else if(m.t === 'ack' && mine[m.mid]){
        var t2 = id ? str(m.fromName,40)+' menuju lokasimu (lewat Bluetooth/WiFi).' : str(m.fromName,40)+' is on the way (via Bluetooth/WiFi).';
        showToast(t2); if(prefs.tts) TTS.speak(t2);
      }
    }
    function start(){
      if(on) return true;
      if(native){
        try{ window.BDJNative.meshStart(userName()); }catch(e){ showToast('Tidak bisa memulai Bluetooth/WiFi'); return false; }
        note('Mencari perangkat terdekat\u2026');
      } else if('BroadcastChannel' in window){
        sim = new BroadcastChannel('bdj_mesh'); sim.onmessage = function(ev){ handle(ev.data); };
        peers = 1; note('Simulasi antar tab browser (di Android memakai Bluetooth/WiFi sungguhan)');
      } else { showToast('Fitur ini butuh aplikasi Android'); return false; }
      on = true; loadInbox(); update(); return true;
    }
    function stop(){
      try{ if(native) window.BDJNative.meshStop(); }catch(e){}
      if(sim){ sim.close(); sim = null; }
      on = false; peers = 0; note('Cari pengendara lain tanpa internet'); update();
    }
    function broadcastOutbox(manual){
      var list = Net.outbox();
      if(!list.length){ if(manual) showToast('Tidak ada laporan dalam antrean'); return; }
      if(!on){ if(!manual){ showToast('Aktifkan "Bluetooth / WiFi dekat" di tab Notif untuk menyebar SOS'); return; } if(!start()) return; }
      list.forEach(function(e){ var mid = meId+'-'+e.qid; mine[mid] = 1; send({t:'sos', mid:mid, fromName:userName(), p:compact(e.p)}); });
      if(manual) showToast('SOS disebar ke perangkat terdekat'+(peers ? '' : ' (belum ada yang terdeteksi)'));
    }
    function ack(mid){
      var e = inbox.filter(function(x){ return x.mid === mid; })[0]; if(!e) return;
      send({t:'ack', mid:mid, fromName:userName()});
      showToast('Pengirim diberi tahu bahwa kamu menuju lokasinya');
    }
    window.__bdjMeshStatus = function(t){ note(String(t)); };
    window.__bdjMeshPeers = function(n){ var was = peers; peers = parseInt(n,10) || 0; if(peers > was) broadcastOutbox(false); };
    window.__bdjMeshMsg = function(json){ handle(json); };
    sw.addEventListener('click', function(){ if(on) stop(); else start(); });
    loadInbox();
    return {start:start, stop:stop, broadcastOutbox:broadcastOutbox, ack:ack, inbox:function(){ return inbox.slice(); }, update:update};
  })();

  /* =========================================================
     BRIEF  (SI merangkum permintaan bantuan di sekitarmu, dibacakan TTS)  -- syarat no. 1
     ========================================================= */
  function openNeeds(){
    var l = items.filter(function(i){ return !i.resolved && i.status === 'need'; });
    if(userPos) l.sort(distCmp); else l.sort(function(a,b){ return (b.ts||0)-(a.ts||0); });
    return l;
  }
  function briefSpeech(){
    var id = prefs.lang === 'id', l = openNeeds(), loc = Mesh.inbox().length;
    if(!l.length && !loc) return id ? 'Belum ada permintaan bantuan terbuka di sekitarmu.' : 'There are no open help requests around you.';
    var parts = [id ? 'Ringkasan bantuan. Ada '+l.length+' permintaan terbuka.' : 'Help summary. There are '+l.length+' open requests.'];
    l.slice(0,3).forEach(function(it, i){
      var d = itemDist(it);
      parts.push((i+1)+', '+it.name+', '+(id?'di ':'at ')+it.location+(d!==null ? ', '+Geo.fmt(d) : '')+'.');
    });
    if(loc) parts.push(id ? 'Ditambah '+loc+' permintaan dari perangkat di sekitar tanpa internet.' : 'Plus '+loc+' requests from nearby devices without internet.');
    return parts.join(' ');
  }
  function renderBrief(){
    var box = document.getElementById('briefBox'); if(!box) return;
    var html = '', l = openNeeds(), local = Mesh.inbox(), q = Net.outbox();
    var uc = Chat.unreadList(), ut = uc.reduce(function(s, c){ return s + c.unread; }, 0);
    if(uc.length) html += '<div class="briefbox msgcard"><b>\uD83D\uDCAC Pesan baru ('+ut+')</b>' + uc.slice(0,3).map(function(c){
      return '<button type="button" class="mrow" data-chat="'+c.id+'"><div class="avatar">'+escapeHtml((c.peerName||'?').charAt(0).toUpperCase())+'</div><span class="mt"><b>'+escapeHtml(c.peerName)+'</b><small>'+escapeHtml(c.itemIcon+' '+c.itemName)+' \u00B7 '+escapeHtml(c.preview)+'</small></span><span class="chunread">'+c.unread+'</span></button>'; }).join('') + '</div>';
    if(q.length) html += '<div class="briefbox"><b>\uD83D\uDCE4 Menunggu sinyal<span class="tag-queued">ANTREAN</span></b>' + q.map(function(e){
      return '<div class="brow"><span>'+escapeHtml((CATS[e.p.category]||CATS.montir).icon+' '+e.p.name)+'<br><small>'+escapeHtml(e.p.location)+'</small></span></div>'; }).join('') + '</div>';
    if(local.length) html += '<div class="mesh-card"><b>\uD83D\uDCE1 Dari perangkat di sekitar (tanpa internet)<span class="tag-local">LOKAL</span></b>' + local.slice(0,3).map(function(e){
      return '<div class="brow"><span><b>'+escapeHtml((CATS[e.p.cat]||CATS.montir).icon+' '+e.p.name)+'</b><br><small>'+escapeHtml(e.p.location)+' \u00B7 dari '+escapeHtml(e.fromName)+'</small></span>'+(e.p.status==='need'?'<button class="minibtn" data-ack="'+escapeHtml(e.mid)+'">Saya bantu</button>':'')+'</div>'; }).join('') + '</div>';
    if(l.length) html += '<div class="briefbox"><b>\uD83E\uDD16 SI: '+l.length+' permintaan bantuan terbuka</b>' + l.slice(0,2).map(function(it){
      var d = itemDist(it); return '<div class="brow"><span>\u2022 '+escapeHtml(it.name)+' \u00B7 '+escapeHtml(it.location)+(d!==null?' \u00B7 '+Geo.fmt(d):'')+'</span></div>'; }).join('') +
      '<div class="brow"><span></span><button class="minibtn" id="briefSay">\uD83D\uDD0A Dengarkan</button></div></div>';
    box.innerHTML = html;
  }
  document.getElementById('briefBox').addEventListener('click', function(e){
    var a = e.target.closest('[data-ack]'); if(a){ Mesh.ack(a.dataset.ack); return; }
    var ch = e.target.closest('[data-chat]'); if(ch){ Chat.openById(ch.dataset.chat); return; }
    var s = e.target.closest('#briefSay'); if(s){ if(s.classList.contains('on')) TTS.stop(); else TTS.speak(briefSpeech(), s); }
  });
  document.getElementById('briefBtn').addEventListener('click', async function(){
    if(!userPos){ try{ userPos = await Geo.get(); }catch(e){} }
    TTS.speak(briefSpeech());
  });
  document.getElementById('sosStrip').addEventListener('click', function(e){
    var b = e.target.closest('[data-tel]'); if(b) copyText(b.dataset.tel, 'Nomor '+b.dataset.tel+' disalin');
  });
  document.getElementById('offSwitch').addEventListener('click', function(){
    window.BDJ_OFFLINE = !window.BDJ_OFFLINE;
    this.classList.toggle('on', !!window.BDJ_OFFLINE);
    Net.render();
    if(window.BDJ_OFFLINE) showToast('Mode offline (uji coba) aktif'); else { showToast('Kembali online'); refreshItems(true); }
  });

  /* =========================================================
     AUTH + APP LIFECYCLE
     ========================================================= */
  var authMode = 'login', itemsTimer = null, notifTimer = null;
  var authPanel = document.getElementById('authPanel');
  function setAuthMode(mode){
    authMode = mode;
    document.getElementById('authSeg').setAttribute('data-type', mode==='login' ? 'offer' : 'need');
    document.getElementById('authTabLogin').classList.toggle('on', mode==='login');
    document.getElementById('authTabReg').classList.toggle('on', mode==='register');
    document.getElementById('aNameRow').hidden = mode==='login';
    document.getElementById('authSubmit').textContent = mode==='login' ? 'Masuk' : 'Buat akun';
    document.getElementById('authSub').textContent = mode==='login' ? 'Masuk dengan email-mu' : 'Daftar dengan email dan password';
    document.getElementById('aPw').setAttribute('autocomplete', mode==='login' ? 'current-password' : 'new-password');
    document.getElementById('authErr').style.display = 'none';
  }
  function showAuth(msg){
    authPanel.style.display = 'flex';
    var er = document.getElementById('authErr');
    if(msg){ er.textContent = msg; er.style.display = 'block'; } else er.style.display = 'none';
    document.getElementById('aPw').value = '';
  }
  function hideAuth(){ authPanel.style.display = 'none'; }
  function renderAccount(){
    var u = Model.Session.user();
    document.getElementById('acctName').textContent = u ? u.name : 'Akun';
    document.getElementById('acctNim').textContent = u ? (u.email || '') : '';
  }
  document.getElementById('authTabLogin').addEventListener('click', function(){ setAuthMode('login'); });
  document.getElementById('authTabReg').addEventListener('click', function(){ setAuthMode('register'); });
  async function submitAuth(){
    var btn = document.getElementById('authSubmit'), er = document.getElementById('authErr');
    var nim = document.getElementById('aNim').value.trim(), pw = document.getElementById('aPw').value;
    var name = document.getElementById('aName').value.trim();
    if(!nim || !pw || (authMode==='register' && !name)){ er.textContent = 'Isi semua kolom dulu ya.'; er.style.display = 'block'; return; }
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nim)){ er.textContent = 'Format email belum benar.'; er.style.display = 'block'; return; }
    btn.classList.add('busy'); er.style.display = 'none';
    try{
      if(authMode==='register') await Model.register(nim, name, pw); else await Model.login(nim, pw);
      document.getElementById('aPw').value = '';
      await startApp();
    }catch(e){ er.textContent = errText(e); er.style.display = 'block'; er.classList.remove('shake'); void er.offsetWidth; er.classList.add('shake'); }
    btn.classList.remove('busy');
  }
  document.getElementById('authSubmit').addEventListener('click', submitAuth);
  ['aNim','aName','aPw'].forEach(function(id){
    document.getElementById(id).addEventListener('keydown', function(e){ if(e.key==='Enter') submitAuth(); });
  });
  document.getElementById('logoutBtn').addEventListener('click', async function(){
    try{ await Model.logout(); }catch(e){}
    stopApp(); showAuth();
  });
  window.addEventListener('bdj:unauthorized', function(){ stopApp(); showAuth('Sesi berakhir. Silakan masuk lagi.'); });

  async function startApp(){
    hideAuth(); renderAccount();
    await Promise.all([refreshItems(true), refreshNotifs()]);
    if(!items.length){ items = Net.cached().map(fixIcon); renderList(); }
    Net.render();
    Reputation.refresh();
    Presence.start();
    Chat.start();
    clearInterval(itemsTimer); clearInterval(notifTimer);
    itemsTimer = setInterval(function(){ if(!document.hidden) refreshItems(false); }, 10000);
    notifTimer = setInterval(function(){ if(!document.hidden) refreshNotifs(); }, 8000);
    updateBadge(false);
  }
  function stopApp(){
    clearInterval(itemsTimer); clearInterval(notifTimer);
    Presence.stop(); Presence.close && Presence.close();
    Chat.stop(); Mesh.stop(); Live.stopAll();
    items = []; notifs = []; knownNotifIds = null; itemsSig = ''; currentDetailId = null;
    nearOn = false; userPos = null; document.getElementById('nearBtn').classList.remove('on');
    renderList(); updateBadge(false);
    showTab('home');
  }

  /* Android back button (called from Kotlin). Returns true when handled. */
  window.BDJBack = function(){
    if(Chat.closeViewer()) return true;
    if(currentTab==='chat'){ Chat.leave(); return true; }
    var open = document.querySelector('.sheet.open, .picker.open');
    if(open){ open.classList.remove('open'); open.setAttribute('aria-hidden','true'); return true; }
    if(currentTab!=='home'){ showTab('home'); return true; }
    return false;
  };

  syncTop();
  resetPhotoBox();
  renderList();
  setAuthMode('login');
  (async function boot(){
    try{ await Model.config(); }
    catch(e){ document.getElementById('authNet').textContent = errText(e); }
    try{
      var u = await Model.ready();
      if(u){ await startApp(); return; }
    }catch(e){}
    showAuth();
  })();
})();
