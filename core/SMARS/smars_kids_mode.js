/**
 * SMARS Kids Mode Shell & Lehrer-Modus (Teacher Mode) Toggle
 * Keeps original Blockly@rduino UI completely intact behind Lehrer-Modus.
 */
'use strict';

(function() {
  var TEACHER_KEY = 'smars_teacher_mode';
  var HOLD_MS = 3000;
  var holdTimer = null;

  var SMARS_INLINE_TYPES = {
    smars_forward: true,
    smars_backward: true,
    smars_left: true,
    smars_right: true,
    smars_wait: true,
    smars_stop: true,
    smars_read_distance: true,
    smars_obstacle_closer: true,
    smars_invert_direction: true
  };

  function isTeacherMode() {
    try {
      return localStorage.getItem(TEACHER_KEY) === '1';
    } catch (e) {
      return false;
    }
  }

  function setTeacherMode(enabled) {
    try {
      localStorage.setItem(TEACHER_KEY, enabled ? '1' : '0');
    } catch (e) {}
    applyMode();
  }

  function resizeWorkspace() {
    setTimeout(function() {
      if (window.Blockly && window.BlocklyDuino && BlocklyDuino.workspace) {
        Blockly.svgResize(BlocklyDuino.workspace);
      }
    }, 60);
  }

  function applyMode() {
    var teacher = isTeacherMode();
    if (teacher) {
      document.body.classList.remove('kids-mode');
      document.body.classList.remove('sim-open');
    } else {
      document.body.classList.add('kids-mode');
      enforceSmarsInline();
    }
    if (window.SmarsRobotConfig && typeof window.SmarsRobotConfig.applyFontPreference === 'function') {
      window.SmarsRobotConfig.applyFontPreference();
    }
    resizeWorkspace();
  }

  function enforceSmarsInline() {
    if (!window.BlocklyDuino || !BlocklyDuino.workspace) return;
    var blocks = BlocklyDuino.workspace.getAllBlocks ? BlocklyDuino.workspace.getAllBlocks() : [];
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b && SMARS_INLINE_TYPES[b.type] && typeof b.setInputsInline === 'function') {
        if (!b.getInputsInline()) {
          b.setInputsInline(true);
        }
      }
    }
  }

  function seedDefaultSetupLoop(retries) {
    if (!window.BlocklyDuino || !BlocklyDuino.workspace || !window.Blockly) return;
    if (isTeacherMode()) return;

    var blocks = BlocklyDuino.workspace.getAllBlocks();
    if (blocks && blocks.length > 0) {
      enforceSmarsInline();
      return;
    }

    if (!Blockly.Blocks || !Blockly.Blocks['base_setup_loop']) {
      if (retries > 0) {
        setTimeout(function() { seedDefaultSetupLoop(retries - 1); }, 180);
      }
      return;
    }

    // Double check workspace is still empty before seeding
    if (BlocklyDuino.workspace.getAllBlocks().length > 0) return;

    var defaultXml =
      '<xml>' +
        '<block type="base_setup_loop" x="80" y="60"></block>' +
      '</xml>';
    try {
      var dom = Blockly.Xml.textToDom(defaultXml);
      Blockly.Xml.domToWorkspace(dom, BlocklyDuino.workspace);
    } catch (e) {
      console.warn('Could not seed default base_setup_loop:', e);
    }
  }

  function getActiveToolboxName() {
    var fromUrl = '';
    if (window.BlocklyDuino && typeof BlocklyDuino.getStringParamFromUrl === 'function') {
      fromUrl = BlocklyDuino.getStringParamFromUrl('toolbox', '');
    }
    if (fromUrl) return fromUrl;
    try {
      return sessionStorage.getItem('toolbox') || (window.BlocklyDuino ? BlocklyDuino.selectedToolbox : 'toolbox_smars_1');
    } catch (e) {
      return 'toolbox_smars_1';
    }
  }

  function switchLevel(toolboxName) {
    if (!window.BlocklyDuino) return;
    try {
      sessionStorage.removeItem('toolboxids');
      sessionStorage.setItem('toolbox', toolboxName);
    } catch (e) {}

    BlocklyDuino.loadToolboxDefinition(toolboxName);

    var buttons = document.querySelectorAll('.kids-level-btn');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle('active', buttons[i].getAttribute('data-toolbox') === toolboxName);
    }

    if (BlocklyDuino.workspace && typeof BlocklyDuino.buildToolbox === 'function') {
      var xmlStr = BlocklyDuino.buildToolbox();
      BlocklyDuino.workspace.updateToolbox(xmlStr);
      BlocklyDuino.workspace.render();
    }
    if (typeof BlocklyDuino.openConfigToolbox === 'function') {
      BlocklyDuino.openConfigToolbox();
    }
  }

  function buildKidsHeader() {
    var container = document.getElementById('kids_header');
    if (!container) return;

    var activeTb = getActiveToolboxName();

    container.innerHTML =
      '<div class="kids-group">' +
        '<div class="kids-brand">' +
          '<img id="kids_mascot_img" src="media/smars/mascot/idle.svg" alt="SMARS" title="Dein SMARS Roboter" />' +
        '</div>' +
        '<div class="kids-levels" role="group" aria-label="Stufe wählen">' +
          '<button type="button" class="kids-level-btn" data-toolbox="toolbox_smars_1">⭐ Starter</button>' +
          '<button type="button" class="kids-level-btn" data-toolbox="toolbox_smars_2">⭐⭐ Entdecker</button>' +
          '<button type="button" class="kids-level-btn" data-toolbox="toolbox_smars_3">⭐⭐⭐ Profi</button>' +
        '</div>' +
      '</div>' +
      '<div class="kids-group">' +
        '<button type="button" class="kids-btn kids-btn-light" id="kids_btn_missions" title="Spannende Aufgaben">📚 Aufgaben</button>' +
        '<button type="button" class="kids-btn" id="kids_btn_save" title="Projekt speichern">💾 Speichern</button>' +
        '<button type="button" class="kids-btn" id="kids_btn_load" title="Projekt öffnen">📂 Öffnen</button>' +
        '<button type="button" class="kids-btn kids-btn-icon" id="kids_btn_undo" title="Rückgängig (Strg+Z)">↩️</button>' +
        '<button type="button" class="kids-btn kids-btn-icon" id="kids_btn_redo" title="Wiederholen (Strg+Y)">↪️</button>' +
      '</div>' +
      '<div class="kids-group">' +
        '<button type="button" class="kids-btn kids-btn-sim" id="kids_btn_sim" title="Fahrt am Bildschirm testen">▶️ Probelauf</button>' +
        '<button type="button" class="kids-btn" id="kids_btn_robot_cfg" title="Mein Roboter einstellen">🔧 Mein Roboter</button>' +
        '<div class="kids-conn-wrap">' +
          '<span id="kids_conn_badge" data-state="disconnected" title="Klicken zum Suchen">🔌 SMARS suchen…</span>' +
          '<select id="kids_port_select" title="Roboter-Anschluss wählen"></select>' +
        '</div>' +
        '<button type="button" class="kids-btn" id="kids_btn_send" title="Programm an SMARS senden">🚀 An SMARS senden</button>' +
        '<button type="button" class="kids-btn kids-btn-icon kids-btn-code" id="kids_btn_code" title="Code ansehen">&lt;/&gt;</button>' +
        '<button type="button" id="kids_btn_teacher" title="Lehrer-Modus: 3 Sek. gedrückt halten (oder Strg+Umschalt+L)">' +
          '<span>⚙️</span>' +
          '<svg class="hold-ring" viewBox="0 0 38 38"><circle class="hold-progress" cx="19" cy="19" r="17"></circle></svg>' +
        '</button>' +
      '</div>';

    // Highlight active level pill
    var levelBtns = container.querySelectorAll('.kids-level-btn');
    for (var i = 0; i < levelBtns.length; i++) {
      var tb = levelBtns[i].getAttribute('data-toolbox');
      levelBtns[i].classList.toggle('active', tb === activeTb);
      levelBtns[i].addEventListener('click', (function(name) {
        return function() { switchLevel(name); };
      })(tb));
    }

    // Delegate actions to existing handlers
    document.getElementById('kids_btn_save').addEventListener('click', function() {
      var el = document.getElementById('btn_saveXML');
      if (el) el.click();
    });
    document.getElementById('kids_btn_load').addEventListener('click', function() {
      var el = document.getElementById('btn_fakeload');
      if (el) el.click();
    });
    document.getElementById('kids_btn_undo').addEventListener('click', function() {
      if (window.BlocklyDuino && typeof BlocklyDuino.Undo === 'function') BlocklyDuino.Undo();
    });
    document.getElementById('kids_btn_redo').addEventListener('click', function() {
      if (window.BlocklyDuino && typeof BlocklyDuino.Redo === 'function') BlocklyDuino.Redo();
    });
    document.getElementById('kids_btn_missions').addEventListener('click', function() {
      if (window.SmarsMissionsUI && typeof window.SmarsMissionsUI.openModal === 'function') {
        window.SmarsMissionsUI.openModal();
      }
    });
    document.getElementById('kids_btn_robot_cfg').addEventListener('click', function() {
      if (window.SmarsRobotConfig && typeof window.SmarsRobotConfig.openModal === 'function') {
        window.SmarsRobotConfig.openModal();
      }
    });
    document.getElementById('kids_btn_sim').addEventListener('click', function() {
      if (window.SmarsSimulator && typeof window.SmarsSimulator.toggle === 'function') {
        window.SmarsSimulator.toggle();
      }
    });
    document.getElementById('kids_mascot_img').addEventListener('click', function() {
      if (window.SmarsMissionsUI && typeof window.SmarsMissionsUI.openModal === 'function') {
        window.SmarsMissionsUI.openModal();
      }
    });

    // Code toggle button
    var codeBtn = document.getElementById('kids_btn_code');
    codeBtn.addEventListener('click', function() {
      var isActive = codeBtn.classList.contains('active');
      if (isActive) {
        var blocksLink = document.querySelector('#tab_blocks a');
        if (blocksLink) blocksLink.click();
        codeBtn.classList.remove('active');
      } else {
        var arduinoLink = document.querySelector('#tab_arduino a');
        if (arduinoLink) arduinoLink.click();
        codeBtn.classList.add('active');
      }
      resizeWorkspace();
    });

    // Long-press gear button (3s) to unlock Lehrer-Modus
    var teacherBtn = document.getElementById('kids_btn_teacher');
    function startHold(e) {
      if (e.type === 'mousedown' && e.button !== 0) return;
      teacherBtn.classList.add('holding');
      clearTimeout(holdTimer);
      holdTimer = setTimeout(function() {
        teacherBtn.classList.remove('holding');
        setTeacherMode(true);
      }, HOLD_MS);
    }
    function cancelHold() {
      teacherBtn.classList.remove('holding');
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    teacherBtn.addEventListener('mousedown', startHold);
    teacherBtn.addEventListener('touchstart', startHold, { passive: true });
    teacherBtn.addEventListener('mouseup', cancelHold);
    teacherBtn.addEventListener('mouseleave', cancelHold);
    teacherBtn.addEventListener('touchend', cancelHold);
    teacherBtn.addEventListener('touchcancel', cancelHold);
  }

  function buildBackToKidsButton() {
    if (document.getElementById('btn_back_to_kids')) return;
    var btn = document.createElement('button');
    btn.id = 'btn_back_to_kids';
    btn.type = 'button';
    btn.innerHTML = '👶 Zurück zum Kinder-Modus';
    btn.addEventListener('click', function() {
      setTeacherMode(false);
    });
    document.body.appendChild(btn);
  }

  function wrapDiscardConfirm() {
    if (!window.BlocklyDuino || BlocklyDuino.__smarsDiscardWrapped) return;
    BlocklyDuino.__smarsDiscardWrapped = true;
    BlocklyDuino.discard = function() {
      if (!BlocklyDuino.workspace) return;
      var count = BlocklyDuino.workspace.getAllBlocks().length;
      if (count === 0) return;
      if (window.confirm('Möchtest du wirklich alle Blöcke löschen?')) {
        BlocklyDuino.workspace.clear();
        var search = window.location.search;
        var newsearch = search.replace(/([?&]url=)[^&]*/, '');
        window.history.pushState(search, 'Title', newsearch);
        if (typeof BlocklyDuino.renderContent === 'function') {
          BlocklyDuino.renderContent();
        }
      }
    };
  }

  function bindTeacherShortcut() {
    document.addEventListener('keydown', function(e) {
      if (e.ctrlKey && e.shiftKey && (e.key === 'L' || e.key === 'l')) {
        e.preventDefault();
        setTeacherMode(!isTeacherMode());
      }
    });
  }

  function initKidsMode() {
    // Apply body class immediately to avoid flicker
    if (!isTeacherMode()) {
      document.body.classList.add('kids-mode');
    }

    buildKidsHeader();
    buildBackToKidsButton();
    bindTeacherShortcut();
    wrapDiscardConfirm();

    // Hook into BlocklyDuino.init completion so default block seeding & inline enforcement run reliably
    if (window.BlocklyDuino && typeof BlocklyDuino.init === 'function' && !BlocklyDuino.__smarsInitWrapped) {
      BlocklyDuino.__smarsInitWrapped = true;
      var origInit = BlocklyDuino.init;
      BlocklyDuino.init = function() {
        var res = origInit.apply(this, arguments);
        // Re-apply German kid overrides in case Code.initLanguage overwrote UI strings
        if (window.jQuery) {
          setTimeout(function() {
            applyMode();
            seedDefaultSetupLoop(15);
            // Also keep inline enforced after workspace changes (e.g. loading XML)
            if (BlocklyDuino.workspace && BlocklyDuino.workspace.addChangeListener) {
              BlocklyDuino.workspace.addChangeListener(function(ev) {
                if (!isTeacherMode() && ev && ev.type === 'create') {
                  enforceSmarsInline();
                }
              });
            }
          }, 100);
        }
        return res;
      };
    } else {
      setTimeout(function() {
        applyMode();
        seedDefaultSetupLoop(15);
      }, 250);
    }
  }

  window.SmarsKidsMode = {
    isTeacherMode: isTeacherMode,
    setTeacherMode: setTeacherMode,
    switchLevel: switchLevel,
    enforceSmarsInline: enforceSmarsInline,
    setMascot: function(state) {
      var img = document.getElementById('kids_mascot_img');
      if (img) {
        var valid = { idle: 1, happy: 1, thinking: 1, celebrate: 1, 'sad-plug': 1 };
        var s = valid[state] ? state : 'idle';
        img.src = 'media/smars/mascot/' + s + '.svg';
      }
    }
  };

  // Set class early before DOMContentLoaded if body exists
  if (document.body && !isTeacherMode()) {
    document.body.classList.add('kids-mode');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initKidsMode);
  } else {
    initKidsMode();
  }
})();
