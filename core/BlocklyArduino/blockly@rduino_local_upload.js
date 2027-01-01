/**
 * Local Arduino CLI Verify & Upload integration for Blockly@rduino
 * Connects #serialport_ide, #btn_verify_local, and #btn_flash_local
 * to the local Node.js bridge server (server.js on http://127.0.0.1:3000).
 */
'use strict';

(function() {
  var API_BASE = (window.location &&
    window.location.protocol === 'http:' &&
    (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost'))
    ? window.location.origin
    : 'http://127.0.0.1:3000';

  var isBusy = false;
  var isFetchingPorts = false;
  var currentPortFetchPromise = null;
  var lastPortFetchAt = 0;
  var lastPortsSignature = '';
  var toastHideTimer = null;
  var currentToastStatus = null;
  var isToastDetailsExpanded = false;
  var lastOutputState = null;
  var stateListeners = [];
  var currentState = { status: 'disconnected', ports: [], usbPorts: [], selectedPort: 'no_com' };

  function emitState(status, ports, selectedPort) {
    var list = Array.isArray(ports) ? ports : [];
    var usbList = list.filter(function(p) { return Boolean(p && p.isUsb); });
    currentState = {
      status: status,
      ports: list,
      usbPorts: usbList,
      selectedPort: (usbList.length === 0 && status === 'disconnected') ? 'no_com' : (selectedPort || 'no_com')
    };
    for (var i = 0; i < stateListeners.length; i++) {
      try { stateListeners[i](currentState); } catch (e) {}
    }
  }

  function classifyStatus(ports) {
    if (!ports || ports.length === 0) return 'disconnected';
    var usbPorts = ports.filter(function(p) { return Boolean(p && p.isUsb); });
    if (usbPorts.length === 0) return 'disconnected';
    if (usbPorts.length === 1) return 'connected';
    return 'multiple';
  }

  function isCodeTabActive() {
    var arduinoPane = document.getElementById('content_arduino');
    return Boolean(arduinoPane && arduinoPane.classList.contains('active'));
  }

  function getDebugBox() {
    return document.getElementById('local_debug');
  }

  function scheduleToastAutoHide(delayMs) {
    if (toastHideTimer) {
      clearTimeout(toastHideTimer);
      toastHideTimer = null;
    }
    if (currentToastStatus === 'success' && !isToastDetailsExpanded) {
      toastHideTimer = setTimeout(function() {
        hideToast();
      }, delayMs);
    }
  }

  function getOrCreateToast() {
    var toast = document.getElementById('local_upload_toast');
    if (toast) return toast;

    toast = document.createElement('div');
    toast.id = 'local_upload_toast';
    toast.addEventListener('mouseenter', function() {
      if (toastHideTimer) {
        clearTimeout(toastHideTimer);
        toastHideTimer = null;
      }
    });
    toast.addEventListener('mouseleave', function() {
      scheduleToastAutoHide(3000);
    });
    document.body.appendChild(toast);
    return toast;
  }

  function hideToast() {
    if (toastHideTimer) {
      clearTimeout(toastHideTimer);
      toastHideTimer = null;
    }
    currentToastStatus = null;
    isToastDetailsExpanded = false;
    var toast = document.getElementById('local_upload_toast');
    if (toast) {
      toast.style.display = 'none';
    }
  }

  function showToast(title, details, status, borderColor, titleColor) {
    var toast = getOrCreateToast();
    if (toastHideTimer) {
      clearTimeout(toastHideTimer);
      toastHideTimer = null;
    }

    currentToastStatus = status;
    var hasDetails = Boolean(details && String(details).trim());
    var expandByDefault = (status === 'error');
    isToastDetailsExpanded = expandByDefault;

    toast.style.borderColor = borderColor;
    toast.innerHTML = '';

    var headerRow = document.createElement('div');
    headerRow.className = 'toast-header-row';

    var titleEl = document.createElement('div');
    titleEl.className = 'toast-title';
    titleEl.style.color = titleColor;
    titleEl.textContent = title;
    headerRow.appendChild(titleEl);

    var actions = document.createElement('div');
    actions.className = 'toast-actions';

    var bodyEl = null;

    if (hasDetails) {
      bodyEl = document.createElement('div');
      bodyEl.className = 'toast-body';
      bodyEl.textContent = details;
      bodyEl.style.display = expandByDefault ? 'block' : 'none';

      var toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'toast-btn';
      toggleBtn.textContent = expandByDefault ? 'Weniger' : 'Details';
      toggleBtn.addEventListener('click', function() {
        var isHidden = bodyEl.style.display === 'none';
        bodyEl.style.display = isHidden ? 'block' : 'none';
        isToastDetailsExpanded = isHidden;
        toggleBtn.textContent = isHidden ? 'Weniger' : 'Details';
        if (isHidden && toastHideTimer) {
          clearTimeout(toastHideTimer);
          toastHideTimer = null;
        }
      });
      actions.appendChild(toggleBtn);
    }

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-btn';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', 'Schließen');
    closeBtn.addEventListener('click', hideToast);
    actions.appendChild(closeBtn);

    headerRow.appendChild(actions);
    toast.appendChild(headerRow);

    if (bodyEl) {
      toast.appendChild(bodyEl);
    }

    toast.style.display = 'block';
    scheduleToastAutoHide(6000);
  }

  function setBusyState(busy) {
    isBusy = busy;
    var btnVerify = document.getElementById('btn_verify_local');
    var btnFlash = document.getElementById('btn_flash_local');
    var select = document.getElementById('serialport_ide');
    if (btnVerify) {
      btnVerify.disabled = busy;
      btnVerify.style.opacity = busy ? '0.6' : '';
      btnVerify.setAttribute('aria-busy', busy ? 'true' : 'false');
    }
    if (btnFlash) {
      btnFlash.disabled = busy;
      btnFlash.style.opacity = busy ? '0.6' : '';
      btnFlash.setAttribute('aria-busy', busy ? 'true' : 'false');
    }
    if (select) {
      select.disabled = busy;
    }
  }

  function setDebugOutput(title, details, status) {
    var borderColor = '#555';
    var titleColor = '#fff';
    if (status === 'success') {
      borderColor = '#2ca02c';
      titleColor = '#7fe87f';
    } else if (status === 'error') {
      borderColor = '#d9534f';
      titleColor = '#ff8a84';
    } else if (status === 'running') {
      borderColor = '#f0ad4e';
      titleColor = '#ffd584';
    }

    lastOutputState = {
      title: title,
      details: details,
      status: status,
      borderColor: borderColor,
      titleColor: titleColor
    };

    var box = getDebugBox();
    if (box) {
      box.style.backgroundColor = '#1e1e1e';
      box.style.color = '#e0e0e0';
      box.style.border = '2px solid ' + borderColor;
      box.style.borderRadius = '4px';
      box.style.padding = '10px 12px';
      box.style.marginTop = '8px';
      box.style.fontFamily = 'Consolas, monospace';
      box.style.fontSize = '13px';
      box.style.whiteSpace = 'pre-wrap';
      box.style.maxHeight = '220px';
      box.style.overflowY = 'auto';

      box.innerHTML = '';
      var header = document.createElement('div');
      header.style.fontWeight = 'bold';
      header.style.color = titleColor;
      header.style.marginBottom = details ? '6px' : '0';
      header.textContent = title;
      box.appendChild(header);

      if (details) {
        var body = document.createElement('div');
        body.textContent = details;
        box.appendChild(body);
      }
    }

    if (!isCodeTabActive()) {
      showToast(title, details, status, borderColor, titleColor);
    } else {
      hideToast();
    }
  }

  function getCurrentArduinoCode() {
    if (!isCodeTabActive() && window.Blockly && Blockly.Arduino && window.BlocklyDuino && BlocklyDuino.workspace) {
      try {
        var workspaceCode = Blockly.Arduino.workspaceToCode(BlocklyDuino.workspace);
        if (workspaceCode && workspaceCode.trim()) {
          return { ok: true, code: workspaceCode };
        }
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    }
    var pre = document.getElementById('pre_arduino');
    var code = pre ? (pre.textContent || pre.innerText || '') : '';
    if ((!code || !code.trim()) && window.Blockly && Blockly.Arduino && window.BlocklyDuino && BlocklyDuino.workspace) {
      try {
        code = Blockly.Arduino.workspaceToCode(BlocklyDuino.workspace);
      } catch (err) {
        return { ok: false, error: err && err.message ? err.message : String(err) };
      }
    }
    return { ok: true, code: code };
  }

  function resolveTargetFqbn() {
    try {
      if (window.profile && profile.defaultBoard && profile.defaultBoard.upload_arg && profile.defaultBoard.upload_arg !== 'none') {
        return profile.defaultBoard.upload_arg;
      }
    } catch (e) {}

    var select = document.getElementById('serialport_ide');
    if (select && select.selectedOptions && select.selectedOptions[0]) {
      var portFqbn = select.selectedOptions[0].getAttribute('data-fqbn');
      if (portFqbn) return portFqbn;
    }

    return 'arduino:avr:uno';
  }

  function parseJsonResponse(res) {
    return res.text().then(function(text) {
      var data = null;
      try {
        data = text ? JSON.parse(text) : {};
      } catch (e) {
        return {
          ok: false,
          output: 'Ungültige Serverantwort (HTTP ' + res.status + '): ' + (text ? text.slice(0, 300) : res.statusText)
        };
      }
      if (!res.ok && data && typeof data.ok === 'undefined') {
        data.ok = false;
      }
      return data;
    });
  }

  function enableControls() {
    if (isBusy) return;
    var select = document.getElementById('serialport_ide');
    var btnVerify = document.getElementById('btn_verify_local');
    var btnFlash = document.getElementById('btn_flash_local');

    if (select) select.removeAttribute('disabled');
    if (btnVerify) btnVerify.removeAttribute('disabled');
    if (btnFlash) btnFlash.removeAttribute('disabled');
  }

  function updatePortDropdown(ports) {
    var select = document.getElementById('serialport_ide');
    if (!select || isBusy || document.activeElement === select) return;

    var sig = JSON.stringify(ports.map(function(p) { return p.address + ':' + p.label; }));
    var currentValue = select.value;
    var previousValue = (currentValue && currentValue !== 'no_com')
      ? currentValue
      : (localStorage.getItem('smars_selected_port') || 'no_com');

    if (sig === lastPortsSignature && select.options.length > 0) {
      return;
    }
    lastPortsSignature = sig;

    select.innerHTML = '';

    var placeholder = document.createElement('option');
    placeholder.value = 'no_com';
    placeholder.textContent = ports.length > 0 ? 'Port wählen...' : 'Kein Port gefunden';
    select.appendChild(placeholder);

    var foundPrevious = false;
    var foundPreviousUsb = false;
    var preferredPort = null;
    var usbPorts = [];

    for (var i = 0; i < ports.length; i++) {
      var p = ports[i];
      var opt = document.createElement('option');
      opt.value = p.address;
      opt.textContent = p.label || p.address;
      if (p.fqbn) {
        opt.setAttribute('data-fqbn', p.fqbn);
      }
      select.appendChild(opt);

      if (p.isUsb) {
        usbPorts.push(p);
        if (!preferredPort) {
          preferredPort = p.address;
        }
        if (p.address === previousValue) {
          foundPreviousUsb = true;
        }
      }
      if (p.address === previousValue) {
        foundPrevious = true;
      }
    }

    var isKids = Boolean(document.body && document.body.classList.contains('kids-mode'));
    if (usbPorts.length === 1) {
      var singleUsb = usbPorts[0].address;
      select.value = singleUsb;
      localStorage.setItem('smars_selected_port', singleUsb);
    } else if (foundPreviousUsb && previousValue !== 'no_com') {
      select.value = previousValue;
    } else if (preferredPort) {
      select.value = preferredPort;
      localStorage.setItem('smars_selected_port', preferredPort);
    } else if (!isKids && foundPrevious && previousValue !== 'no_com') {
      select.value = previousValue;
    } else {
      select.value = 'no_com';
    }
  }

  function refreshPorts(showOfflineHint, force) {
    if (isFetchingPorts && currentPortFetchPromise) return currentPortFetchPromise;
    if (isBusy) return Promise.resolve(currentState);
    var now = Date.now();
    if (!force && (now - lastPortFetchAt) < 2000) return Promise.resolve(currentState);

    isFetchingPorts = true;
    lastPortFetchAt = now;

    currentPortFetchPromise = fetch(API_BASE + '/api/ports', { method: 'GET' })
      .then(parseJsonResponse)
      .then(function(data) {
        isFetchingPorts = false;
        currentPortFetchPromise = null;
        enableControls();
        if (data && Array.isArray(data.ports)) {
          updatePortDropdown(data.ports);
          var sel = document.getElementById('serialport_ide');
          emitState(classifyStatus(data.ports), data.ports, sel ? sel.value : 'no_com');
        }
        if (showOfflineHint && data && data.cliError) {
          setDebugOutput(
            '⚠️ Arduino CLI konnte Ports nicht abfragen.',
            data.cliError,
            'error'
          );
        }
        return currentState;
      })
      .catch(function() {
        isFetchingPorts = false;
        currentPortFetchPromise = null;
        enableControls();
        emitState('offline', [], 'no_com');
        if (showOfflineHint) {
          setDebugOutput(
            'Lokaler Arduino-Server ist noch nicht gestartet.',
            'Bitte starte im Projektordner (c:\\Projects\\smars-blockly):\n  node server.js\noder doppelklicke auf start.bat.',
            'error'
          );
        }
        return currentState;
      });

    return currentPortFetchPromise;
  }

  function runVerify() {
    if (isBusy) return;
    var codeResult = getCurrentArduinoCode();
    if (!codeResult.ok) {
      setDebugOutput('❌ Fehler bei der Code-Generierung', codeResult.error, 'error');
      return;
    }
    var code = codeResult.code;
    var verbose = Boolean(document.getElementById('detailedCompilation') && document.getElementById('detailedCompilation').checked);
    var fqbn = resolveTargetFqbn();

    setBusyState(true);
    setDebugOutput('⏳ Kompiliere Sketch für Arduino (' + fqbn + ')...', 'Bitte warten...', 'running');

    fetch(API_BASE + '/api/compile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code, fqbn: fqbn, verbose: verbose })
    })
      .then(parseJsonResponse)
      .then(function(data) {
        setBusyState(false);
        if (data && data.ok) {
          setDebugOutput('✅ Kompilierung erfolgreich! (' + (data.fqbn || fqbn) + ')', data.output || 'Keine Fehler gefunden.', 'success');
        } else {
          setDebugOutput('❌ Fehler beim Kompilieren', (data && (data.output || data.errorMessage)) || 'Unbekannter Fehler.', 'error');
        }
      })
      .catch(function(err) {
        setBusyState(false);
        setDebugOutput(
          '❌ Lokaler Arduino-Server nicht erreichbar!',
          'Bitte starte in PowerShell:\n  cd c:\\Projects\\smars-blockly\n  node server.js\n\nTechnischer Hinweis: ' + err,
          'error'
        );
      });
  }

  function runUpload() {
    if (isBusy) return;
    var select = document.getElementById('serialport_ide');
    var port = select ? select.value : 'no_com';

    if (!port || port === 'no_com') {
      setDebugOutput('⚠️ Bitte zuerst einen COM-Port im Dropdown auswählen!', 'Wähle oben neben dem Prüfen-Haken den Port deines Arduino Uno (z. B. COM3, COM4...) aus.', 'error');
      return;
    }

    var codeResult = getCurrentArduinoCode();
    if (!codeResult.ok) {
      setDebugOutput('❌ Fehler bei der Code-Generierung', codeResult.error, 'error');
      return;
    }
    var code = codeResult.code;
    var verbose = Boolean(document.getElementById('detailedCompilation') && document.getElementById('detailedCompilation').checked);
    var fqbn = resolveTargetFqbn();

    setBusyState(true);
    setDebugOutput('🚀 Kompiliere & lade hoch auf ' + port + ' (' + fqbn + ')...', 'Bitte warten und USB-Kabel nicht abziehen...', 'running');

    fetch(API_BASE + '/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code, port: port, fqbn: fqbn, verbose: verbose })
    })
      .then(parseJsonResponse)
      .then(function(data) {
        setBusyState(false);
        if (data && data.ok) {
          setDebugOutput('✅ Erfolgreich auf Arduino (' + port + ') hochgeladen!', data.output || 'Upload abgeschlossen.', 'success');
        } else {
          setDebugOutput('❌ Fehler beim Hochladen auf ' + port, (data && (data.output || data.errorMessage)) || 'Upload fehlgeschlagen.', 'error');
        }
      })
      .catch(function(err) {
        setBusyState(false);
        setDebugOutput(
          '❌ Lokaler Arduino-Server nicht erreichbar!',
          'Bitte starte in PowerShell:\n  cd c:\\Projects\\smars-blockly\n  node server.js\n\nTechnischer Hinweis: ' + err,
          'error'
        );
      });
  }

  function onSwitchToBlockView() {
    if (isBusy && lastOutputState) {
      showToast(
        lastOutputState.title,
        lastOutputState.details,
        lastOutputState.status,
        lastOutputState.borderColor,
        lastOutputState.titleColor
      );
    }
  }

  function initLocalUpload() {
    enableControls();

    var select = document.getElementById('serialport_ide');
    var btnVerify = document.getElementById('btn_verify_local');
    var btnFlash = document.getElementById('btn_flash_local');
    var tabArduino = document.getElementById('tab_arduino');
    var menuArduino = document.getElementById('menu_24');
    var tabBlocks = document.getElementById('tab_blocks');
    var menuBlocks = document.getElementById('menu_23');

    if (select) {
      select.addEventListener('change', function() {
        if (select.value && select.value !== 'no_com') {
          localStorage.setItem('smars_selected_port', select.value);
        }
      });
      select.addEventListener('mouseenter', function() {
        refreshPorts(false, false);
      });
    }

    if (btnVerify) {
      btnVerify.addEventListener('click', function(e) {
        e.preventDefault();
        runVerify();
      });
    }

    if (btnFlash) {
      btnFlash.addEventListener('click', function(e) {
        e.preventDefault();
        runUpload();
      });
    }

    if (tabArduino) {
      tabArduino.addEventListener('click', function() {
        hideToast();
        refreshPorts(true, true);
      });
    }

    if (menuArduino) {
      menuArduino.addEventListener('click', function() {
        hideToast();
        refreshPorts(true, true);
      });
    }

    if (tabBlocks) {
      tabBlocks.addEventListener('click', onSwitchToBlockView);
    }

    if (menuBlocks) {
      menuBlocks.addEventListener('click', onSwitchToBlockView);
    }

    refreshPorts(false, true);
    setInterval(function() {
      if (!isBusy && !document.hidden) {
        refreshPorts(false, false);
      }
    }, 4000);
  }

  function compileCode(code, fqbn, verbose) {
    return fetch(API_BASE + '/api/compile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code, fqbn: fqbn || resolveTargetFqbn(), verbose: Boolean(verbose) })
    }).then(parseJsonResponse);
  }

  function uploadCode(code, port, fqbn, verbose) {
    return fetch(API_BASE + '/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: code, port: port, fqbn: fqbn || resolveTargetFqbn(), verbose: Boolean(verbose) })
    }).then(parseJsonResponse);
  }

  window.SmarsUpload = {
    onStateChange: function(cb) {
      if (typeof cb === 'function') stateListeners.push(cb);
    },
    getState: function() { return currentState; },
    classifyStatus: classifyStatus,
    compileCode: compileCode,
    uploadCode: uploadCode,
    refreshPorts: function(showHint) { return refreshPorts(showHint, true); },
    getCurrentArduinoCode: function() {
      var res = getCurrentArduinoCode();
      return (res && typeof res === 'object') ? res : { ok: Boolean(res), code: res || '', error: '' };
    },
    getSelectedFqbn: resolveTargetFqbn,
    getSelectedPort: function() {
      var sel = document.getElementById('serialport_ide');
      return sel ? sel.value : 'no_com';
    },
    setSelectedPort: function(port) {
      var sel = document.getElementById('serialport_ide');
      if (sel && port) {
        sel.value = port;
        try { localStorage.setItem('smars_selected_port', port); } catch (e) {}
        emitState(currentState.status, currentState.ports, port);
      }
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLocalUpload);
  } else {
    initLocalUpload();
  }
})();
