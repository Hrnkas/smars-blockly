/**
 * SMARS Guided Mission Cards ("Aufgaben").
 * Loads missions from window.SmarsMissions (offline bundle) or examples/smars/missions.json.
 */
'use strict';

(function() {
  var COMPLETED_KEY = 'smars_completed_missions';
  var missionsCache = null;
  var activeMission = null;

  function getCompletedMap() {
    try {
      return JSON.parse(localStorage.getItem(COMPLETED_KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  function markCompleted(id) {
    if (!id) return;
    var map = getCompletedMap();
    map[id] = true;
    try {
      localStorage.setItem(COMPLETED_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  function fetchMissions(cb) {
    if (Array.isArray(window.SmarsMissions) && window.SmarsMissions.length) {
      missionsCache = window.SmarsMissions;
      cb(missionsCache);
      return;
    }
    if (missionsCache) {
      cb(missionsCache);
      return;
    }
    fetch('./examples/smars/missions.json')
      .then(function(r) { return r.json(); })
      .then(function(list) {
        missionsCache = Array.isArray(list) ? list : [];
        cb(missionsCache);
      })
      .catch(function() {
        cb([]);
      });
  }

  function loadMissionXml(relUrl, cb) {
    var cleanKey = String(relUrl || '').replace(/^\.\//, '');
    if (window.BlocklyDuinoExampleXmls && window.BlocklyDuinoExampleXmls[cleanKey]) {
      cb(window.BlocklyDuinoExampleXmls[cleanKey]);
      return;
    }
    fetch('./examples/' + cleanKey)
      .then(function(r) { return r.text(); })
      .then(function(xml) { cb(xml); })
      .catch(function(e) { console.warn('Could not load mission XML:', relUrl, e); });
  }

  var bannerHideTimer = null;

  function ensureBanner() {
    var existing = document.getElementById('kids_mission_banner');
    if (existing) return existing;
    var banner = document.createElement('div');
    banner.id = 'kids_mission_banner';
    banner.innerHTML =
      '<div id="kids_mission_banner_text"></div>' +
      '<button type="button" class="mission-done-btn" id="kids_mission_done_btn" title="Klicke hier, wenn dein SMARS die Aufgabe geschafft hat!">☐ Fertig!</button>' +
      '<button type="button" class="mission-banner-close" id="kids_mission_close_btn" title="Schließen">&times;</button>';
    document.body.appendChild(banner);

    document.getElementById('kids_mission_close_btn').addEventListener('click', function() {
      if (bannerHideTimer) {
        clearTimeout(bannerHideTimer);
        bannerHideTimer = null;
      }
      banner.classList.remove('visible');
    });
    document.getElementById('kids_mission_done_btn').addEventListener('click', function() {
      var doneBtn = document.getElementById('kids_mission_done_btn');
      if (activeMission) {
        markCompleted(activeMission.id);
        if (window.SmarsKidsMode) window.SmarsKidsMode.setMascot('celebrate');
      }
      if (doneBtn) {
        doneBtn.classList.remove('already-done');
        doneBtn.classList.add('is-done');
        doneBtn.textContent = '✅ Geschafft!';
      }
      if (bannerHideTimer) clearTimeout(bannerHideTimer);
      bannerHideTimer = setTimeout(function() {
        banner.classList.remove('visible');
        bannerHideTimer = null;
      }, 900);
    });
    return banner;
  }

  function showBanner(mission) {
    var banner = ensureBanner();
    if (bannerHideTimer) {
      clearTimeout(bannerHideTimer);
      bannerHideTimer = null;
    }
    var textEl = document.getElementById('kids_mission_banner_text');
    textEl.innerHTML = '<span class="mission-tag">AUFGABE</span> <strong>' + mission.emoji + ' ' + mission.title + ':</strong> ' + mission.goal;

    var doneBtn = document.getElementById('kids_mission_done_btn');
    if (doneBtn) {
      doneBtn.classList.remove('is-done');
      var completed = getCompletedMap();
      if (completed[mission.id]) {
        doneBtn.classList.add('already-done');
        doneBtn.textContent = '✓ Schon geschafft';
      } else {
        doneBtn.classList.remove('already-done');
        doneBtn.textContent = '☐ Fertig!';
      }
    }
    banner.classList.add('visible');
  }

  function startMission(mission, useSolution) {
    activeMission = mission;

    // Switch to mission's toolbox level
    var tbName = 'toolbox_smars_' + (mission.level || 1);
    if (window.SmarsKidsMode && typeof window.SmarsKidsMode.switchLevel === 'function') {
      window.SmarsKidsMode.switchLevel(tbName);
    }

    // Update simulator obstacles if simulator loaded
    if (window.SmarsSimulator && typeof window.SmarsSimulator.setObstacles === 'function') {
      window.SmarsSimulator.setObstacles(mission.obstacles || []);
    }

    var xmlPath = useSolution ? mission.solution_xml : mission.start_xml;
    loadMissionXml(xmlPath, function(xmlText) {
      if (!xmlText || !window.Blockly || !window.BlocklyDuino || !BlocklyDuino.workspace) return;
      try {
        BlocklyDuino.workspace.clear();
        var dom = Blockly.Xml.textToDom(xmlText);
        Blockly.Xml.domToWorkspace(dom, BlocklyDuino.workspace);
        if (window.SmarsKidsMode && !window.SmarsKidsMode.isTeacherMode()) {
          window.SmarsKidsMode.enforceSmarsInline();
        }
        if (typeof BlocklyDuino.renderArduinoCodePreview === 'function') {
          BlocklyDuino.renderArduinoCodePreview();
        }
      } catch (e) {
        console.error('Error loading mission XML:', e);
      }
    });

    showBanner(mission);
    if (window.jQuery) window.jQuery('#smarsMissionsModal').modal('hide');
  }

  function ensureModal() {
    var existing = document.getElementById('smarsMissionsModal');
    if (existing) return existing;

    var modal = document.createElement('div');
    modal.id = 'smarsMissionsModal';
    modal.className = 'modal fade smars-modal';
    modal.setAttribute('tabindex', '-1');
    modal.setAttribute('role', 'dialog');
    modal.innerHTML =
      '<div class="modal-dialog modal-lg" role="document">' +
        '<div class="modal-content">' +
          '<div class="modal-header">' +
            '<button type="button" class="close" data-dismiss="modal" aria-label="Schließen"><span>&times;</span></button>' +
            '<h4 class="modal-title">📚 Spannende SMARS-Aufgaben</h4>' +
          '</div>' +
          '<div class="modal-body">' +
            '<div class="smars-missions-grid" id="smars_missions_grid"></div>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(modal);
    return modal;
  }

  function renderCards(missions) {
    var grid = document.getElementById('smars_missions_grid');
    if (!grid) return;
    grid.innerHTML = '';

    var completed = getCompletedMap();
    var isTeacher = window.SmarsKidsMode && window.SmarsKidsMode.isTeacherMode();

    missions.forEach(function(m) {
      var card = document.createElement('div');
      card.className = 'smars-mission-card' + (completed[m.id] ? ' completed' : '');

      var starsStr = '';
      for (var s = 0; s < (m.stars || 1); s++) starsStr += '⭐';

      card.innerHTML =
        (completed[m.id] ? '<span class="smars-mission-badge">✓ Geschafft</span>' : '') +
        '<img class="smars-mission-img" src="' + (m.image || 'media/smars/mascot/idle.svg') + '" alt="' + m.title + '" />' +
        '<div class="smars-mission-stars">' + starsStr + '</div>' +
        '<div class="smars-mission-title">' + (m.emoji || '') + ' ' + m.title + '</div>' +
        '<div class="smars-mission-goal">' + m.goal + '</div>' +
        '<div class="smars-mission-actions">' +
          '<button type="button" class="btn btn-primary btn-sm" style="border-radius:999px;font-weight:700;flex:1;">Los geht\'s!</button>' +
          (isTeacher ? '<button type="button" class="btn btn-default btn-sm js-solution" style="border-radius:999px;font-weight:700;">Lösung</button>' : '') +
        '</div>';

      card.querySelector('.btn-primary').addEventListener('click', function() {
        startMission(m, false);
      });
      var solBtn = card.querySelector('.js-solution');
      if (solBtn) {
        solBtn.addEventListener('click', function() {
          startMission(m, true);
        });
      }
      grid.appendChild(card);
    });
  }

  function openModal() {
    ensureModal();
    fetchMissions(function(list) {
      renderCards(list);
      if (window.jQuery) window.jQuery('#smarsMissionsModal').modal('show');
    });
  }

  window.SmarsMissionsUI = {
    openModal: openModal,
    startMission: startMission,
    getActiveMission: function() { return activeMission; },
    markCompleted: markCompleted,
    fetchMissions: fetchMissions
  };
})();
