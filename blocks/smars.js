/**
 * @fileoverview SMARS Robot Custom Blocks for Blockly@rduino (German UI for elementary school students).
 */
'use strict';

goog.provide('Blockly.Blocks.smars');

goog.require('Blockly.Blocks');
goog.require('Blockly.Types');

if (typeof Blockly !== 'undefined' && Blockly.Msg) {
  Blockly.Msg['SMARS Roboter'] = 'SMARS Roboter';
  Blockly.Msg['CAT_SMARS'] = 'SMARS Roboter';
}

var SMARS_MOTOR_OPTIONS = [
  ["1", "1"],
  ["2", "2"],
  ["3", "3"],
  ["4", "4"]
];

var SMARS_ANALOG_PIN_OPTIONS = [
  ["A0", "A0"],
  ["A1", "A1"],
  ["A2", "A2"],
  ["A3", "A3"],
  ["A4", "A4"],
  ["A5", "A5"]
];

// 1. Setup & Configuration: Motors, Trim, and Initial Direction Inversion
Blockly.Blocks['smars_setup_motors'] = {
  init: function() {
    this.appendDummyInput()
        .appendField("Roboter-Motoren: Links")
        .appendField(new Blockly.FieldDropdown(SMARS_MOTOR_OPTIONS), "MOTOR_L")
        .appendField("Rechts")
        .appendField(new Blockly.FieldDropdown(SMARS_MOTOR_OPTIONS), "MOTOR_R");
    this.appendDummyInput()
        .appendField("Geradeaus-Korrektur: Links")
        .appendField(new Blockly.FieldNumber(0, -50, 50, 1), "TRIM_L")
        .appendField("Rechts")
        .appendField(new Blockly.FieldNumber(0, -50, 50, 1), "TRIM_R");
    this.appendDummyInput()
        .appendField("Vertausche Vorwärts und Rückwärts")
        .appendField(new Blockly.FieldCheckbox("FALSE"), "INVERT_DIR");
    this.setFieldValue("2", "MOTOR_R");
    this.setInputsInline(false);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(230);
    this.setTooltip("Stellt die Motoren deines Roboters ein und hilft ihm, schön geradeaus zu fahren.");
    this.setHelpUrl("");
  },
  getBlockType: function() {
    return Blockly.Types.NUMBER;
  }
};

// 2. Runtime Direction Inversion
Blockly.Blocks['smars_invert_direction'] = {
  init: function() {
    this.appendDummyInput()
        .appendField("Vertausche Vorwärts und Rückwärts")
        .appendField(new Blockly.FieldCheckbox("TRUE"), "INVERT_DIR");
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(230);
    this.setTooltip("Tauscht vorne und hinten am Roboter, wenn ein Aufsatz andersherum aufgesteckt ist.");
    this.setHelpUrl("");
  },
  getBlockType: function() {
    return Blockly.Types.BOOLEAN;
  }
};

// 3. Setup Ultrasonic Sensor (HC-SR04 on Analog Pins A0-A5)
Blockly.Blocks['smars_setup_ultrasonic'] = {
  init: function() {
    this.appendDummyInput()
        .appendField("Ultraschall-Sensor: Sender (Trig)")
        .appendField(new Blockly.FieldDropdown(SMARS_ANALOG_PIN_OPTIONS), "TRIG")
        .appendField("Empfänger (Echo)")
        .appendField(new Blockly.FieldDropdown(SMARS_ANALOG_PIN_OPTIONS), "ECHO");
    this.setFieldValue("A1", "ECHO");
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(230);
    this.setTooltip("Stellt ein, an welchen Anschlüssen (A0 bis A5) der Ultraschall-Sensor steckt.");
    this.setHelpUrl("");
  },
  getBlockType: function() {
    return Blockly.Types.NUMBER;
  }
};

// 4. Discrete Movement: Forward
Blockly.Blocks['smars_forward'] = {
  init: function() {
    this.appendValueInput("SECONDS")
        .setCheck("Number")
        .appendField("Fahre vorwärts für");
    this.appendDummyInput()
        .appendField("Sekunden");
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(120);
    this.setTooltip("Lässt den Roboter für die angegebenen Sekunden nach vorne fahren und hält dann an.");
    this.setHelpUrl("");
  },
  getBlockType: function() {
    return Blockly.Types.NUMBER;
  }
};

// 5. Discrete Movement: Backward
Blockly.Blocks['smars_backward'] = {
  init: function() {
    this.appendValueInput("SECONDS")
        .setCheck("Number")
        .appendField("Fahre rückwärts für");
    this.appendDummyInput()
        .appendField("Sekunden");
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(120);
    this.setTooltip("Lässt den Roboter für die angegebenen Sekunden rückwärts fahren und hält dann an.");
    this.setHelpUrl("");
  },
  getBlockType: function() {
    return Blockly.Types.NUMBER;
  }
};

// 6. Discrete Movement: Turn Left
Blockly.Blocks['smars_left'] = {
  init: function() {
    this.appendValueInput("SECONDS")
        .setCheck("Number")
        .appendField("Drehe links für");
    this.appendDummyInput()
        .appendField("Sekunden");
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(120);
    this.setTooltip("Dreht den Roboter für die angegebenen Sekunden nach links und hält dann an.");
    this.setHelpUrl("");
  },
  getBlockType: function() {
    return Blockly.Types.NUMBER;
  }
};

