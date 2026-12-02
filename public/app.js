/* unodex collector — vanilla frontend */
(function () {
  'use strict';

  var COLOURS = ['#DA291C', '#0072BC', '#009444', '#FFD500'];
  var STORE_KEY = 'uno-ai-collection-v1';
  var LAST_VIEWED_KEY = 'uno-ai-last-viewed';

  var VERSIONS = [];
  var byId = {};
  var state = {}; // { id: { owned: bool, wishlist: bool, note: string } }
  var filter = 'all';
  var query = '';
  var lastChatQuestion = null;
  var scanStream = null;
  var scanDataUrl = null;

  var $ = function (sel) { return document.querySelector(sel); };
  var $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function colourFor(v) { return COLOURS[VERSIONS.indexOf(v) % COLOURS.length]; }
  function entry(id) { return state[id] || (state[id] = { owned: false, wishlist: false, note: '' }); }

  function loadState() {
    try { state = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch (e) { state = {}; }
  }
  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { /* storage full/blocked: keep in memory */ }
  }
  function lastViewed() { return localStorage.getItem(LAST_VIEWED_KEY) || 'uno-classic'; }
  function setLastViewed(id) { try { localStorage.setItem(LAST_VIEWED_KEY, id); } catch (e) {} }

  /* ---------------- tabs ---------------- */
  function showTab(name) {
    $$('.panel').forEach(function (p) { p.classList.toggle('active', p.id === 'panel-' + name); });
    $$('.tab-btn').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === name); });
    if (name !== 'scan') stopCamera();
    if (name === 'stats') renderStats();
    if (name === 'chat') showChatWelcome();
    window.scrollTo(0, 0);
  }
  $$('.tab-btn').forEach(function (b) {
    b.addEventListener('click', function () { showTab(b.dataset.tab); });
  });

  /* ---------------- collection ---------------- */
  function counts() {
    var owned = 0, wish = 0;
    VERSIONS.forEach(function (v) {
      var e = state[v.id];
      if (e && e.owned) owned++;
      if (e && e.wishlist) wish++;
    });
    return { owned: owned, wish: wish, total: VERSIONS.length };
  }

  function renderProgress() {
    var c = counts();
    var pct = c.total ? Math.round((c.owned / c.total) * 100) : 0;
    $('#ring-count').textContent = String(c.owned);
    $('#progress-line').textContent = c.owned + ' of ' + c.total;
    $('#progress-sub').textContent = 'collected';
    var ownedEl = $('#stat-owned'); if (ownedEl) ownedEl.textContent = c.owned + ' / ' + c.total;
    var wishEl = $('#stat-wishlist'); if (wishEl) wishEl.textContent = String(c.wish);
    var pctEl = $('#stat-pct'); if (pctEl) pctEl.textContent = pct + '%';
    var ring = $('#ring-fg');
    var circ = 2 * Math.PI * 18;
    ring.style.strokeDasharray = circ.toFixed(1);
    ring.style.strokeDashoffset = (circ * (1 - c.owned / Math.max(c.total, 1))).toFixed(1);
  }

  /* ---------------- stats tab ---------------- */
  function renderStats() {
    var body = $('#stats-body');
    if (!body || !VERSIONS.length) return;
    var c = counts();
    var pct = c.total ? Math.round((c.owned / c.total) * 100) : 0;
    var colourRows = COLOURS.map(function (col) {
      var vs = VERSIONS.filter(function (v) { return colourFor(v) === col; });
      var owned = vs.filter(function (v) { var e = state[v.id]; return e && e.owned; }).length;
      var label = col === '#DA291C' ? 'Red' : col === '#0072BC' ? 'Blue' : col === '#009444' ? 'Green' : 'Yellow';
      return '<div class="colour-row"><span class="dot" style="background:' + col + '"></span><b>' + label + '</b><span>' + owned + ' of ' + vs.length + ' owned</span></div>';
    }).join('');
    var wished = VERSIONS.filter(function (v) { var e = state[v.id]; return e && e.wishlist; });
    var wishList = wished.length
      ? '<ul class="wish-list">' + wished.map(function (v) {
          return '<li><button data-guide="' + v.id + '">' + esc(v.name) +
            '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9z"/></svg></button></li>';
        }).join('') + '</ul>'
      : '<p class="stats-empty">Nothing on your wishlist yet — tap the star on a card to add one.</p>';
    body.innerHTML =
      '<div class="stats-tiles">' +
        '<div class="tile"><b>' + c.owned + ' / ' + c.total + '</b><span>Owned</span></div>' +
        '<div class="tile"><b>' + c.wish + '</b><span>Wishlist</span></div>' +
        '<div class="tile"><b>' + pct + '%</b><span>Complete</span></div>' +
      '</div>' +
      '<div class="stats-bar"><div class="stats-fill" style="width:' + pct + '%"></div></div>' +
      '<h3 class="stats-section">By colour</h3>' + colourRows +
      '<h3 class="stats-section">On your wishlist</h3>' + wishList;
  }
  $('#stats-body').addEventListener('click', function (ev) {
    var row = ev.target.closest('[data-guide]');
    if (row) openGuide(row.dataset.guide);
  });

  // Search matches the NAME only. Matching the rulebook text too is what
  // made "fli" return Flex (its rules mention flipping) — wrong.
  function nameMatches(v, q) {
    if (!q) return true;
    var hay = (v.name + ' ' + shortName(v)).toLowerCase();
    return hay.indexOf(q.toLowerCase()) !== -1;
  }

  function filteredVersions() {
    return VERSIONS.filter(function (v) {
      var e = state[v.id];
      if (filter === 'owned' && !(e && e.owned)) return false;
      if (filter === 'missing' && e && e.owned) return false;
      if (filter === 'wishlist' && !(e && e.wishlist)) return false;
      return nameMatches(v, query);
    });
  }

  // Short name for the card face: "UNO Flip!" -> "Flip!", "DOS" stays "DOS".
  function shortName(v) {
    var n = String(v.name || '').replace(/^UNO\s+/i, '').trim();
    return n === '' ? 'UNO' : n;
  }

  function renderShelf() {
    var list = filteredVersions();
    var shelf = $('#shelf');
    $('#shelf-empty').hidden = list.length !== 0;
    shelf.innerHTML = list.map(function (v) {
      var e = entry(v.id);
      var col = colourFor(v);
      var isYellow = col.toLowerCase() === '#ffd500';
      var footInk = isYellow ? '#161616' : '#ffffff';
      var star = '<button class="card-star' + (e.wishlist ? ' on' : '') + '" data-toggle-wish="' + v.id + '" aria-label="Toggle wishlist for ' + esc(v.name) + '">' +
        '<svg viewBox="0 0 24 24" fill="' + (e.wishlist ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></button>';
      // Stitch card: top "UNO" label, white oval with the name in black,
      // footer "year · 2-10P" in mono. Face-down backs show UNOWNED + the
      // red UNO oval, and the name in the footer so you can tell it apart.
      var players = String(v.players || '').replace(/–/g, '-') + 'P';
      var card = e.owned
        ? '<button class="uno-card" data-toggle-owned="' + v.id + '" aria-label="Mark ' + esc(v.name) + ' as not owned" style="background:' + col + ';color:' + footInk + '">' +
            '<span class="card-top"><span class="brand">UNO</span></span>' +
            '<span class="oval"><span class="oval-text">' + esc(shortName(v)) + '</span></span>' +
            '<span class="v-foot"><span>' + v.year + '</span><span>' + esc(players) + '</span></span></button>'
        : '<button class="uno-card missing" data-toggle-owned="' + v.id + '" aria-label="Mark ' + esc(v.name) + ' as owned">' +
            '<img class="box-img" src="/images/versions/' + v.id + '.jpg" alt="' + esc(v.name) + ' box" loading="lazy" onerror="this.style.display=\'none\'">' +
            '<span class="card-top"><span class="brand">UNOWNED</span></span>' +
            '<span class="box-label"><span class="box-name">' + esc(shortName(v)) + '</span><span class="box-year">' + v.year + '</span></span></button>';
      return '<li class="shelf-item">' + card + star + '</li>';
    }).join('');
    renderProgress();
    renderStats();
  }

  // Debounce the owned flip so a double-tap cannot double-fire.
  var lastToggleAt = 0;
  $('#shelf').addEventListener('click', function (ev) {
    var ownedBtn = ev.target.closest('[data-toggle-owned]');
    var wishBtn = ev.target.closest('[data-toggle-wish]');
    if (ownedBtn) {
      var now = Date.now();
      if (now - lastToggleAt < 250) return;
      lastToggleAt = now;
      var e = entry(ownedBtn.dataset.toggleOwned);
      e.owned = !e.owned;
      saveState();
      renderShelf();
      renderGuideList();
    } else if (wishBtn) {
      var w = entry(wishBtn.dataset.toggleWish);
      w.wishlist = !w.wishlist;
      saveState();
      renderShelf();
    }
  });

  document.addEventListener('input', function (ev) {
    var ta = ev.target.closest('[data-note]');
    if (!ta) return;
    var e = entry(ta.dataset.note);
    e.note = ta.value;
    saveState();
    var saved = document.querySelector('[data-note-saved="' + ta.dataset.note + '"]');
    if (saved) saved.textContent = 'Saved';
  });

  $('#search').addEventListener('input', function (ev) {
    query = ev.target.value.trim();
    renderShelf();
  });
  $('#chips').addEventListener('click', function (ev) {
    var chip = ev.target.closest('.chip');
    if (!chip) return;
    filter = chip.dataset.filter;
    $$('.chip').forEach(function (c) { c.classList.toggle('active', c === chip); });
    renderShelf();
  });

  /* ---------------- guide ---------------- */
  var guideQuery = '';

  function tagline(v) {
    // First sentence of "what makes it different", kept short.
    var s = String(v.difference || '').split(/(?<=[.!?])\s/)[0] || '';
    return s.length > 70 ? s.slice(0, 67).trim() + '…' : s;
  }

  function renderGuideList() {
    var list = VERSIONS.filter(function (v) { return nameMatches(v, guideQuery); });
    // Featured hero (No Mercy), hidden while searching.
    var feat = $('#guide-featured');
    if (!guideQuery) {
      var f = byId['uno-no-mercy'];
      feat.innerHTML = f
        ? '<button class="featured-card" data-guide="' + f.id + '">' +
            '<img src="/images/versions/' + f.id + '.jpg" alt="' + esc(f.name) + ' box" loading="lazy">' +
            '<span class="featured-shade"></span>' +
            '<span class="featured-body"><span class="featured-badge">Featured</span>' +
            '<h3>' + esc(f.name) + '</h3><p>' + esc(tagline(f)) + '</p></span></button>'
        : '';
    } else {
      feat.innerHTML = '';
    }
    $('#guide-list').innerHTML = list.map(function (v) {
      var e = state[v.id];
      var owned = e && e.owned
        ? '<span class="owned-dot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>' : '';
      return '<li><button class="guide-card" data-guide="' + v.id + '">' +
        '<span class="g-img"><img src="/images/versions/' + v.id + '.jpg" alt="' + esc(v.name) + ' box" loading="lazy" onerror="this.style.display=\'none\'">' + owned + '</span>' +
        '<span class="g-body"><span class="g-name">' + esc(v.name) + '</span>' +
        '<span class="g-meta">' + v.year + ' · ' + esc(v.players) + ' players</span></span>' +
        '</button></li>';
    }).join('') || '<li class="empty-state">Nothing matches that search.</li>';
  }

  $('#guide-search').addEventListener('input', function (ev) {
    guideQuery = ev.target.value.trim();
    renderGuideList();
  });

  $('#guide-list-view').addEventListener('click', function (ev) {
    var row = ev.target.closest('[data-guide]');
    if (row) openGuide(row.dataset.guide);
  });

  function openGuide(id) {
    var v = byId[id];
    if (!v) return;
    setLastViewed(id);
    syncChatPicker();
    var e = entry(id);
    $('#guide-list-view').hidden = true;
    var detail = $('#guide-detail-view');
    detail.hidden = false;
    var edition = String(VERSIONS.indexOf(v) + 1).padStart(2, '0');
    $('#guide-detail').innerHTML =
      '<div class="detail-hero" style="background:' + colourFor(v) + ';color:' + (colourFor(v).toLowerCase() === '#ffd500' ? '#111' : '#fff') + '">' +
        '<div class="hero-oval">' + esc(shortName(v)) + '</div>' +
        '<div class="hero-edition">Edition #' + edition + ' of ' + VERSIONS.length + '</div>' +
        '<h2>' + esc(v.name) + '</h2>' +
      '</div>' +
      '<div class="facts">' +
        '<div class="fact"><b>' + v.year + '</b><span>Released</span></div>' +
        '<div class="fact"><b>' + esc(v.players) + '</b><span>Players</span></div>' +
        '<div class="fact"><b>' + esc(v.age) + '</b><span>Age</span></div>' +
        '<div class="fact"><b>' + esc(v.cards) + '</b><span>Contents</span></div>' +
      '</div>' +
      '<div class="detail-actions">' +
        '<button class="icon-btn' + (e.owned ? ' green' : '') + '" id="detail-owned">' + (e.owned ? 'Owned — tap to unmark' : 'Mark as owned') + '</button>' +
        '<button class="icon-btn' + (e.wishlist ? ' yellow' : '') + '" id="detail-wish">' + (e.wishlist ? 'On wishlist' : 'Add to wishlist') + '</button>' +
        '<button class="icon-btn" id="detail-chat">Ask the rules chat</button>' +
      '</div>' +
      '<div class="detail-card"><h3>What makes it different</h3><p>' + esc(v.difference) + '</p></div>' +
      '<div class="detail-card"><h3>Rulebook</h3><p>' + esc(v.rulebook) + '</p></div>' +
      (v.notes ? '<div class="note-box"><b>Edition note.</b> ' + esc(v.notes) + '</div>' : '') +
      '<h3>Sources</h3><div class="sources">' +
        v.sources.map(function (s) { return '<a href="' + esc(s) + '" target="_blank" rel="noopener">' + esc(s) + '</a>'; }).join('') +
      '</div>' +
      '<h3>Your note</h3>' +
      '<div class="note-wrap">' +
        '<textarea data-note="' + v.id + '" placeholder="Where you got it, condition, price…" aria-label="Note for ' + esc(v.name) + '">' + esc(e.note || '') + '</textarea>' +
        '<div class="note-saved" data-note-saved="' + v.id + '"></div>' +
      '</div>';
    $('#detail-owned').addEventListener('click', function () {
      e.owned = !e.owned; saveState(); renderShelf(); renderGuideList(); openGuide(id);
    });
    $('#detail-wish').addEventListener('click', function () {
      e.wishlist = !e.wishlist; saveState(); renderShelf(); openGuide(id);
    });
    $('#detail-chat').addEventListener('click', function () { showTab('chat'); });
    showTab('guide');
    window.scrollTo(0, 0);
  }

  $('#guide-back').addEventListener('click', function () {
    $('#guide-detail-view').hidden = true;
    $('#guide-list-view').hidden = false;
  });

  /* ---------------- chat ---------------- */
  // The version the rules chat answers about. Kept in sync with the last
  // guide page opened, and with the picker chips.
  var chatVersionId = null;

  function syncChatPicker() {
    if (!chatVersionId) chatVersionId = lastViewed();
    var wrap = $('#version-chips');
    if (!wrap) return;
    wrap.innerHTML = VERSIONS.map(function (v) {
      var active = v.id === chatVersionId;
      var col = colourFor(v);
      var style = active
        ? ' style="background:' + col + ';color:' + (col.toLowerCase() === '#ffd500' ? '#111' : '#fff') + '"'
        : '';
      return '<button class="version-chip' + (active ? ' active' : '') + '"' + style + ' data-chat-version="' + v.id + '">' + esc(shortName(v)) + '</button>';
    }).join('');
  }
  $('#version-chips').addEventListener('click', function (ev) {
    var chip = ev.target.closest('[data-chat-version]');
    if (!chip) return;
    chatVersionId = chip.dataset.chatVersion;
    setLastViewed(chatVersionId);
    syncChatPicker();
  });

  // Quick prompts: tap one and it asks straight away.
  var QUICK_PROMPTS = [
    'Can you stack Draw Twos?',
    'What if I can\'t play a card?',
    'How do you win?',
  ];
  $('#quick-prompts').innerHTML = QUICK_PROMPTS.map(function (q) {
    return '<button class="chip" data-quick="' + esc(q) + '">' + esc(q) + '</button>';
  }).join('');
  $('#quick-prompts').addEventListener('click', function (ev) {
    var chip = ev.target.closest('[data-quick]');
    if (!chip) return;
    var input = $('#chat-input');
    input.value = chip.dataset.quick;
    $('#chat-form').requestSubmit ? $('#chat-form').requestSubmit() : $('#chat-form').dispatchEvent(new Event('submit', { cancelable: true }));
  });

  function addMsg(text, kind, label) {
    var row = document.createElement('div');
    row.className = 'msg-row ' + kind;
    if (kind === 'ai') {
      var av = document.createElement('span');
      av.className = 'msg-avatar';
      av.textContent = '?';
      row.appendChild(av);
    }
    var div = document.createElement('div');
    div.className = 'msg ' + kind;
    if (label) {
      var lab = document.createElement('span');
      lab.className = 'rule-label';
      lab.textContent = label;
      div.appendChild(lab);
    }
    div.appendChild(document.createTextNode(text));
    row.appendChild(div);
    $('#messages').appendChild(row);
    row.scrollIntoView({ block: 'nearest' });
    return div;
  }

  // The referee greets first, like a chatbot — so the chat is never a blank form.
  function showChatWelcome() {
    if ($('#messages').children.length) return;
    addMsg('Hey! Pick a version above and ask me a rule — I answer straight from its rulebook, not from memory.', 'ai', 'RULES REFEREE');
  }

  function setSending(busy) {
    $('#chat-send').disabled = busy;
    $('#chat-input').disabled = busy;
  }

  async function askChat(question, versionId) {
    var q = (question || '').trim();
    if (!q) return;
    lastChatQuestion = { q: q, versionId: versionId };
    addMsg(q, 'user');
    var typing = addMsg('Thinking…', 'ai');
    typing.classList.add('typing');
    setSending(true);
    try {
      var resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: versionId, question: q }),
      });
      var data = await resp.json().catch(function () { return {}; });
      typing.parentElement.remove();
      if (!resp.ok) throw new Error(data.error || 'The chat did not answer.');
      var v = byId[versionId];
      var label = v ? ('UNO ' + shortName(v).toUpperCase() + ' • RULEBOOK') : null;
      addMsg(data.answer || 'No answer came back.', 'ai', label);
    } catch (err) {
      typing.parentElement.remove();
      var box = addMsg(err.message + ' ', 'err');
      var retry = document.createElement('button');
      retry.className = 'icon-btn retry';
      retry.textContent = 'Retry';
      retry.addEventListener('click', function () {
        box.remove();
        askChat(lastChatQuestion.q, lastChatQuestion.versionId);
      });
      box.appendChild(retry);
    } finally {
      setSending(false);
    }
  }

  $('#chat-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var input = $('#chat-input');
    var q = input.value.trim();
    if (!q) return;
    input.value = '';
    askChat(q, chatVersionId || lastViewed());
  });

  /* ---------------- scan ---------------- */
  function stopCamera() {
    if (scanStream) {
      scanStream.getTracks().forEach(function (t) { t.stop(); });
      scanStream = null;
    }
    var video = $('#scan-video');
    video.hidden = true;
    video.srcObject = null;
    $('#frame-guide').hidden = true;
    $('#scan-capture').hidden = true;
    $('#scan-capture').disabled = true;
  }

  function showScanError(msg) {
    var box = document.createElement('div');
    box.className = 'scan-error';
    box.textContent = msg;
    var status = $('#scan-status');
    status.innerHTML = '';
    status.appendChild(box);
  }

  $('#scan-start').addEventListener('click', async function () {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showScanError('This browser cannot open the camera here. Use "Upload photo" instead — pick a photo of the card from your gallery.');
      return;
    }
    try {
      scanStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      var video = $('#scan-video');
      video.srcObject = scanStream;
      await video.play();
      $('#scan-placeholder').hidden = true;
      $('#scan-preview').hidden = true;
      video.hidden = false;
      $('#frame-guide').hidden = false;
      $('#scan-capture').hidden = false;
      $('#scan-capture').disabled = false;
      $('#scan-result').innerHTML = '';
      $('#scan-status').innerHTML = '';
    } catch (err) {
      showScanError('The camera could not be opened (' + (err.name || 'blocked') + '). Check the camera permission, or use "Upload photo" instead.');
    }
  });

  function downscaleToJpeg(img, maxSide) {
    var scale = Math.min(1, maxSide / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
    var canvas = document.createElement('canvas');
    canvas.width = Math.round((img.naturalWidth || img.width) * scale);
    canvas.height = Math.round((img.naturalHeight || img.height) * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  }

  function stagePhoto(dataUrl) {
    scanDataUrl = dataUrl;
    stopCamera();
    var preview = $('#scan-preview');
    preview.src = dataUrl;
    preview.hidden = false;
    $('#scan-placeholder').hidden = true;
    $('#scan-confirm').hidden = false;
    $('#scan-result').innerHTML = '';
    $('#scan-status').innerHTML = '';
  }

  $('#scan-capture').addEventListener('click', function () {
    var video = $('#scan-video');
    if (!video.videoWidth) return;
    var tmp = document.createElement('canvas');
    tmp.width = video.videoWidth;
    tmp.height = video.videoHeight;
    tmp.getContext('2d').drawImage(video, 0, 0);
    var img = new Image();
    img.onload = function () { stagePhoto(downscaleToJpeg(img, 1024)); };
    img.src = tmp.toDataURL('image/jpeg', 0.92);
  });

  $('#scan-upload-btn').addEventListener('click', function () { $('#scan-file').click(); });
  $('#scan-file').addEventListener('change', function (ev) {
    var file = ev.target.files && ev.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () { stagePhoto(downscaleToJpeg(img, 1024)); };
      img.onerror = function () { showScanError('That file could not be read as a photo. Try another one.'); };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    ev.target.value = '';
  });

  $('#scan-retake').addEventListener('click', function () {
    scanDataUrl = null;
    $('#scan-confirm').hidden = true;
    $('#scan-preview').hidden = true;
    $('#scan-placeholder').hidden = false;
    $('#scan-result').innerHTML = '';
  });

  $('#scan-send').addEventListener('click', async function () {
    if (!scanDataUrl) return;
    var status = $('#scan-status');
    status.innerHTML = '<p><span class="spinner"></span>Reading the card…</p>';
    $('#scan-result').innerHTML = '';
    $('#scan-send').disabled = true;
    try {
      var resp = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: scanDataUrl, version: lastViewed() }),
      });
      var data = await resp.json().catch(function () { return {}; });
      if (!resp.ok) throw new Error(data.error || 'The scan did not work.');
      renderScanResult(data);
    } catch (err) {
      var box = document.createElement('div');
      box.className = 'scan-error';
      box.textContent = err.message + ' ';
      var retry = document.createElement('button');
      retry.className = 'icon-btn';
      retry.textContent = 'Try again';
      retry.addEventListener('click', function () { $('#scan-send').click(); });
      box.appendChild(retry);
      status.innerHTML = '';
      status.appendChild(box);
    } finally {
      status.innerHTML = '';
      $('#scan-send').disabled = false;
    }
  });

  function renderScanResult(data) {
    var box = $('#scan-result');
    if (!data.cardName) {
      box.innerHTML = '<div class="scan-error">' + esc(data.message || 'No UNO card is clearly visible in that photo. Hold the card flat, in good light, and fill the frame with it.') + '</div>';
      return;
    }
    var chips = (data.versions || []).map(function (id) {
      var v = byId[id];
      if (!v) return '';
      return '<button class="v-chip" data-scan-guide="' + id + '">' + esc(v.name) + '</button>';
    }).join('');
    var firstId = (data.versions && data.versions[0]) || null;
    box.innerHTML =
      '<div class="result-card">' +
      '<span class="result-label">Identified card</span>' +
      (data.certain ? '' : '<div class="uncertain">Looks like… ' + esc(data.message || 'This is my best read of the photo, but it is not certain — check the card yourself before trusting it.') + '</div>') +
      '<h3>' + esc(data.cardName) + '</h3>' +
      (data.rule ? '<p class="rule">' + esc(data.rule) + '</p>' : '') +
      (chips
        ? '<div class="versions-title">Included in these versions</div><div class="version-chips">' + chips + '</div>'
        : '<p class="rule">This card does not appear in the 25 versions’ rulebooks as written.</p>') +
      '<div class="result-links">' +
        (firstId ? '<button class="icon-btn primary" data-scan-guide="' + firstId + '">Open guide</button>' : '') +
        (firstId ? '<button class="icon-btn" data-scan-chat="' + firstId + '">Ask rules chat</button>' : '') +
      '</div>' +
      '</div>';
  }

  $('#scan-result').addEventListener('click', function (ev) {
    var chip = ev.target.closest('[data-scan-guide]');
    if (chip) { openGuide(chip.dataset.scanGuide); return; }
    var chat = ev.target.closest('[data-scan-chat]');
    if (chat) {
      chatVersionId = chat.dataset.scanChat;
      setLastViewed(chatVersionId);
      syncChatPicker();
      showTab('chat');
    }
  });

  /* ---------------- boot ---------------- */
  loadState();
  fetch('/data/versions.json')
    .then(function (r) { if (!r.ok) throw new Error('versions.json failed to load'); return r.json(); })
    .then(function (data) {
      VERSIONS = data.versions || [];
      VERSIONS.forEach(function (v) { byId[v.id] = v; });
      renderShelf();
      renderGuideList();
      renderStats();
      syncChatPicker();
    })
    .catch(function (err) {
      $('#shelf').innerHTML = '<li class="empty-state">The version list could not be loaded. Check your connection and reload.</li>';
    });

  /* ---------------- PWA ---------------- */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').catch(function () { /* offline support unavailable */ });
    });
  }
})();
