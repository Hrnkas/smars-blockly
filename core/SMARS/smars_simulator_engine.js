/**
 * Pure, DOM-free 2D Simulator Engine for SMARS Blockly.
 * Evaluates a simplified Blockly AST into timed animation steps.
 * Coordinate convention: x right, y down, angle = -Math.PI/2 points UP.
 * 1 grid cell = 20 cm for ultrasonic distance raycasting (max 40 cm).
 */
(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SmarsSimulatorEngine = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function() {
  'use strict';

  var CM_PER_CELL = 20;
  var MAX_DISTANCE_CM = 40;
  var MAX_LOOP_ITERATIONS = 3;
  var MAX_TOTAL_STEPS = 120;

  /**
   * Ray-segment intersection distance in cells (Infinity if no hit).
   */
  function raySegmentDistance(ox, oy, dx, dy, seg) {
    var sx = seg.x2 - seg.x1;
    var sy = seg.y2 - seg.y1;
    var denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-9) return Infinity;
    var qpx = seg.x1 - ox;
    var qpy = seg.y1 - oy;
    var t = (qpx * sy - qpy * sx) / denom;
    var u = (qpx * dy - qpy * dx) / denom;
    if (t >= 0 && u >= 0 && u <= 1) {
      return t;
    }
    return Infinity;
  }

  /**
   * Computes ultrasonic distance in cm from pose along facing direction.
   */
  function measureDistanceCm(pose, obstacles) {
    if (!obstacles || !obstacles.length) return MAX_DISTANCE_CM;
    var effAngle = pose.inverted ? pose.angle + Math.PI : pose.angle;
    var dx = Math.cos(effAngle);
    var dy = Math.sin(effAngle);
    var bestCells = Infinity;

    for (var i = 0; i < obstacles.length; i++) {
      var d = raySegmentDistance(pose.x, pose.y, dx, dy, obstacles[i]);
      if (d < bestCells) bestCells = d;
    }

    if (!isFinite(bestCells)) return MAX_DISTANCE_CM;
    var cm = bestCells * CM_PER_CELL;
    return cm > MAX_DISTANCE_CM ? MAX_DISTANCE_CM : Math.max(0, cm);
  }

  /**
   * Converts a live Blockly block into a plain AST node.
   */
  function blockToAst(block) {
    if (!block) return null;
    if (typeof block.isEnabled === 'function' && !block.isEnabled()) {
      return blockToAst(block.getNextBlock ? block.getNextBlock() : null);
    }

    var node = {
      id: block.id || '',
      type: block.type || '',
      fields: {},
      values: {},
      statements: {},
      next: null
    };

    var inputs = block.inputList || [];
    for (var i = 0; i < inputs.length; i++) {
      var inp = inputs[i];
      var fieldRow = inp.fieldRow || [];
      for (var f = 0; f < fieldRow.length; f++) {
        var field = fieldRow[f];
        if (field.name) {
          node.fields[field.name] = typeof field.getValue === 'function' ? field.getValue() : field.text_;
        }
      }
      if (inp.connection && inp.connection.targetBlock) {
        var target = inp.connection.targetBlock();
        if (target) {
          if (inp.type === 1 /* Blockly.INPUT_VALUE */) {
            node.values[inp.name] = blockToAst(target);
          } else if (inp.type === 3 /* Blockly.NEXT_STATEMENT */) {
            node.statements[inp.name] = blockToAst(target);
          }
        }
      }
    }

    if (block.elseifCount_) node.elseifCount = block.elseifCount_;
    if (block.elseCount_) node.elseCount = block.elseCount_;
    if (typeof block.getNextBlock === 'function' && block.getNextBlock()) {
      node.next = blockToAst(block.getNextBlock());
    }
    return node;
  }

  /**
   * Extracts top-level AST roots from a live Blockly workspace.
   */
  function workspaceToAst(workspace) {
    if (!workspace || typeof workspace.getTopBlocks !== 'function') return [];
    var tops = workspace.getTopBlocks(true) || [];
    var roots = [];
    for (var i = 0; i < tops.length; i++) {
      var ast = blockToAst(tops[i]);
      if (ast) roots.push(ast);
    }
    return roots;
  }

  function evalNumber(node, ctx, fallback) {
    if (!node) return fallback;
    switch (node.type) {
      case 'math_number': {
        var raw = String(node.fields.NUM !== undefined ? node.fields.NUM : fallback).replace(/,/g, '.');
        var v = parseFloat(raw);
        return isNaN(v) ? fallback : v;
      }
      case 'smars_read_distance':
        return measureDistanceCm(ctx.pose, ctx.obstacles);
      case 'math_arithmetic': {
        var a = evalNumber(node.values.A, ctx, 0);
        var b = evalNumber(node.values.B, ctx, 0);
        var op = node.fields.OP;
        if (op === 'ADD') return a + b;
        if (op === 'MINUS') return a - b;
        if (op === 'MULTIPLY') return a * b;
        if (op === 'DIVIDE') return b === 0 ? 0 : a / b;
        if (op === 'POWER') return Math.pow(a, b);
        return a;
      }
      default:
        ctx.addWarning(node.type);
        return fallback;
    }
  }

  function evalBool(node, ctx) {
    if (!node) return false;
    switch (node.type) {
      case 'logic_boolean':
        return node.fields.BOOL === 'TRUE';
      case 'smars_obstacle_closer': {
        var threshold = evalNumber(node.values.CM, ctx, 15);
        return measureDistanceCm(ctx.pose, ctx.obstacles) < threshold;
      }
      case 'logic_compare': {
        var a = evalNumber(node.values.A, ctx, 0);
        var b = evalNumber(node.values.B, ctx, 0);
        var op = node.fields.OP || 'EQ';
        if (op === 'EQ') return a === b;
        if (op === 'NEQ') return a !== b;
        if (op === 'LT') return a < b;
        if (op === 'LTE') return a <= b;
        if (op === 'GT') return a > b;
        if (op === 'GTE') return a >= b;
        return false;
      }
      case 'logic_operation': {
        var l = evalBool(node.values.A, ctx);
        var r = evalBool(node.values.B, ctx);
        return node.fields.OP === 'OR' ? (l || r) : (l && r);
      }
      case 'logic_negate':
        return !evalBool(node.values.BOOL, ctx);
      default:
        ctx.addWarning(node.type);
        return false;
    }
  }

  function pushStep(ctx, blockId, type, durationSec, newX, newY, newAngle, meta) {
    if (ctx.steps.length >= MAX_TOTAL_STEPS) {
      ctx.stepLimitReached = true;
      return;
    }
    var step = {
      blockId: blockId,
      type: type,
      startX: ctx.pose.x,
      startY: ctx.pose.y,
      startAngle: ctx.pose.angle,
      endX: newX,
      endY: newY,
      endAngle: newAngle,
      durationMs: Math.max(120, Math.round(Math.max(0, durationSec) * 1000)),
      meta: meta || null
    };
    ctx.pose.x = newX;
    ctx.pose.y = newY;
    ctx.pose.angle = newAngle;
    ctx.steps.push(step);
  }

  function execChain(startNode, ctx) {
    var node = startNode;
    while (node && !ctx.stepLimitReached) {
      execSingle(node, ctx);
      node = node.next;
    }
  }

  function execSingle(node, ctx) {
    if (!node || ctx.stepLimitReached) return;
    var secPerCell = ctx.calibration.secPerCell || 1.0;
    var secPer90 = ctx.calibration.secPer90 || 0.5;
    var inv = ctx.pose.inverted;

    switch (node.type) {
      case 'smars_setup_motors': {
        ctx.pose.inverted = node.fields.INVERT_DIR === 'TRUE';
        break;
      }
      case 'smars_setup_ultrasonic':
        // Ignored in 2D preview
        break;
      case 'smars_invert_direction': {
        ctx.pose.inverted = node.fields.INVERT_DIR === 'TRUE';
        break;
      }
      case 'smars_forward':
      case 'smars_backward': {
        var sec = Math.max(0, evalNumber(node.values.SECONDS, ctx, 1));
        var dist = sec / secPerCell;
        var sign = (node.type === 'smars_forward') ? 1 : -1;
        if (inv) sign = -sign;
        var nx = ctx.pose.x + Math.cos(ctx.pose.angle) * dist * sign;
        var ny = ctx.pose.y + Math.sin(ctx.pose.angle) * dist * sign;
        pushStep(ctx, node.id, node.type, sec, nx, ny, ctx.pose.angle);
        break;
      }
      case 'smars_left':
      case 'smars_right': {
        var tSec = Math.max(0, evalNumber(node.values.SECONDS, ctx, 0.5));
        var turnRad = (tSec / secPer90) * (Math.PI / 2);
        var dir = (node.type === 'smars_right') ? 1 : -1;
        if (inv) dir = -dir;
        pushStep(ctx, node.id, node.type, tSec, ctx.pose.x, ctx.pose.y, ctx.pose.angle + dir * turnRad);
        break;
      }
      case 'smars_wait': {
        var wSec = Math.max(0, evalNumber(node.values.SECONDS, ctx, 1));
        pushStep(ctx, node.id, 'smars_wait', wSec, ctx.pose.x, ctx.pose.y, ctx.pose.angle);
        break;
      }
      case 'smars_stop': {
        pushStep(ctx, node.id, 'smars_stop', 0.25, ctx.pose.x, ctx.pose.y, ctx.pose.angle);
        break;
      }
      case 'controls_repeat':
      case 'controls_repeat_ext': {
        var times = node.type === 'controls_repeat'
          ? parseInt(node.fields.TIMES, 10) || 0
          : Math.round(evalNumber(node.values.TIMES, ctx, 0));
        times = Math.max(0, Math.min(20, times));
        for (var i = 0; i < times && !ctx.stepLimitReached; i++) {
          execChain(node.statements.DO, ctx);
        }
        break;
      }
      case 'controls_if': {
        var matched = false;
        var ifCount = 1 + (node.elseifCount || 0);
        for (var idx = 0; idx < ifCount; idx++) {
          var condNode = node.values['IF' + idx];
          if (condNode && evalBool(condNode, ctx)) {
            execChain(node.statements['DO' + idx], ctx);
            matched = true;
            break;
          }
        }
        if (!matched && node.statements.ELSE) {
          execChain(node.statements.ELSE, ctx);
        }
        break;
      }
      case 'base_setup':
        execChain(node.statements.DO, ctx);
        break;
      case 'base_loop':
        if (node.statements.LOOP) {
          ctx.loopTruncated = true;
          for (var l = 0; l < MAX_LOOP_ITERATIONS && !ctx.stepLimitReached; l++) {
            execChain(node.statements.LOOP, ctx);
          }
        }
        break;
      case 'base_setup_loop':
        execChain(node.statements.DO, ctx);
        if (node.statements.LOOP) {
          ctx.loopTruncated = true;
          for (var lp = 0; lp < MAX_LOOP_ITERATIONS && !ctx.stepLimitReached; lp++) {
            execChain(node.statements.LOOP, ctx);
          }
        }
        break;
      default:
        ctx.addWarning(node.type);
        break;
    }
  }

  /**
   * Simulates an array of top-level AST roots.
   */
  function simulate(roots, options) {
    var opts = options || {};
    var cal = opts.calibration || {};
    var warnSet = {};
    var ctx = {
      pose: {
        x: 0,
        y: 0,
        angle: -Math.PI / 2,
        inverted: Boolean(cal.inverted)
      },
      calibration: {
        secPerCell: Number(cal.secPerCell) > 0 ? Number(cal.secPerCell) : 1.0,
        secPer90: Number(cal.secPer90) > 0 ? Number(cal.secPer90) : 0.5
      },
      obstacles: Array.isArray(opts.obstacles) ? opts.obstacles : [],
      steps: [],
      warnings: [],
      loopTruncated: false,
      stepLimitReached: false,
      addWarning: function(typeName) {
        if (typeName && !warnSet[typeName]) {
          warnSet[typeName] = true;
          ctx.warnings.push(typeName);
        }
      }
    };

    var list = Array.isArray(roots) ? roots : (roots ? [roots] : []);
    // If a base_setup_loop exists, run it primarily; otherwise run top-level stacks in order.
    var setupLoop = null;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && (list[i].type === 'base_setup_loop' || list[i].type === 'base_setup' || list[i].type === 'base_loop')) {
        setupLoop = list[i];
        execSingle(setupLoop, ctx);
      }
    }
    if (!setupLoop) {
      for (var j = 0; j < list.length; j++) {
        execChain(list[j], ctx);
      }
    }

    return {
      steps: ctx.steps,
      warnings: ctx.warnings,
      loopTruncated: ctx.loopTruncated,
      stepLimitReached: ctx.stepLimitReached,
      finalPose: ctx.pose
    };
  }

  return {
    CM_PER_CELL: CM_PER_CELL,
    MAX_DISTANCE_CM: MAX_DISTANCE_CM,
    MAX_LOOP_ITERATIONS: MAX_LOOP_ITERATIONS,
    measureDistanceCm: measureDistanceCm,
    blockToAst: blockToAst,
    workspaceToAst: workspaceToAst,
    simulate: simulate
  };
});
