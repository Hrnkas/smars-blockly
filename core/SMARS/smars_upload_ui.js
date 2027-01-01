/**
 * Kid-friendly Upload Overlay & Live Connection Badge for SMARS.
 * Uses window.SmarsUpload (exposed by blockly@rduino_local_upload.js).
 */
'use strict';

(function() {
  var lastState = { status: 'disconnected', ports: [], selectedPort: 'no_com' };
  var audioCtx = null;

  function playSuccessChime() {
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = audioCtx || new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var notes = [523.25, 659.25, 783.99, 1046.5];
      var now = audioCtx.currentTime;
      notes.forEach(function(freq, idx) {
        var osc = audioCtx.createOscillator();
        var gain = audioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.11);
        gain.gain.setValueAtTime(0.001, now + idx * 0.11);
        gain.gain.exponentialRampToValueAtTime(0.16, now + idx * 0.11 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.11 + 0.35);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.11);
        osc.stop(now + idx * 0.11 + 0.38);
      });
    } catch (e) {}
  }

  function spawnConfetti(container) {
    var colors = ['#FF5252', '#FFD600', '#4CAF50', '#2196F3', '#AB47BC', '#FF7043'];
    for (var i = 0; i < 24; i++) {
      var piece = document.createElement('div');
      piece.className = 'smars-confetti';
      piece.style.left = (Math.random() * 100) + '%';
      piece.style.backgroundColor = colors[i % colors.length];
      piece.style.animationDelay = (Math.random() * 0.45) + 's';
      piece.style.transform = 'rotate(' + Math.floor(Math.random() * 360) + 'deg)';
      container.appendChild(piece);
      setTimeout((function(el) {
        return function() { if (el.parentNode) el.parentNode.removeChild(el); };
      })(piece), 2400);
    }
  }

  function ensureOverlay() {
    var existing = document.getElementById('smars_upload_overlay');
    if (existing) return existing;

    var overlay = document.createElement('div');
    overlay.id = 'smars_upload_overlay';
    overlay.innerHTML =
      '<div class="smars-upload-card" id="smars_upload_card" data-status="running">' +
        '<img id="smars_upload_mascot" class="bounce" src="media/smars/mascot/thinking.svg" alt="SMARS" />' +
        '<div class="smars-upload-title" id="smars_upload_title">Ich bereite alles vor…</div>' +
        '<div class="smars-upload-text" id="smars_upload_text">Bitte einen Moment warten!</div>' +
        '<div class="smars-upload-steps">' +
          '<span class="smars-step-dot" id="smars_step_1">1. Übersetzen</span>' +
          '<span class="smars-step-dot" id="smars_step_2">2. Senden</span>' +
        '</div>' +
        '<details class="smars-adult-details" id="smars_upload_details" style="display:none;text-align:left;">' +
          '<summary>Details für Erwachsene</summary>' +
          '<div id="smars_upload_adult_hint" style="font-size:12.5px;color:#334155;margin-top:6px;"></div>' +
          '<pre class="smars-upload-raw" id="smars_upload_raw"></pre>' +
        '</details>' +
        '<div class="smars-upload-buttons" id="smars_upload_buttons"></div>' +
      '</div>';

    document.body.appendChild(overlay);
    return overlay;
  }

  function closeOverlay() {
    var overlay = document.getElementById('smars_upload_overlay');
    if (overlay) overlay.classList.remove('open');
  }

  function setOverlayState(opts) {
    var overlay = ensureOverlay();
    var card = document.getElementById('smars_upload_card');
    var mascot = document.getElementById('smars_upload_mascot');
    var titleEl = document.getElementById('smars_upload_title');
    var textEl = document.getElementById('smars_upload_text');
    var s1 = document.getElementById('smars_step_1');
    var s2 = document.getElementById('smars_step_2');
    var details = document.getElementById('smars_upload_details');
    var hintEl = document.getElementById('smars_upload_adult_hint');
    var rawEl = document.getElementById('smars_upload_raw');
    var btns = document.getElementById('smars_upload_buttons');

    card.setAttribute('data-status', opts.status || 'running');
    mascot.src = 'media/smars/mascot/' + (opts.mascot || 'thinking') + '.svg';
    mascot.classList.toggle('bounce', Boolean(opts.bounce));
    titleEl.textContent = opts.title || '';
    textEl.textContent = opts.text || '';

    s1.className = 'smars-step-dot' + (opts.step1 ? ' ' + opts.step1 : '');
    s2.className = 'smars-step-dot' + (opts.step2 ? ' ' + opts.step2 : '');

    if (opts.raw || opts.adultHint) {
      details.style.display = 'block';
      details.removeAttribute('open');
      hintEl.textContent = opts.adultHint || '';
      rawEl.textContent = opts.raw || '';
    } else {
      details.style.display = 'none';
    }

    btns.innerHTML = '';
    (opts.buttons || []).forEach(function(b) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn ' + (b.cls || 'btn-primary');
      btn.style.borderRadius = '999px';
      btn.style.fontWeight = '700';
      btn.style.padding = '8px 20px';
      btn.textContent = b.label;
      btn.addEventListener('click', b.onClick);
      btns.appendChild(btn);
    });

    if (opts.confetti) {
      spawnConfetti(card);
    }

    overlay.classList.add('open');
  }

  function showFriendlyFailure(output, errorCode) {
    var mapper = (window.SmarsErrorMessages && window.SmarsErrorMessages.smarsFriendlyError)
      ? window.SmarsErrorMessages.smarsFriendlyError
      : function(o) { return { kidTitle: 'Das hat nicht geklappt', kidText: 'Bitte versuche es nochmal.', adultHint: '', raw: o }; };
    var info = mapper(output, errorCode);

    if (window.SmarsKidsMode) window.SmarsKidsMode.setMascot('sad-plug');

    setOverlayState({
      status: 'error',
      mascot: 'sad-plug',
      bounce: false,
      title: info.kidTitle,
      text: info.kidText,
      step1: '',
      step2: '',
      adultHint: info.adultHint,
      raw: info.raw,
      buttons: [
        { label: '🔄 Nochmal versuchen', cls: 'btn-warning', onClick: function() { startKidsUpload(true); } },
        { label: 'Schließen', cls: 'btn-default', onClick: closeOverlay }
      ]
    });
  }

  function startKidsUpload(isRetry) {
    var api = window.SmarsUpload;
    if (!api) return;

    var initialPort = api.getSelectedPort();
    var needsRefresh = Boolean(isRetry) || lastState.status === 'offline' || !initialPort || initialPort === 'no_com';

    if (needsRefresh && typeof api.refreshPorts === 'function') {
      if (window.SmarsKidsMode) window.SmarsKidsMode.setMascot('thinking');
      setOverlayState({
        status: 'running',
        mascot: 'thinking',
        bounce: true,
        title: '🔍 Suche deinen SMARS…',
        text: 'Einen kurzen Moment…',
        step1: '',
        step2: ''
      });
      Promise.resolve(api.refreshPorts(false)).then(function(freshState) {
        if (freshState) lastState = freshState;
        proceedWithUpload(api);
      });
      return;
    }

    proceedWithUpload(api);
  }

  function proceedWithUpload(api) {
    if (lastState.status === 'offline') {
      showFriendlyFailure('Server nicht erreichbar', 'SERVER_OFFLINE');
      return;
    }

    var port = api.getSelectedPort();
    if (!port || port === 'no_com') {
      showFriendlyFailure('Kein Port ausgewählt', 'NO_PORT');
      return;
    }

    var codeResult = api.getCurrentArduinoCode();
    var code = (codeResult && typeof codeResult === 'object') ? codeResult.code : codeResult;
    if (codeResult && typeof codeResult === 'object' && !codeResult.ok) {
      showFriendlyFailure(codeResult.error || 'Code konnte nicht erzeugt werden.', 'COMPILE_ERROR');
      return;
    }
    var fqbn = api.getSelectedFqbn();

    if (window.SmarsKidsMode) window.SmarsKidsMode.setMascot('thinking');

    setOverlayState({
      status: 'running',
      mascot: 'thinking',
      bounce: true,
      title: '1. Ich übersetze deine Blöcke…',
      text: 'Gleich geht es los!',
      step1: 'active',
      step2: ''
    });

    api.compileCode(code, fqbn, false)
      .then(function(compileRes) {
        if (!compileRes || !compileRes.ok) {
          showFriendlyFailure((compileRes && compileRes.output) || 'Kompilierfehler', (compileRes && compileRes.errorCode) || 'COMPILE_ERROR');
          return null;
        }
        setOverlayState({
          status: 'running',
          mascot: 'thinking',
          bounce: true,
          title: '2. Ich schicke es an SMARS…',
          text: 'Kabel jetzt noch nicht abziehen!',
          step1: 'done',
          step2: 'active'
        });
        return api.uploadCode(code, port, fqbn, false);
      })
      .then(function(uploadRes) {
        if (uploadRes === null) return;
        if (uploadRes && uploadRes.ok) {
          if (window.SmarsKidsMode) window.SmarsKidsMode.setMascot('celebrate');
          playSuccessChime();
          setOverlayState({
            status: 'success',
            mascot: 'celebrate',
            bounce: true,
            confetti: true,
            title: '🎉 Fertig!',
            text: 'Kabel abziehen, SMARS auf den Boden stellen und losfahren!',
            step1: 'done',
            step2: 'done',
            buttons: [
              { label: 'Super! Weiter bauen', cls: 'btn-success', onClick: function() {
                closeOverlay();
                if (window.SmarsKidsMode) window.SmarsKidsMode.setMascot('happy');
              }}
            ]
          });
        } else {
          showFriendlyFailure((uploadRes && uploadRes.output) || 'Upload fehlgeschlagen', uploadRes && uploadRes.errorCode);
        }
      })
      .catch(function(err) {
        showFriendlyFailure(String(err || 'Failed to fetch'), 'SERVER_OFFLINE');
      });
  }

  function updateBadge(state) {
    lastState = state || lastState;
    var badge = document.getElementById('kids_conn_badge');
    var portSel = document.getElementById('kids_port_select');
    var sendBtn = document.getElementById('kids_btn_send');
    if (!badge) return;

    badge.setAttribute('data-state', state.status);

    if (state.status === 'connected') {
      badge.textContent = '🟢 SMARS verbunden!';
      if (portSel) portSel.classList.remove('visible');
      if (sendBtn) sendBtn.classList.add('ready-pulse');
      if (window.SmarsKidsMode) window.SmarsKidsMode.setMascot('happy');
    } else if (state.status === 'multiple') {
      badge.textContent = '🟡 Anschluss wählen';
      if (sendBtn) sendBtn.classList.remove('ready-pulse');
      if (portSel) {
        portSel.innerHTML = '';
        var list = (Array.isArray(state.usbPorts) && state.usbPorts.length > 0)
          ? state.usbPorts
          : (state.ports || []);
        list.forEach(function(p) {
          var opt = document.createElement('option');
          opt.value = p.address;
          opt.textContent = p.label || p.address;
          if (p.address === state.selectedPort) opt.selected = true;
          portSel.appendChild(opt);
        });
        portSel.classList.add('visible');
      }
      if (window.SmarsKidsMode) window.SmarsKidsMode.setMascot('idle');
    } else if (state.status === 'offline') {
      badge.textContent = '⚠️ Helfer aus';
      if (portSel) portSel.classList.remove('visible');
      if (sendBtn) sendBtn.classList.remove('ready-pulse');
      if (window.SmarsKidsMode) window.SmarsKidsMode.setMascot('sad-plug');
    } else {
      badge.textContent = '🔌 SMARS anschließen';
      if (portSel) portSel.classList.remove('visible');
      if (sendBtn) sendBtn.classList.remove('ready-pulse');
      if (window.SmarsKidsMode) window.SmarsKidsMode.setMascot('sad-plug');
    }
  }

  function init() {
    var sendBtn = document.getElementById('kids_btn_send');
    var badge = document.getElementById('kids_conn_badge');
    var portSel = document.getElementById('kids_port_select');

    if (sendBtn) {
      sendBtn.addEventListener('click', startKidsUpload);
    }
    if (badge) {
      badge.addEventListener('click', function() {
        if (window.SmarsUpload && typeof window.SmarsUpload.refreshPorts === 'function') {
          window.SmarsUpload.refreshPorts(false);
        }
      });
    }
    if (portSel) {
      portSel.addEventListener('change', function() {
        if (window.SmarsUpload && typeof window.SmarsUpload.setSelectedPort === 'function') {
          window.SmarsUpload.setSelectedPort(portSel.value);
        }
      });
    }

    if (window.SmarsUpload && typeof window.SmarsUpload.onStateChange === 'function') {
      window.SmarsUpload.onStateChange(updateBadge);
      updateBadge(window.SmarsUpload.getState());
    }
  }

  window.SmarsUploadUI = {
    startUpload: startKidsUpload,
    closeOverlay: closeOverlay,
    updateBadge: updateBadge
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    setTimeout(init, 50);
  }
})();
