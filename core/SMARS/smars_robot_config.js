/**
 * SMARS Robot Settings ("Mein Roboter") Modal & Persistence.
 * Stores per-computer calibration in localStorage.smars_robot_config.
 */
(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(null);
  } else {
    root.SmarsRobotConfig = factory(root);
  }
})(typeof window !== 'undefined' ? window : globalThis, function(win) {
  'use strict';

  var STORAGE_KEY = 'smars_robot_config';

  var DEFAULT_CONFIG = {
    configVersion: 2,
    motorL: 4,
    motorR: 2,
    trimL: 0,
    trimR: 0,
    inverted: false,
    trig: 'A0',
    echo: 'A1',
    secPerCell: 1.0,
    secPer90: 0.5,
    dyslexicFont: false
  };

  function clamp(num, min, max) {
    return Math.max(min, Math.min(max, num));
  }

  /**
   * Maps a single "Geradeaus" slider (-50..+50) to motor trims.
   * Negative = robot pulls left (slow down right / speed up left slightly).
   * Positive = robot pulls right (slow down left / speed up right slightly).
   */
  function trimSliderToMotors(sliderVal) {
    var v = clamp(Math.round(Number(sliderVal) || 0), -50, 50);
    if (v === 0) return { trimL: 0, trimR: 0 };
    if (v > 0) {
      // Pulls right -> slow right motor slightly (or boost left) -> boost right slows turn right;
      // actually if robot drifts RIGHT, left wheel is faster than right wheel, so slow LEFT wheel (trimL = -v).
      return { trimL: -v, trimR: 0 };
    }
    // Pulls left -> right wheel is faster than left wheel, so slow RIGHT wheel (trimR = v).
    return { trimL: 0, trimR: v };
  }

  /**
   * Inverse mapping from motor trims to slider value (-50..+50).
   */
  function motorsToTrimSlider(trimL, trimR) {
    var l = Number(trimL) || 0;
    var r = Number(trimR) || 0;
    return clamp(Math.round(r - l), -50, 50);
  }

  function mergeConfig(raw) {
    var src = (raw && typeof raw === 'object') ? raw : {};
    var cfg = {
      configVersion: DEFAULT_CONFIG.configVersion,
      motorL: clamp(parseInt(src.motorL, 10) || DEFAULT_CONFIG.motorL, 1, 4),
      motorR: clamp(parseInt(src.motorR, 10) || DEFAULT_CONFIG.motorR, 1, 4),
      trimL: clamp(parseInt(src.trimL, 10) || 0, -50, 50),
      trimR: clamp(parseInt(src.trimR, 10) || 0, -50, 50),
      inverted: Boolean(src.inverted),
      trig: /^A[0-5]$/.test(src.trig) ? src.trig : DEFAULT_CONFIG.trig,
      echo: /^A[0-5]$/.test(src.echo) ? src.echo : DEFAULT_CONFIG.echo,
      secPerCell: Number(src.secPerCell) > 0 ? Number(src.secPerCell) : DEFAULT_CONFIG.secPerCell,
      secPer90: Number(src.secPer90) > 0 ? Number(src.secPer90) : DEFAULT_CONFIG.secPer90,
      dyslexicFont: Boolean(src.dyslexicFont)
    };
    return cfg;
  }

  function load() {
    if (!win || !win.localStorage) return mergeConfig(DEFAULT_CONFIG);
    try {
      var raw = win.localStorage.getItem(STORAGE_KEY);
      if (!raw) return mergeConfig(DEFAULT_CONFIG);
      var parsed = JSON.parse(raw);
      // Migrate v1 defaults (M1/M2) to v2 defaults (M4/M2)
      var ver = parseInt(parsed && parsed.configVersion, 10) || 1;
      if (ver < 2) {
        if (parsed && parseInt(parsed.motorL, 10) === 1 && parseInt(parsed.motorR, 10) === 2) {
          parsed.motorL = 4;
        }
        parsed.configVersion = 2;
        var migrated = mergeConfig(parsed);
        try { win.localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated)); } catch (e) {}
        return migrated;
      }
      return mergeConfig(parsed);
    } catch (e) {
      return mergeConfig(DEFAULT_CONFIG);
    }
  }

  function applyFontPreference() {
    if (!win || !win.document || !win.document.body) return;
    var cfg = load();
    win.document.body.classList.toggle('smars-dyslexic', Boolean(cfg.dyslexicFont));
  }

  function save(partialOrFull) {
    var merged = mergeConfig(Object.assign({}, load(), partialOrFull || {}));
    if (win && win.localStorage) {
      try {
        win.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      } catch (e) {}
    }
    applyFontPreference();
    if (win && win.BlocklyDuino && typeof win.BlocklyDuino.renderArduinoCodePreview === 'function') {
      try { win.BlocklyDuino.renderArduinoCodePreview(); } catch (e) {}
    }
    if (win && win.BlocklyDuino && typeof win.BlocklyDuino.renderContent === 'function' && win.BlocklyDuino.selectedTab === 'arduino') {
      try { win.BlocklyDuino.renderContent(); } catch (e) {}
    }
    return merged;
  }

  function buildPinOptions(selected) {
    var pins = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5'];
    return pins.map(function(p) {
      return '<option value="' + p + '"' + (p === selected ? ' selected' : '') + '>' + p + '</option>';
    }).join('');
  }

  function buildMotorOptions(selected) {
    return [1, 2, 3, 4].map(function(m) {
      return '<option value="' + m + '"' + (m === selected ? ' selected' : '') + '>M' + m + '</option>';
    }).join('');
  }

  function ensureModal() {
    if (!win || !win.document) return null;
    var existing = win.document.getElementById('smarsRobotConfigModal');
    if (existing) return existing;

    var modal = win.document.createElement('div');
    modal.id = 'smarsRobotConfigModal';
    modal.className = 'modal fade smars-modal';
    modal.setAttribute('tabindex', '-1');
    modal.setAttribute('role', 'dialog');
    modal.innerHTML =
      '<div class="modal-dialog" role="document">' +
        '<div class="modal-content">' +
          '<div class="modal-header">' +
            '<button type="button" class="close" data-dismiss="modal" aria-label="Schließen"><span>&times;</span></button>' +
            '<h4 class="modal-title">🔧 Mein Roboter einstellen</h4>' +
          '</div>' +
          '<div class="modal-body">' +
            '<div class="smars-cfg-diagram">' +
              '<svg id="smars_cfg_svg" viewBox="0 0 240 130" width="240" height="130">' +
                '<defs><marker id="smarsArrow" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto">' +
                  '<path d="M0,0 L8,4 L0,8 Z" fill="#1E88E5"/></marker></defs>' +
                '<path id="smars_cfg_path" d="M120,108 Q120,60 120,16" fill="none" stroke="#1E88E5" stroke-width="4" stroke-dasharray="6,5" marker-end="url(#smarsArrow)"/>' +
                '<g id="smars_cfg_bot" transform="translate(120,76)">' +
                  '<rect x="-30" y="-22" width="10" height="44" rx="4" fill="#455A64"/>' +
                  '<rect x="20" y="-22" width="10" height="44" rx="4" fill="#455A64"/>' +
                  '<rect x="-20" y="-20" width="40" height="40" rx="8" fill="#42A5F5" stroke="#1565C0" stroke-width="2"/>' +
                  '<circle cx="-9" cy="-12" r="5" fill="#E3F2FD" stroke="#37474F" stroke-width="1.5"/>' +
                  '<circle cx="9" cy="-12" r="5" fill="#E3F2FD" stroke="#37474F" stroke-width="1.5"/>' +
                '</g>' +
              '</svg>' +
              '<div id="smars_cfg_trim_hint" style="font-size:13px;font-weight:700;color:#1565C0;">Fährt schön geradeaus!</div>' +
            '</div>' +
            '<div class="smars-cfg-card">' +
              '<div style="font-weight:800;font-size:15px;margin-bottom:4px;">Geradeaus-Korrektur</div>' +
              '<div class="smars-cfg-slider-row">' +
                '<span>⬅ zieht links</span>' +
                '<input type="range" id="smars_cfg_slider" min="-50" max="50" step="1" value="0" />' +
                '<span>zieht rechts ➡</span>' +
              '</div>' +
              '<div style="text-align:center;font-size:12px;color:#64748B;">' +
                'Wert: <strong id="smars_cfg_slider_val">0</strong>' +
                ' (Links: <span id="smars_cfg_trimL_val">0</span> / Rechts: <span id="smars_cfg_trimR_val">0</span>)' +
              '</div>' +
            '</div>' +
            '<div class="smars-cfg-card">' +
              '<label class="smars-cfg-toggle">' +
                '<input type="checkbox" id="smars_cfg_inverted" />' +
                '<span>Aufsatz hinten? (Vorwärts &amp; Rückwärts tauschen)</span>' +
              '</label>' +
            '</div>' +
            '<div class="smars-cfg-card">' +
              '<label class="smars-cfg-toggle">' +
                '<input type="checkbox" id="smars_cfg_dyslexic" />' +
                '<span>Große Leseschrift (OpenDyslexic)</span>' +
              '</label>' +
            '</div>' +
            '<details class="smars-adult-details" id="smars_cfg_adult">' +
              '<summary>Für Erwachsene / Lehrkräfte (Motoren, Pins &amp; Probelauf)</summary>' +
              '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px;font-size:13px;">' +
                '<label>Motor Links<select class="form-control input-sm" id="smars_cfg_motorL"></select></label>' +
                '<label>Motor Rechts<select class="form-control input-sm" id="smars_cfg_motorR"></select></label>' +
                '<label>Ultraschall Trig<select class="form-control input-sm" id="smars_cfg_trig"></select></label>' +
                '<label>Ultraschall Echo<select class="form-control input-sm" id="smars_cfg_echo"></select></label>' +
                '<label>Sek. pro Feld (Probelauf)<input type="number" step="0.1" min="0.1" max="5" class="form-control input-sm" id="smars_cfg_secCell" /></label>' +
                '<label>Sek. für 90°-Drehung<input type="number" step="0.1" min="0.1" max="3" class="form-control input-sm" id="smars_cfg_sec90" /></label>' +
              '</div>' +
            '</details>' +
          '</div>' +
          '<div class="modal-footer">' +
            '<button type="button" class="btn btn-default" id="smars_cfg_reset" style="float:left;border-radius:999px;">Zurücksetzen</button>' +
            '<button type="button" class="btn btn-default" data-dismiss="modal" style="border-radius:999px;">Abbrechen</button>' +
            '<button type="button" class="btn btn-primary" id="smars_cfg_save" style="border-radius:999px;font-weight:700;">💾 Speichern</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    win.document.body.appendChild(modal);

    function updateDiagram(sliderVal) {
      var v = parseInt(sliderVal, 10) || 0;
      var trims = trimSliderToMotors(v);
      win.document.getElementById('smars_cfg_slider_val').textContent = v;
      win.document.getElementById('smars_cfg_trimL_val').textContent = trims.trimL;
      win.document.getElementById('smars_cfg_trimR_val').textContent = trims.trimR;

      var pathEl = win.document.getElementById('smars_cfg_path');
      var botEl = win.document.getElementById('smars_cfg_bot');
      var hintEl = win.document.getElementById('smars_cfg_trim_hint');
      var endX = 120 + (v * 1.4);
      var ctrlX = 120 + (v * 0.5);
      pathEl.setAttribute('d', 'M120,108 Q' + ctrlX + ',60 ' + endX + ',16');
      botEl.setAttribute('transform', 'translate(120,76) rotate(' + (v * 0.35) + ')');

      if (v === 0) {
        hintEl.textContent = 'Fährt schön geradeaus!';
      } else if (v > 0) {
        hintEl.textContent = 'Korrektur: links etwas bremsen (' + trims.trimL + ')';
      } else {
        hintEl.textContent = 'Korrektur: rechts etwas bremsen (' + trims.trimR + ')';
      }
    }

    var slider = win.document.getElementById('smars_cfg_slider');
    slider.addEventListener('input', function() { updateDiagram(slider.value); });

    win.document.getElementById('smars_cfg_reset').addEventListener('click', function() {
      populateModal(DEFAULT_CONFIG);
    });

    win.document.getElementById('smars_cfg_save').addEventListener('click', function() {
      var trims = trimSliderToMotors(slider.value);
      save({
        motorL: parseInt(win.document.getElementById('smars_cfg_motorL').value, 10),
        motorR: parseInt(win.document.getElementById('smars_cfg_motorR').value, 10),
        trimL: trims.trimL,
        trimR: trims.trimR,
        inverted: win.document.getElementById('smars_cfg_inverted').checked,
        trig: win.document.getElementById('smars_cfg_trig').value,
        echo: win.document.getElementById('smars_cfg_echo').value,
        secPerCell: parseFloat(win.document.getElementById('smars_cfg_secCell').value) || 1.0,
        secPer90: parseFloat(win.document.getElementById('smars_cfg_sec90').value) || 0.5,
        dyslexicFont: win.document.getElementById('smars_cfg_dyslexic').checked
      });
      if (win.jQuery) win.jQuery('#smarsRobotConfigModal').modal('hide');
    });

    modal._updateDiagram = updateDiagram;
    return modal;
  }

  function populateModal(cfg) {
    var modal = ensureModal();
    if (!modal) return;
    var sliderVal = motorsToTrimSlider(cfg.trimL, cfg.trimR);
    win.document.getElementById('smars_cfg_slider').value = sliderVal;
    win.document.getElementById('smars_cfg_inverted').checked = Boolean(cfg.inverted);
    win.document.getElementById('smars_cfg_dyslexic').checked = Boolean(cfg.dyslexicFont);
    win.document.getElementById('smars_cfg_motorL').innerHTML = buildMotorOptions(cfg.motorL);
    win.document.getElementById('smars_cfg_motorR').innerHTML = buildMotorOptions(cfg.motorR);
    win.document.getElementById('smars_cfg_trig').innerHTML = buildPinOptions(cfg.trig);
    win.document.getElementById('smars_cfg_echo').innerHTML = buildPinOptions(cfg.echo);
    win.document.getElementById('smars_cfg_secCell').value = cfg.secPerCell;
    win.document.getElementById('smars_cfg_sec90').value = cfg.secPer90;
    modal._updateDiagram(sliderVal);

    var adultDetails = win.document.getElementById('smars_cfg_adult');
    if (win.SmarsKidsMode && win.SmarsKidsMode.isTeacherMode()) {
      adultDetails.setAttribute('open', 'open');
    } else {
      adultDetails.removeAttribute('open');
    }
  }

  function openModal() {
    ensureModal();
    populateModal(load());
    if (win && win.jQuery) {
      win.jQuery('#smarsRobotConfigModal').modal('show');
    }
  }

  if (win && win.document) {
    if (win.document.readyState === 'loading') {
      win.document.addEventListener('DOMContentLoaded', applyFontPreference);
    } else {
      applyFontPreference();
    }
  }

  return {
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    trimSliderToMotors: trimSliderToMotors,
    motorsToTrimSlider: motorsToTrimSlider,
    mergeConfig: mergeConfig,
    load: load,
    save: save,
    openModal: openModal,
    applyFontPreference: applyFontPreference
  };
});
