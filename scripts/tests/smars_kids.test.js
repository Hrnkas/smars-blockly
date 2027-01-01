'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { smarsFriendlyError } = require('../../core/SMARS/smars_error_messages.js');
const { normalizeDecimalComma } = require('../../core/SMARS/smars_fieldnumber_comma.js');
const {
  DEFAULT_CONFIG,
  trimSliderToMotors,
  motorsToTrimSlider,
  mergeConfig
} = require('../../core/SMARS/smars_robot_config.js');
const {
  measureDistanceCm,
  simulate
} = require('../../core/SMARS/smars_simulator_engine.js');

describe('smars_error_messages', () => {
  it('maps missing AFMotor_R4.h library', () => {
    const res = smarsFriendlyError('fatal error: AFMotor_R4.h: No such file or directory');
    assert.match(res.kidTitle, /Puzzleteil/);
    assert.match(res.adultHint, /AFMotor_R4\.h/);
  });

  it('maps busy port error', () => {
    const res = smarsFriendlyError('avrdude: ser_open(): can\'t open device "\\\\.\\COM5": Access is denied.');
    assert.match(res.kidTitle, /beschäftigt/);
  });

  it('maps sync timeout error', () => {
    const res = smarsFriendlyError('avrdude: stk500_getsync(): not in sync: resp=0x00');
    assert.match(res.kidTitle, /antwortet nicht/);
  });

  it('maps errorCode NO_PORT and SERVER_OFFLINE', () => {
    assert.match(smarsFriendlyError('', 'NO_PORT').kidTitle, /finde deinen SMARS nicht/);
    assert.match(smarsFriendlyError('', 'SERVER_OFFLINE').kidTitle, /schläft/);
  });

  it('maps compile errors', () => {
    assert.match(smarsFriendlyError('error: expected \';\' before \'}\' token').kidTitle, /Block passt nicht/);
  });
});

describe('smars_fieldnumber_comma', () => {
  it('converts German decimal commas to dots', () => {
    assert.equal(normalizeDecimalComma('0,5'), '0.5');
    assert.equal(normalizeDecimalComma('1,25'), '1.25');
    assert.equal(normalizeDecimalComma('2.5'), '2.5');
    assert.equal(normalizeDecimalComma('1.000,5'), '1000.5');
    assert.equal(normalizeDecimalComma('1,000.5'), '1000.5');
    assert.equal(normalizeDecimalComma('O,5'), '0.5');
  });
});

describe('smars_robot_config', () => {
  it('maps trim slider symmetrically and round-trips', () => {
    assert.deepEqual(trimSliderToMotors(0), { trimL: 0, trimR: 0 });
    assert.deepEqual(trimSliderToMotors(15), { trimL: -15, trimR: 0 });
    assert.deepEqual(trimSliderToMotors(-20), { trimL: 0, trimR: -20 });
    assert.equal(motorsToTrimSlider(-15, 0), 15);
    assert.equal(motorsToTrimSlider(0, -20), -20);
  });

  it('merges and clamps invalid values safely', () => {
    assert.equal(DEFAULT_CONFIG.motorL, 4);
    assert.equal(DEFAULT_CONFIG.motorR, 2);
    assert.equal(DEFAULT_CONFIG.inverted, false);
    const cfg = mergeConfig({ motorL: 99, trimL: -120, trig: 'D4', secPerCell: -2 });
    assert.equal(cfg.motorL, 4);
    assert.equal(cfg.motorR, DEFAULT_CONFIG.motorR);
    assert.equal(cfg.trimL, -50);
    assert.equal(cfg.trig, 'A0');
    assert.equal(cfg.secPerCell, 1.0);
  });
});

describe('smars_simulator_engine', () => {
  function num(v) {
    return { type: 'math_number', fields: { NUM: String(v) }, values: {}, statements: {} };
  }
  function step(id, type, sec, next) {
    return { id, type, fields: {}, values: { SECONDS: num(sec) }, statements: {}, next: next || null };
  }

  it('closes a square using repeat 4x (1s forward + 0.5s right)', () => {
    const ast = {
      id: 'root',
      type: 'base_setup_loop',
      fields: {},
      values: {},
      statements: {
        DO: {
          id: 'rep',
          type: 'controls_repeat_ext',
          fields: {},
          values: { TIMES: num(4) },
          statements: {
            DO: step('f1', 'smars_forward', 1, step('r1', 'smars_right', 0.5))
          }
        }
      }
    };
    const res = simulate([ast]);
    assert.equal(res.steps.length, 8);
    assert.ok(Math.abs(res.finalPose.x) < 1e-6, `Expected x≈0, got ${res.finalPose.x}`);
    assert.ok(Math.abs(res.finalPose.y) < 1e-6, `Expected y≈0, got ${res.finalPose.y}`);
    assert.equal(res.loopTruncated, false);
    assert.deepEqual(res.warnings, []);
  });

  it('inverts forward/backward and turns when smarsInverted is true', () => {
    const ast = step('f1', 'smars_forward', 1, step('l1', 'smars_left', 0.5));
    const res = simulate([ast], { calibration: { inverted: true } });
    // Facing UP (-PI/2), inverted forward moves DOWN (+y)
    assert.ok(res.finalPose.y > 0.99);
    // Inverted left turns right (+PI/2)
    assert.ok(Math.abs(res.finalPose.angle - 0) < 1e-6);
  });

  it('raycasts obstacles accurately and caps at 40 cm', () => {
    const obs = [{ x1: -1, y1: -1.6, x2: 1, y2: -1.6 }];
    const d = measureDistanceCm({ x: 0, y: 0, angle: -Math.PI / 2, inverted: false }, obs);
    assert.ok(Math.abs(d - 32) < 1e-6);
    assert.equal(measureDistanceCm({ x: 0, y: 0, angle: Math.PI / 2, inverted: false }, obs), 40);
  });

  it('stops before wall in if/else loop and caps infinite loop at 3 iterations', () => {
    const obs = [{ x1: -1, y1: -1.4, x2: 1, y2: -1.4 }]; // 28 cm ahead
    const ast = {
      id: 'sl',
      type: 'base_setup_loop',
      fields: {},
      values: {},
      statements: {
        LOOP: {
          id: 'if1',
          type: 'controls_if',
          elseCount: 1,
          fields: {},
          values: {
            IF0: {
              id: 'oc',
              type: 'smars_obstacle_closer',
              fields: {},
              values: { CM: num(20) },
              statements: {}
            }
          },
          statements: {
            DO0: { id: 'st', type: 'smars_stop', fields: {}, values: {}, statements: {} },
            ELSE: step('fw', 'smars_forward', 0.5)
          }
        }
      }
    };
    const res = simulate([ast], { obstacles: obs });
    assert.equal(res.loopTruncated, true);
    assert.equal(res.steps.length, 3);
    // Iter 1: 28cm >= 20 -> forward 0.5 (to y=-0.5, dist=18cm)
    // Iter 2: 18cm < 20 -> stop
    // Iter 3: 18cm < 20 -> stop
    assert.deepEqual(res.steps.map(s => s.type), ['smars_forward', 'smars_stop', 'smars_stop']);
  });

  it('records warning for unsupported blocks without crashing', () => {
    const ast = { id: 'u1', type: 'unknown_magic_block', fields: {}, values: {}, statements: {} };
    const res = simulate([ast]);
    assert.deepEqual(res.warnings, ['unknown_magic_block']);
  });
});
