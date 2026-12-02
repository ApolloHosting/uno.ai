/* uno.ai collector — vanilla frontend */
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
  var openNotes = {};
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
    $('#ring-count').textContent = c.owned + '/' + c.total;
    $('#progress-line').textContent = c.owned + ' of ' + c.total + ' collected';
    $('#progress-sub').textContent =
      c.owned === 0 ? 'Your shelf is waiting for its first card.' :
      c.owned === c.total ? 'The full shelf. Every version, collected.' :
      (c.total - c.owned) + ' to go. ' + (c.wish ? c.wish + ' on your wishlist.' : 'Star the ones you want next.');
    var ring = $('#ring-fg');
    var circ = 2 * Math.PI * 40;
    ring.style.strokeDasharray = circ.toFixed(1);
    ring.style.strokeDashoffset = (circ * (1 - c.owned / Math.max(c.total, 1))).toFixed(1);
    $('#stat-owned').textContent = c.owned;
    $('#stat-wishlist').textContent = c.wish;
    $('#stat-pct').textContent = pct + '%';
    var cards = VERSIONS.filter(function (v) { return v.tags.indexOf('cards') !== -1; }).length;
    var elec = VERSIONS.filter(function (v) { return v.tags.indexOf('electronic') !== -1; }).length;
    var board = VERSIONS.filter(function (v) { return v.tags.indexOf('board') !== -1; }).length;
    $('#tag-line').textContent = cards + ' card decks · ' + elec + ' electronic · ' + board + ' board games';
  }

  function filteredVersions() {
    return VERSIONS.filter(function (v) {
      var e = state[v.id];
      if (filter === 'owned' && !(e && e.owned)) return false;
      if (filter === 'missing' && e && e.owned) return false;
      if (filter === 'wishlist' && !(e && e.wishlist)) return false;
      if (query) {
        var hay = (v.name + ' ' + v.difference).toLowerCase();
        if (hay.indexOf(query.toLowerCase()) === -1) return false;
      }
      return true;
    });
  }

  function renderShelf() {
    var list = filteredVersions();
    var shelf = $('#shelf');
    $('#shelf-empty').hidden = list.length !== 0;
    shelf.innerHTML = list.map(function (v) {
      var e = entry(v.id);
      var col = colourFor(v);
      var card = e.owned
        ? '<button class="uno-card" data-toggle-owned="' + v.id + '" aria-label="Mark ' + esc(v.name) + ' as not owned">' +
            '<div class="band" style="background:' + col + '"></div>' +
            '<div class="face"><span class="owned-mark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>' +
            '<span class="v-name">' + esc(v.name) + '</span><span class="v-year">' + v.year + '</span></div></button>'
        : '<button class="uno-card missing" data-toggle-owned="' + v.id + '" aria-label="Mark ' + esc(v.name) + ' as owned">' +
            '<div class="back"><span class="oval">UNO</span><span class="tap-hint">tap to flip to owned</span></div></button>';
      return '<li class="shelf-item">' + card +
        '<div class="shelf-info">' +
          '<div class="shelf-name">' + esc(v.name) + '</div>' +
          '<div class="shelf-meta">' + v.year + ' · ' + esc(v.players) + ' players · ' + esc(v.age) + ' · ' + esc(v.cards) + '</div>' +
          '<div class="shelf-diff">' + esc(v.difference) + '</div>' +
          '<div class="shelf-actions">' +
            '<button class="icon-btn' + (e.wishlist ? ' on' : '') + '" data-toggle-wish="' + v.id + '" aria-label="Toggle wishlist for ' + esc(v.name) + '">' +
              '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>' +
              (e.wishlist ? 'Wanted' : 'Want it') + '</button>' +
            '<button class="icon-btn" data-toggle-note="' + v.id + '" aria-label="Add a note for ' + esc(v.name) + '">Note</button>' +
            '<button class="icon-btn" data-open-guide="' + v.id + '">Guide</button>' +
          '</div>' +
          '<div class="note-wrap" data-note-wrap="' + v.id + '"' + (openNotes[v.id] || e.note ? '' : ' hidden') + '>' +
            '<textarea data-note="' + v.id + '" placeholder="A note about this version — where you got it, condition, price…" aria-label="Note for ' + esc(v.name) + '">' + esc(e.note || '') + '</textarea>' +
            '<div class="note-saved" data-note-saved="' + v.id + '"></div>' +
          '</div>' +
        '</div></li>';
    }).join('');
    renderProgress();
  }

  // Debounce the owned flip so a double-tap cannot double-fire.
  var lastToggleAt = 0;
  $('#shelf').addEventListener('click', function (ev) {
    var ownedBtn = ev.target.closest('[data-toggle-owned]');
    var wishBtn = ev.target.closest('[data-toggle-wish]');
    var noteBtn = ev.target.closest('[data-toggle-note]');
    var guideBtn = ev.target.closest('[data-open-guide]');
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
    } else if (noteBtn) {
      var id = noteBtn.dataset.toggleNote;
      openNotes[id] = !openNotes[id];
      renderShelf();
      var ta = document.querySelector('[data-note="' + id + '"]');
      if (ta && openNotes[id]) ta.focus();
    } else if (guideBtn) {
      openGuide(guideBtn.dataset.openGuide);
    }
  });

  $('#shelf').addEventListener('input', function (ev) {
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
  function renderGuideList() {
    $('#guide-list').innerHTML = VERSIONS.map(function (v) {
      var e = state[v.id];
      var owned = e && e.owned
        ? '<span class="owned-dot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span>' : '';
      return '<li><button class="guide-row" data-guide="' + v.id + '">' +
        '<span class="dot" style="background:' + colourFor(v) + '"></span>' +
        '<span><span class="g-name">' + esc(v.name) + '</span><br><span class="g-meta">' + v.year + ' · ' + esc(v.players) + ' players</span></span>' +
        owned +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>' +
        '</button></li>';
    }).join('');
  }

  $('#guide-list').addEventListener('click', function (ev) {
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
    $('#guide-detail').innerHTML =
      '<div class="detail-band" style="background:' + colourFor(v) + '"></div>' +
      '<h2>' + esc(v.name) + '</h2>' +
      '<div class="facts">' +
        '<div class="fact"><b>' + v.year + '</b><span>Released</span></div>' +
        '<div class="fact"><b>' + esc(v.players) + '</b><span>Players</span></div>' +
        '<div class="fact"><b>' + esc(v.age) + '</b><span>Age</span></div>' +
        '<div class="fact"><b>' + esc(v.cards) + '</b><span>Contents</span></div>' +
      '</div>' +
      '<h3>What makes it different</h3><p>' + esc(v.difference) + '</p>' +
      '<h3>Rulebook</h3><p>' + esc(v.rulebook) + '</p>' +
      (v.notes ? '<div class="note-box"><b>Edition note.</b> ' + esc(v.notes) + '</div>' : '') +
      '<h3>Sources</h3><div class="sources">' +
        v.sources.map(function (s) { return '<a href="' + esc(s) + '" target="_blank" rel="noopener">' + esc(s) + '</a>'; }).join('') +
      '</div>' +
      '<div class="detail-actions">' +
        '<button class="icon-btn' + (e.owned ? ' primary' : '') + '" id="detail-owned">' + (e.owned ? 'Owned — tap to unmark' : 'Mark as owned') + '</button>' +
        '<button class="icon-btn' + (e.wishlist ? ' on' : '') + '" id="detail-wish">' + (e.wishlist ? 'On wishlist' : 'Add to wishlist') + '</button>' +
        '<button class="icon-btn" id="detail-chat">Ask the rules chat</button>' +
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
  function syncChatPicker() {
    var sel = $('#chat-version');
    var current = sel.value || lastViewed();
    sel.innerHTML = VERSIONS.map(function (v) {
      return '<option value="' + v.id + '"' + (v.id === current ? ' selected' : '') + '>' + esc(v.name) + '</option>';
    }).join('');
  }
  $('#chat-version').addEventListener('change', function (ev) { setLastViewed(ev.target.value); });

  function addMsg(text, kind) {
    var div = document.createElement('div');
    div.className = 'msg ' + kind;
    div.textContent = text;
    $('#messages').appendChild(div);
    div.scrollIntoView({ block: 'nearest' });
    return div;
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
      typing.remove();
      if (!resp.ok) throw new Error(data.error || 'The chat did not answer.');
      addMsg(data.answer || 'No answer came back.', 'ai');
    } catch (err) {
      typing.remove();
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
    askChat(q, $('#chat-version').value);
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
    var col = data.colour === 'red' ? '#DA291C'
      : data.colour === 'blue' ? '#0072BC'
      : data.colour === 'green' ? '#009444'
      : data.colour === 'yellow' ? '#FFD500' : '#161616';
    var chips = (data.versions || []).map(function (id) {
      var v = byId[id];
      if (!v) return '';
      return '<button class="v-chip" data-scan-guide="' + id + '">' + esc(v.name) + '</button>';
    }).join('');
    box.innerHTML =
      '<div class="result-card"><div class="band" style="background:' + col + '"></div><div class="result-body">' +
      (data.certain ? '' : '<div class="uncertain">Looks like… ' + esc(data.message || 'This is my best read of the photo, but it is not certain — check the card yourself before trusting it.') + '</div>') +
      '<h3>' + esc(data.cardName) + '</h3>' +
      (data.rule ? '<p class="rule">' + esc(data.rule) + '</p>' : '') +
      (chips
        ? '<div class="versions-title">Included in these versions</div><div class="version-chips">' + chips + '</div>'
        : '<p class="rule">This card does not appear in the 25 versions’ rulebooks as written.</p>') +
      '</div></div>';
  }

  $('#scan-result').addEventListener('click', function (ev) {
    var chip = ev.target.closest('[data-scan-guide]');
    if (chip) openGuide(chip.dataset.scanGuide);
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
      syncChatPicker();
    })
    .catch(function (err) {
      $('#shelf').innerHTML = '<li class="empty-state">The version list could not be loaded. Check your connection and reload.</li>';
    });
})();