// 7. Discrete Movement: Turn Right
Blockly.Blocks['smars_right'] = {
  init: function() {
    this.appendValueInput("SECONDS")
        .setCheck("Number")
        .appendField("Drehe rechts für");
    this.appendDummyInput()
        .appendField("Sekunden");
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(120);
    this.setTooltip("Dreht den Roboter für die angegebenen Sekunden nach rechts und hält dann an.");
    this.setHelpUrl("");
  },
  getBlockType: function() {
    return Blockly.Types.NUMBER;
  }
};

// 8. Discrete Movement: Stop
Blockly.Blocks['smars_stop'] = {
  init: function() {
    this.appendDummyInput()
        .appendField("Stopp");
    this.setInputsInline(true);
    this.setPreviousStatement(true, null);
    this.setNextStatement(true, null);
    this.setColour(0);
    this.setTooltip("Stoppt sofort beide Motoren des Roboters.");
    this.setHelpUrl("");
  },
  getBlockType: function() {
    return Blockly.Types.NUMBER;
  }
};

// 9. Ultrasonic Distance Sensor Read (capped at 40 cm)
Blockly.Blocks['smars_read_distance'] = {
  init: function() {
    this.appendDummyInput()
        .appendField("Abstand in cm (max 40)");
    this.setOutput(true, "Number");
    this.setColour(180);
    this.setTooltip("Misst den Abstand zu einem Hindernis vor dem Roboter in Zentimetern (höchstens 40 cm).");
    this.setHelpUrl("");
  },
  getBlockType: function() {
    return Blockly.Types.NUMBER;
  }
};

// Ensure Blockly@rduino category translation and toolbox builder support "SMARS Roboter" seamlessly
(function() {
  if (typeof window === 'undefined') {
    return;
  }

  var SMARS_CATEGORY_XML =
    '<category id="CAT_SMARS" name="SMARS Roboter" colour="#2ca02c">' +
      '<block type="smars_setup_motors"></block>' +
      '<block type="smars_setup_ultrasonic"></block>' +
      '<block type="smars_invert_direction"></block>' +
      '<block type="smars_forward">' +
        '<value name="SECONDS">' +
          '<shadow type="math_number">' +
            '<field name="NUM">1</field>' +
          '</shadow>' +
        '</value>' +
      '</block>' +
      '<block type="smars_backward">' +
        '<value name="SECONDS">' +
          '<shadow type="math_number">' +
            '<field name="NUM">1</field>' +
          '</shadow>' +
        '</value>' +
      '</block>' +
      '<block type="smars_left">' +
        '<value name="SECONDS">' +
          '<shadow type="math_number">' +
            '<field name="NUM">0.5</field>' +
          '</shadow>' +
        '</value>' +
      '</block>' +
      '<block type="smars_right">' +
        '<value name="SECONDS">' +
          '<shadow type="math_number">' +
            '<field name="NUM">0.5</field>' +
          '</shadow>' +
        '</value>' +
      '</block>' +
      '<block type="smars_stop"></block>' +
      '<block type="smars_read_distance"></block>' +
    '</category>';

  function ensureSmarsMsg() {
    if (window.Blockly && Blockly.Msg) {
      Blockly.Msg['SMARS Roboter'] = 'SMARS Roboter';
      Blockly.Msg['CAT_SMARS'] = 'SMARS Roboter';
    }
  }

  ensureSmarsMsg();

  if (window.BlocklyDuino && !BlocklyDuino.__smarsToolboxPatched) {
    BlocklyDuino.__smarsToolboxPatched = true;
    var origLoadToolboxDefinition = BlocklyDuino.loadToolboxDefinition;
    if (typeof origLoadToolboxDefinition === 'function') {
      BlocklyDuino.loadToolboxDefinition = function(toolboxFile) {
        ensureSmarsMsg();
        var res = origLoadToolboxDefinition.apply(this, arguments);
        ensureSmarsMsg();
        if (window.jQuery) {
          var $toolbox = window.jQuery('#toolbox');
          if ($toolbox.length) {
            $toolbox.find('category').each(function() {
              var $cat = window.jQuery(this);
              if ($cat.attr('id') === 'SMARS Roboter' || $cat.attr('name') === 'SMARS Roboter' || $cat.attr('id') === 'CAT_SMARS') {
                $cat.attr('id', 'CAT_SMARS');
                $cat.attr('name', 'SMARS Roboter');
              }
            });
            if (!$toolbox.find('#CAT_SMARS').length) {
              $toolbox.append(SMARS_CATEGORY_XML);
            }
            var $defCats = $toolbox.find('#defaultCategories');
            if ($defCats.length) {
              var list = ($defCats.html() || '').trim();
              if (list && list.indexOf('CAT_SMARS') === -1) {
                $defCats.html(list + ',CAT_SMARS');
              }
            }
          }
        }
        return res;
      };
    }

    var origBuildToolbox = BlocklyDuino.buildToolbox;
    if (typeof origBuildToolbox === 'function') {
      BlocklyDuino.buildToolbox = function() {
        ensureSmarsMsg();
        var xmlValue = origBuildToolbox.apply(this, arguments);
        if (typeof xmlValue === 'string' && xmlValue.indexOf('smars_forward') === -1) {
          xmlValue = xmlValue.replace(/<\/xml>\s*$/, SMARS_CATEGORY_XML + '</xml>');
        }
        return xmlValue;
      };
    }
  }
})();
