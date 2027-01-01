/**
 * @fileoverview Arduino C++ code generators for SMARS Robot custom blocks.
 */
'use strict';

goog.provide('Blockly.Arduino.smars');

goog.require('Blockly.Arduino');

/**
 * Ensures all required SMARS includes, default global configuration variables,
 * ultrasonic pin setups, and movement/sensor helper functions are emitted
 * even if setup blocks are omitted from the workspace.
 */
function getSmarsConfigDefaults() {
  var defaults = {
    motorL: 4,
    motorR: 2,
    trimL: 0,
    trimR: 0,
    inverted: false,
    trig: 'A0',
    echo: 'A1'
  };
  try {
    if (typeof window !== 'undefined' && window.SmarsRobotConfig && typeof window.SmarsRobotConfig.load === 'function') {
      var cfg = window.SmarsRobotConfig.load();
      if (cfg) {
        defaults.motorL = parseInt(cfg.motorL, 10) || 4;
        defaults.motorR = parseInt(cfg.motorR, 10) || 2;
        defaults.trimL = parseInt(cfg.trimL, 10) || 0;
        defaults.trimR = parseInt(cfg.trimR, 10) || 0;
        defaults.inverted = Boolean(cfg.inverted);
        defaults.trig = cfg.trig || 'A0';
        defaults.echo = cfg.echo || 'A1';
      }
    }
  } catch (e) {
    // Use hardcoded defaults
  }
  return defaults;
}

function ensureSmarsCore() {
  var cfg = getSmarsConfigDefaults();
  Blockly.Arduino.includes_['include_afmotor'] = '#include "AFMotor_R4.h"';

  if (Blockly.Arduino.definitions_['smars_motors'] === undefined) {
    Blockly.Arduino.definitions_['smars_motors'] =
      'AF_DCMotor motorLeft(' + cfg.motorL + ');\n' +
      'AF_DCMotor motorRight(' + cfg.motorR + ');\n' +
      'int smarsTrimLeft = ' + cfg.trimL + ';\n' +
      'int smarsTrimRight = ' + cfg.trimR + ';\n' +
      'bool smarsInverted = ' + (cfg.inverted ? 'true' : 'false') + ';\n';
  }

  if (Blockly.Arduino.definitions_['smars_ultrasonic_pins'] === undefined) {
    Blockly.Arduino.definitions_['smars_ultrasonic_pins'] =
      'const int SMARS_TRIG = ' + cfg.trig + ';\n' +
      'const int SMARS_ECHO = ' + cfg.echo + ';\n';
  }

  if (Blockly.Arduino.setups_['setup_smars_ultrasonic'] === undefined) {
    Blockly.Arduino.setups_['setup_smars_ultrasonic'] =
      'pinMode(SMARS_TRIG, OUTPUT);\n' +
      '  pinMode(SMARS_ECHO, INPUT);';
  }

  if (Blockly.Arduino.definitions_['smars_helpers'] === undefined) {
    Blockly.Arduino.definitions_['smars_helpers'] =
      'void stopMotors() {\n' +
      '  motorLeft.run(RELEASE);\n' +
      '  motorRight.run(RELEASE);\n' +
      '}\n\n' +
      'void forward(int durationMs) {\n' +
      '  motorLeft.setSpeed(constrain(200 + smarsTrimLeft, 0, 255));\n' +
      '  motorRight.setSpeed(constrain(200 + smarsTrimRight, 0, 255));\n' +
      '  motorLeft.run(smarsInverted ? FORWARD : BACKWARD);\n' +
      '  motorRight.run(smarsInverted ? FORWARD : BACKWARD);\n' +
      '  delay(durationMs);\n' +
      '  stopMotors();\n' +
      '}\n\n' +
      'void backward(int durationMs) {\n' +
      '  motorLeft.setSpeed(constrain(200 + smarsTrimLeft, 0, 255));\n' +
      '  motorRight.setSpeed(constrain(200 + smarsTrimRight, 0, 255));\n' +
      '  motorLeft.run(smarsInverted ? BACKWARD : FORWARD);\n' +
      '  motorRight.run(smarsInverted ? BACKWARD : FORWARD);\n' +
      '  delay(durationMs);\n' +
      '  stopMotors();\n' +
      '}\n\n' +
      'void left(int durationMs) {\n' +
      '  motorLeft.setSpeed(constrain(200 + smarsTrimLeft, 0, 255));\n' +
      '  motorRight.setSpeed(constrain(200 + smarsTrimRight, 0, 255));\n' +
      '  motorLeft.run(smarsInverted ? BACKWARD : FORWARD);\n' +
      '  motorRight.run(smarsInverted ? FORWARD : BACKWARD);\n' +
      '  delay(durationMs);\n' +
      '  stopMotors();\n' +
      '}\n\n' +
      'void right(int durationMs) {\n' +
      '  motorLeft.setSpeed(constrain(200 + smarsTrimLeft, 0, 255));\n' +
      '  motorRight.setSpeed(constrain(200 + smarsTrimRight, 0, 255));\n' +
      '  motorLeft.run(smarsInverted ? FORWARD : BACKWARD);\n' +
      '  motorRight.run(smarsInverted ? BACKWARD : FORWARD);\n' +
      '  delay(durationMs);\n' +
      '  stopMotors();\n' +
      '}\n\n' +
      'int smarsGetDistance() {\n' +
      '  delay(50);\n' +
      '  digitalWrite(SMARS_TRIG, LOW);\n' +
      '  delayMicroseconds(2);\n' +
      '  digitalWrite(SMARS_TRIG, HIGH);\n' +
      '  delayMicroseconds(10);\n' +
      '  digitalWrite(SMARS_TRIG, LOW);\n' +
      '  long duration = pulseIn(SMARS_ECHO, HIGH, 30000);\n' +
      '  if (duration == 0) return 40;\n' +
      '  int cm = (int)(duration * 0.0343 / 2.0);\n' +
      '  return (cm > 40) ? 40 : cm;\n' +
      '}\n';
  }
}

