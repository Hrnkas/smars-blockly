/**
 * Allow German decimal commas (e.g. "0,5" -> "0.5") in Blockly number inputs.
 */
(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    var api = factory();
    root.SmarsCommaHelper = api;
    api.installPatch(root.Blockly);
  }
})(typeof window !== 'undefined' ? window : globalThis, function() {
  'use strict';

  function normalizeDecimalComma(value) {
    if (value === null || value === undefined) return value;
    var s = String(value).replace(/O/ig, '0').trim();
    // Convert German decimal comma to dot.
    // If both '.' and ',' exist, assume '.' is thousands separator only when ',' comes last.
    if (s.indexOf(',') !== -1) {
      if (s.indexOf('.') !== -1) {
        if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
          s = s.replace(/\./g, '').replace(/,/g, '.');
        } else {
          s = s.replace(/,/g, '');
        }
      } else {
        s = s.replace(/,/g, '.');
      }
    }
    return s;
  }

  function installPatch(BlocklyRef) {
    if (!BlocklyRef) return false;

    if (BlocklyRef.FieldNumber && BlocklyRef.FieldNumber.prototype && !BlocklyRef.FieldNumber.prototype.__smarsCommaPatched) {
      BlocklyRef.FieldNumber.prototype.__smarsCommaPatched = true;
      var origClassValidator = BlocklyRef.FieldNumber.prototype.classValidator;
      BlocklyRef.FieldNumber.prototype.classValidator = function(text) {
        if (text === null || text === undefined) return null;
        var normalized = normalizeDecimalComma(text);
        if (origClassValidator) {
          return origClassValidator.call(this, normalized);
        }
        var num = parseFloat(normalized || 0);
        if (isNaN(num)) return null;
        if (this.precision_ && isFinite(num)) {
          num = Math.round(num / this.precision_) * this.precision_;
        }
        if (typeof this.min_ === 'number' && num < this.min_) num = this.min_;
        if (typeof this.max_ === 'number' && num > this.max_) num = this.max_;
        return String(num);
      };
    }

    if (BlocklyRef.FieldTextInput && typeof BlocklyRef.FieldTextInput.numberValidator === 'function' && !BlocklyRef.FieldTextInput.__smarsCommaPatched) {
      BlocklyRef.FieldTextInput.__smarsCommaPatched = true;
      var origNumValidator = BlocklyRef.FieldTextInput.numberValidator;
      BlocklyRef.FieldTextInput.numberValidator = function(text) {
        if (text === null || text === undefined) return null;
        return origNumValidator.call(this, normalizeDecimalComma(text));
      };
    }

    return true;
  }

  return {
    normalizeDecimalComma: normalizeDecimalComma,
    installPatch: installPatch
  };
});
