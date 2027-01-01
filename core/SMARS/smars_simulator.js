/**
 * SMARS 2D "Probelauf" Path Preview Panel (Canvas Renderer & Playback UI).
 */
'use strict';

(function() {
  var isOpen = false;
  var isPlaying = false;
  var speedMult = 1;
  var simResult = null;
  var stepIndex = 0;
  var stepElapsedMs = 0;
  var lastFrameTs = 0;
  var rafId = null;
  var obstacles = [];
  var freePlayWall = false;
  var DEFAULT_WALL = [{ x1: -0.9, y1: -1.6, x2: 0.9, y2: -1.6 }];

  function ensurePanel() {
    var existing = document.getElementById('kids_sim_panel');
    if (existing) return existing;

    var panel = document.createElement('div');
    panel.id = 'kids_sim_panel';
    panel.innerHTML =
      '<div class="sim-header">' +
        '<div class="sim-title">▶️ Probelauf</div>' +
        '<div style="display:flex;gap:6px;align-items:center;">' +
          '<button type="button" class="sim-btn" id="sim_btn_wall" title="Wand hinstellen oder wegnehmen">🧱 Wand</button>' +
          '<button type="button" class="sim-btn" id="sim_btn_close" title="Schließen">&times;</button>' +
        '</div>' +
      '</div>' +
      '<div class="sim-canvas-wrap">' +
        '<canvas id="smars_sim_canvas" width="520" height="520"></canvas>' +
      '</div>' +
      '<div class="sim-note" id="sim_note">Drücke auf Start, um deinen Roboter auszuprobieren!</div>' +
      '<div class="sim-controls">' +
        '<button type="button" class="sim-btn sim-btn-primary" id="sim_btn_play">▶️ Start</button>' +
        '<button type="button" class="sim-btn" id="sim_btn_pause">⏸️ Pause</button>' +
        '<button type="button" class="sim-btn" id="sim_btn_reset">🔄 Neustart</button>' +
        '<button type="button" class="sim-btn" id="sim_btn_speed">⚡ 1×</button>' +
      '</div>';

    document.body.appendChild(panel);

    document.getElementById('sim_btn_close').addEventListener('click', close);
    document.getElementById('sim_btn_play').addEventListener('click', play);
    document.getElementById('sim_btn_pause').addEventListener('click', pause);
    document.getElementById('sim_btn_reset').addEventListener('click', reset);
    document.getElementById('sim_btn_speed').addEventListener('click', function() {
      speedMult = speedMult === 1 ? 2 : 1;
      this.textContent = '⚡ ' + speedMult + '×';
    });
    document.getElementById('sim_btn_wall').addEventListener('click', function() {
      freePlayWall = !freePlayWall;
      this.classList.toggle('sim-btn-warn', freePlayWall);
      this.textContent = freePlayWall ? '🧱 Wand weg' : '🧱 Wand';
      reset();
    });

    window.addEventListener('resize', drawCurrent);
    return panel;
  }

  function getActiveObstacles() {
    if (obstacles && obstacles.length > 0) return obstacles;
    return freePlayWall ? DEFAULT_WALL : [];
  }

  function runSimulationFromWorkspace() {
    if (!window.SmarsSimulatorEngine || !window.BlocklyDuino || !BlocklyDuino.workspace) {
      return { steps: [], warnings: [], loopTruncated: false };
    }
    var cfg = (window.SmarsRobotConfig && typeof window.SmarsRobotConfig.load === 'function')
      ? window.SmarsRobotConfig.load()
      : { secPerCell: 1.0, secPer90: 0.5, inverted: false };
    var roots = window.SmarsSimulatorEngine.workspaceToAst(BlocklyDuino.workspace);
    return window.SmarsSimulatorEngine.simulate(roots, {
      calibration: cfg,
      obstacles: getActiveObstacles()
    });
  }

  function updateNote() {
    var noteEl = document.getElementById('sim_note');
    if (!noteEl || !simResult) return;
    if (simResult.steps.length === 0) {
      noteEl.textContent = 'Baue erst Fahr-Blöcke in dein Programm!';
      return;
    }
    var msgs = [];
    if (simResult.loopTruncated) {
      msgs.push('„Immer wiederholen“ zeigt 3 Runden (…und immer so weiter).');
    }
    if (simResult.warnings && simResult.warnings.length > 0) {
      msgs.push('Hinweis: Manche Blöcke kann der Probelauf noch nicht zeigen.');
    }
    noteEl.textContent = msgs.length ? msgs.join(' ') : 'Bereit! (' + simResult.steps.length + ' Schritte)';
  }

  function getInterpolatedPose() {
    if (!simResult || !simResult.steps.length) {
      return { x: 0, y: 0, angle: -Math.PI / 2, activeBlockId: null };
    }
    if (stepIndex >= simResult.steps.length) {
      var last = simResult.steps[simResult.steps.length - 1];
      return { x: last.endX, y: last.endY, angle: last.endAngle, activeBlockId: null };
    }
    var st = simResult.steps[stepIndex];
    var t = st.durationMs > 0 ? Math.min(1, stepElapsedMs / st.durationMs) : 1;
    return {
      x: st.startX + (st.endX - st.startX) * t,
      y: st.startY + (st.endY - st.startY) * t,
      angle: st.startAngle + (st.endAngle - st.startAngle) * t,
      activeBlockId: st.blockId
    };
  }

  function drawCurrent() {
    var canvas = document.getElementById('smars_sim_canvas');
    if (!canvas) return;

    var wrap = canvas.parentElement;
    var w = Math.max(260, wrap.clientWidth || 440);
    var h = Math.max(260, wrap.clientHeight || 440);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    // Compute camera scale so full path + obstacles fit comfortably
    var minX = -2.2, maxX = 2.2, minY = -2.4, maxY = 2.0;
    var activeObs = getActiveObstacles();
    if (simResult && simResult.steps) {
      simResult.steps.forEach(function(st) {
        minX = Math.min(minX, st.startX - 0.7, st.endX - 0.7);
        maxX = Math.max(maxX, st.startX + 0.7, st.endX + 0.7);
        minY = Math.min(minY, st.startY - 0.7, st.endY - 0.7);
        maxY = Math.max(maxY, st.startY + 0.7, st.endY + 0.7);
      });
    }
    activeObs.forEach(function(s) {
      minX = Math.min(minX, s.x1 - 0.5, s.x2 - 0.5);
      maxX = Math.max(maxX, s.x1 + 0.5, s.x2 + 0.5);
      minY = Math.min(minY, s.y1 - 0.5, s.y2 - 0.5);
      maxY = Math.max(maxY, s.y1 + 0.5, s.y2 + 0.5);
    });

    var cellPx = Math.min(w / (maxX - minX), h / (maxY - minY));
    var cx = (minX + maxX) / 2;
    var cy = (minY + maxY) / 2;

    function toPx(x, y) {
      return {
        x: w / 2 + (x - cx) * cellPx,
        y: h / 2 + (y - cy) * cellPx
      };
    }

    // Background grid
    ctx.fillStyle = '#F8FBFF';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#DCE6F2';
    ctx.lineWidth = 1;
    for (var gx = Math.floor(minX) - 1; gx <= Math.ceil(maxX) + 1; gx++) {
      var p1 = toPx(gx, minY - 2);
      var p2 = toPx(gx, maxY + 2);
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }
    for (var gy = Math.floor(minY) - 1; gy <= Math.ceil(maxY) + 1; gy++) {
      var q1 = toPx(minX - 2, gy);
      var q2 = toPx(maxX + 2, gy);
      ctx.beginPath(); ctx.moveTo(q1.x, q1.y); ctx.lineTo(q2.x, q2.y); ctx.stroke();
    }

    // Start marker
    var startP = toPx(0, 0);
    ctx.fillStyle = 'rgba(76, 175, 80, 0.25)';
    ctx.beginPath(); ctx.arc(startP.x, startP.y, Math.max(8, cellPx * 0.22), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2E7D32';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('START', startP.x, startP.y + Math.max(20, cellPx * 0.42));

    // Obstacles
    ctx.strokeStyle = '#E53935';
    ctx.lineWidth = Math.max(6, cellPx * 0.14);
    ctx.lineCap = 'round';
    activeObs.forEach(function(seg) {
      var a = toPx(seg.x1, seg.y1);
      var b = toPx(seg.x2, seg.y2);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    });

    var pose = getInterpolatedPose();

    // Draw completed & current path trail
    if (simResult && simResult.steps.length) {
      ctx.lineWidth = Math.max(4, cellPx * 0.08);
      ctx.lineCap = 'round';
      for (var i = 0; i <= Math.min(stepIndex, simResult.steps.length - 1); i++) {
        var st = simResult.steps[i];
        var ex = (i === stepIndex && stepIndex < simResult.steps.length) ? pose.x : st.endX;
        var ey = (i === stepIndex && stepIndex < simResult.steps.length) ? pose.y : st.endY;
        if (Math.hypot(ex - st.startX, ey - st.startY) < 0.005) continue;
        var pa = toPx(st.startX, st.startY);
        var pb = toPx(ex, ey);
        ctx.strokeStyle = st.type === 'smars_backward' ? '#FF9800' : '#00A6A6';
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
      }
    }

    // Draw SMARS robot sprite
    var rp = toPx(pose.x, pose.y);
    var sz = Math.max(16, cellPx * 0.34);
    ctx.save();
    ctx.translate(rp.x, rp.y);
    ctx.rotate(pose.angle + Math.PI / 2); // local -Y is front

    // Treads
    ctx.fillStyle = '#455A64';
    ctx.fillRect(-sz * 0.85, -sz * 0.7, sz * 0.28, sz * 1.4);
    ctx.fillRect(sz * 0.57, -sz * 0.7, sz * 0.28, sz * 1.4);
    // Body
    ctx.fillStyle = '#42A5F5';
    ctx.strokeStyle = '#1565C0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(-sz * 0.58, -sz * 0.68, sz * 1.16, sz * 1.36, 6)
                 : ctx.rect(-sz * 0.58, -sz * 0.68, sz * 1.16, sz * 1.36);
    ctx.fill();
    ctx.stroke();
    // Ultrasonic sensor eyes at the front (-Y)
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#263238';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(-sz * 0.26, -sz * 0.38, sz * 0.16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(sz * 0.26, -sz * 0.38, sz * 0.16, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // Direction nose triangle
    ctx.fillStyle = '#FFD54F';
    ctx.beginPath();
    ctx.moveTo(0, -sz * 0.88);
    ctx.lineTo(-sz * 0.18, -sz * 0.58);
    ctx.lineTo(sz * 0.18, -sz * 0.58);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function highlight(blockId) {
    if (window.BlocklyDuino && BlocklyDuino.workspace && typeof BlocklyDuino.workspace.highlightBlock === 'function') {
      try { BlocklyDuino.workspace.highlightBlock(blockId || null); } catch (e) {}
    }
  }

  function tick(ts) {
    if (!isPlaying) return;
    if (!lastFrameTs) lastFrameTs = ts;
    var dt = (ts - lastFrameTs) * speedMult;
    lastFrameTs = ts;

    if (simResult && stepIndex < simResult.steps.length) {
      stepElapsedMs += dt;
      while (stepIndex < simResult.steps.length && stepElapsedMs >= simResult.steps[stepIndex].durationMs) {
        stepElapsedMs -= simResult.steps[stepIndex].durationMs;
        stepIndex++;
      }
      if (stepIndex < simResult.steps.length) {
        highlight(simResult.steps[stepIndex].blockId);
      } else {
        highlight(null);
        isPlaying = false;
        var noteEl = document.getElementById('sim_note');
        if (noteEl) {
          noteEl.textContent = simResult.loopTruncated
            ? 'Fertig! (…und immer so weiter)'
            : '🎉 Probelauf fertig!';
        }
      }
    } else {
      isPlaying = false;
      highlight(null);
    }

    drawCurrent();
    if (isPlaying) {
      rafId = requestAnimationFrame(tick);
    }
  }

  function play() {
    ensurePanel();
    if (!simResult || stepIndex >= simResult.steps.length) {
      simResult = runSimulationFromWorkspace();
      stepIndex = 0;
      stepElapsedMs = 0;
      updateNote();
    }
    if (!simResult.steps.length) {
      drawCurrent();
      return;
    }
    isPlaying = true;
    lastFrameTs = 0;
    highlight(simResult.steps[stepIndex].blockId);
    rafId = requestAnimationFrame(tick);
  }

  function pause() {
    isPlaying = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function reset() {
    pause();
    simResult = runSimulationFromWorkspace();
    stepIndex = 0;
    stepElapsedMs = 0;
    highlight(null);
    updateNote();
    drawCurrent();
  }

  function open() {
    ensurePanel();
    isOpen = true;
    document.body.classList.add('sim-open');
    setTimeout(function() {
      if (window.Blockly && window.BlocklyDuino && BlocklyDuino.workspace) {
        Blockly.svgResize(BlocklyDuino.workspace);
      }
      reset();
    }, 80);
  }

  function close() {
    pause();
    highlight(null);
    isOpen = false;
    document.body.classList.remove('sim-open');
    setTimeout(function() {
      if (window.Blockly && window.BlocklyDuino && BlocklyDuino.workspace) {
        Blockly.svgResize(BlocklyDuino.workspace);
      }
    }, 80);
  }

  function toggle() {
    if (isOpen) close(); else open();
  }

  window.SmarsSimulator = {
    open: open,
    close: close,
    toggle: toggle,
    play: play,
    pause: pause,
    reset: reset,
    setObstacles: function(list) {
      obstacles = Array.isArray(list) ? list : [];
      if (isOpen) reset();
    },
    getLastResult: function() { return simResult; }
  };
})();