Blockly.Arduino.ensureSmarsCore = ensureSmarsCore;

// 1. Setup Motors, Trim, and Initial Direction Inversion
Blockly.Arduino['smars_setup_motors'] = function(block) {
  var b = block || this;
  ensureSmarsCore();

  var motorLeft = b.getFieldValue('MOTOR_L') || '4';
  var motorRight = b.getFieldValue('MOTOR_R') || '2';
  var trimLeft = parseInt(b.getFieldValue('TRIM_L'), 10);
  if (isNaN(trimLeft)) {
    trimLeft = 0;
  }
  var trimRight = parseInt(b.getFieldValue('TRIM_R'), 10);
  if (isNaN(trimRight)) {
    trimRight = 0;
  }
  var invertDir = (b.getFieldValue('INVERT_DIR') === 'TRUE') ? 'true' : 'false';

  Blockly.Arduino.definitions_['smars_motors'] =
    'AF_DCMotor motorLeft(' + motorLeft + ');\n' +
    'AF_DCMotor motorRight(' + motorRight + ');\n' +
    'int smarsTrimLeft = ' + trimLeft + ';\n' +
    'int smarsTrimRight = ' + trimRight + ';\n' +
    'bool smarsInverted = ' + invertDir + ';\n';

  return '';
};

// 2. Runtime Direction Inversion
Blockly.Arduino['smars_invert_direction'] = function(block) {
  var b = block || this;
  ensureSmarsCore();

  var invertDir = (b.getFieldValue('INVERT_DIR') === 'TRUE') ? 'true' : 'false';
  return 'smarsInverted = ' + invertDir + ';\n';
};

// 3. Setup Ultrasonic Sensor Pins (A0-A5)
Blockly.Arduino['smars_setup_ultrasonic'] = function(block) {
  var b = block || this;
  ensureSmarsCore();

  var trigPin = b.getFieldValue('TRIG') || 'A0';
  var echoPin = b.getFieldValue('ECHO') || 'A1';

  Blockly.Arduino.definitions_['smars_ultrasonic_pins'] =
    'const int SMARS_TRIG = ' + trigPin + ';\n' +
    'const int SMARS_ECHO = ' + echoPin + ';\n';

  Blockly.Arduino.setups_['setup_smars_ultrasonic'] =
    'pinMode(SMARS_TRIG, OUTPUT);\n' +
    '  pinMode(SMARS_ECHO, INPUT);';

  return '';
};

// 4. Forward
Blockly.Arduino['smars_forward'] = function(block) {
  var b = block || this;
  ensureSmarsCore();

  var seconds = Blockly.Arduino.valueToCode(b, 'SECONDS', Blockly.Arduino.ORDER_MULTIPLICATIVE) || '1';
  return 'forward((int)(' + seconds + ' * 1000));\n';
};

// 5. Backward
Blockly.Arduino['smars_backward'] = function(block) {
  var b = block || this;
  ensureSmarsCore();

  var seconds = Blockly.Arduino.valueToCode(b, 'SECONDS', Blockly.Arduino.ORDER_MULTIPLICATIVE) || '1';
  return 'backward((int)(' + seconds + ' * 1000));\n';
};

// 6. Left
Blockly.Arduino['smars_left'] = function(block) {
  var b = block || this;
  ensureSmarsCore();

  var seconds = Blockly.Arduino.valueToCode(b, 'SECONDS', Blockly.Arduino.ORDER_MULTIPLICATIVE) || '0.5';
  return 'left((int)(' + seconds + ' * 1000));\n';
};

// 7. Right
Blockly.Arduino['smars_right'] = function(block) {
  var b = block || this;
  ensureSmarsCore();

  var seconds = Blockly.Arduino.valueToCode(b, 'SECONDS', Blockly.Arduino.ORDER_MULTIPLICATIVE) || '0.5';
  return 'right((int)(' + seconds + ' * 1000));\n';
};

// 8. Stop
Blockly.Arduino['smars_stop'] = function(block) {
  ensureSmarsCore();
  return 'stopMotors();\n';
};

// 9. Read Distance (cm, max 40)
Blockly.Arduino['smars_read_distance'] = function(block) {
  ensureSmarsCore();
  return ['smarsGetDistance()', Blockly.Arduino.ORDER_ATOMIC];
};

// 10. Wait (seconds)
Blockly.Arduino['smars_wait'] = function(block) {
  var b = block || this;
  ensureSmarsCore();

  var seconds = Blockly.Arduino.valueToCode(b, 'SECONDS', Blockly.Arduino.ORDER_MULTIPLICATIVE) || '1';
  return 'delay((int)(' + seconds + ' * 1000));\n';
};

// 11. Obstacle closer than X cm (boolean)
Blockly.Arduino['smars_obstacle_closer'] = function(block) {
  var b = block || this;
  ensureSmarsCore();

  var cm = Blockly.Arduino.valueToCode(b, 'CM', Blockly.Arduino.ORDER_RELATIONAL) || '15';
  return ['(smarsGetDistance() < ' + cm + ')', Blockly.Arduino.ORDER_RELATIONAL];
};
