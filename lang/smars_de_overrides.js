/**
 * SMARS Kid-Friendly German Overrides
 * Loaded after lang/(folder)/de.js so upstream language files stay untouched.
 */
'use strict';

(function() {
  var isGerman = (typeof Code === 'undefined') || !Code.LANG || Code.LANG === 'de';

  if (typeof Blockly !== 'undefined' && Blockly.Msg) {
    // Always register SMARS toolbox category labels
    Blockly.Msg['SMARS Roboter'] = 'SMARS Roboter';
    Blockly.Msg['CAT_SMARS'] = 'SMARS Roboter';
    Blockly.Msg['CAT_SMARS_DRIVE'] = 'Fahren';
    Blockly.Msg['CAT_SMARS_SENSOR'] = 'Sensor';
    Blockly.Msg['CAT_SMARS_FLOW'] = 'Wiederholen & Wenn';
    Blockly.Msg['CAT_SMARS_NUMBERS'] = 'Zahlen';
    Blockly.Msg['CAT_SMARS_SETUP'] = 'Roboter-Setup';

    if (isGerman) {
      // Replace programming jargon on base Arduino blocks
      Blockly.Msg.ARDUINO_BASE_SETUP = 'Beim Start';
      Blockly.Msg.ARDUINO_BASE_LOOP = 'Immer wiederholen';
      Blockly.Msg.ARDUINO_BASE_DELAY_DELAY_TIME_SEC = 'Warte (Sek.)';
      Blockly.Msg.ARDUINO_BASE_DELAY_TOOLTIP = 'Wartet die angegebene Zeit in Millisekunden.';

      // Kid-friendly category names for Level 2/3
      Blockly.Msg.CAT_VARIABLES = 'Speicher';
      Blockly.Msg.CAT_FUNCTIONS = 'Eigene Blöcke';
      Blockly.Msg.CAT_LOGIC = 'Wenn / Dann';
      Blockly.Msg.CAT_LOOPS = 'Wiederholen';
      Blockly.Msg.CAT_MATH = 'Zahlen';

      // Clearer German tooltips/labels for repeat & if
      Blockly.Msg.CONTROLS_REPEAT_TITLE = 'wiederhole %1 mal';
      Blockly.Msg.CONTROLS_REPEAT_INPUT_DO = 'mache';
      Blockly.Msg.CONTROLS_IF_MSG_IF = 'wenn';
      Blockly.Msg.CONTROLS_IF_MSG_THEN = 'dann';
      Blockly.Msg.CONTROLS_IF_MSG_ELSE = 'sonst';
      Blockly.Msg.CONTROLS_IF_MSG_ELSEIF = 'sonst wenn';
      Blockly.Msg.CONTROLS_WHILEUNTIL_INPUT_DO = 'mache';
      Blockly.Msg.CONTROLS_WHILEUNTIL_OPERATOR_WHILE = 'wiederhole solange';
      Blockly.Msg.CONTROLS_WHILEUNTIL_OPERATOR_UNTIL = 'wiederhole bis';
      Blockly.Msg.LOGIC_NEGATE_TITLE = 'nicht %1';
      Blockly.Msg.LOGIC_OPERATION_AND = 'und';
      Blockly.Msg.LOGIC_OPERATION_OR = 'oder';
      Blockly.Msg.VARIABLES_DEFAULT_NAME = 'Zahl';
    }
  }

  if (typeof MSG !== 'undefined' && isGerman) {
    MSG['span_saveXML'] = 'Speichern';
    MSG['span_fakeload'] = 'Öffnen';
    MSG['span_example'] = 'Aufgaben';
    MSG['span_delete'] = 'Alles löschen';
    MSG['span_undo'] = 'Rückgängig (Strg+Z)';
    MSG['span_redo'] = 'Wiederholen (Strg+Y)';
    MSG['a_blocks'] = 'Blöcke';
    MSG['a_arduino'] = 'Code';
    MSG['xmlLoad'] = 'Möchtest du die aktuellen Blöcke durch das geladene Programm ersetzen?';
    MSG['discard'] = 'Möchtest du wirklich alle Blöcke löschen?';
    MSG['disboard'] = 'Möchtest du wirklich alle %1 Blöcke löschen?';
    MSG['toolbox_smars_1'] = 'SMARS Starter';
    MSG['toolbox_smars_2'] = 'SMARS Entdecker';
    MSG['toolbox_smars_3'] = 'SMARS Profi';
  }
})();
