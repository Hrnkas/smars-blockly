/**
 * Translates technical arduino-cli errors into kid-friendly German messages.
 */
(function(root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SmarsErrorMessages = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function() {
  'use strict';

  function smarsFriendlyError(output, errorCode) {
    var raw = String(output || '').trim();

    if (errorCode === 'SERVER_OFFLINE' || /Failed to fetch|NetworkError|ECONNREFUSED|nicht erreichbar/i.test(raw)) {
      return {
        kidTitle: 'Helfer-Programm schläft noch',
        kidText: 'Bitte bitte eine Erwachsene oder einen Erwachsenen, „start.bat“ zu starten.',
        adultHint: 'Lokaler Node.js-Server (node server.js) auf http://127.0.0.1:3000 ist nicht erreichbar.',
        raw: raw
      };
    }

    if (errorCode === 'NO_PORT' || /Kein Port|COM-Port auswählen|port .* not found|no such file or directory.*COM/i.test(raw)) {
      return {
        kidTitle: 'Ich finde deinen SMARS nicht',
        kidText: 'Stecke das USB-Kabel fest in deinen Roboter und in den Computer.',
        adultHint: 'Kein Arduino-COM-Port ausgewählt oder gefunden. Prüfe USB-Datenkabel und Gerätemanager.',
        raw: raw
      };
    }

    if (errorCode === 'MISSING_LIB' || /AFMotor_R4\.h:\s*No such file|No such file or directory/i.test(raw)) {
      return {
        kidTitle: 'Hier fehlt noch ein Puzzleteil',
        kidText: 'Auf diesem Computer fehlt noch die Roboter-Bibliothek. Frag kurz deine Lehrkraft!',
        adultHint: 'Die Bibliothek AFMotor_R4.h ist nicht im Arduino-Libraries-Ordner installiert.',
        raw: raw
      };
    }

    if (errorCode === 'PORT_BUSY' || /Access is denied|Permission denied|busy|can't open device|Zugriff verweigert/i.test(raw)) {
      return {
        kidTitle: 'SMARS ist gerade beschäftigt',
        kidText: 'Ist vielleicht noch ein anderes Programm (wie die Arduino-App) offen? Schließe es und probiere es nochmal.',
        adultHint: 'Der serielle Port ist blockiert (z. B. durch Arduino IDE Serial Monitor).',
        raw: raw
      };
    }

    if (errorCode === 'SYNC_TIMEOUT' || /not in sync|not responding|timeout|stk500|programmer is not responding/i.test(raw)) {
      return {
        kidTitle: 'SMARS antwortet nicht',
        kidText: 'Steckt das USB-Kabel fest drin? Ziehe es kurz ab, stecke es wieder ein und versuche es nochmal.',
        adultHint: 'Upload-Synchronisation fehlgeschlagen. Kabel, Board-Auswahl (Uno) oder Bootloader prüfen.',
        raw: raw
      };
    }

    if (errorCode === 'COMPILE_ERROR' || /was not declared|expected|error:|invalid conversion|redefinition/i.test(raw)) {
      return {
        kidTitle: 'Ein Block passt nicht richtig',
        kidText: 'Schau mal nach, ob alle Blöcke fest eingerastet sind und keine Lücke frei ist.',
        adultHint: 'Kompilierfehler im generierten Arduino-Code. Siehe Details unten.',
        raw: raw
      };
    }

    return {
      kidTitle: 'Huch, das hat nicht geklappt',
      kidText: 'Probiere es gleich nochmal oder zeige diesen Hinweis einer erwachsenen Person.',
      adultHint: 'Unbekannter Fehler beim Kompilieren/Hochladen.',
      raw: raw || 'Keine weiteren Details verfügbar.'
    };
  }

  return {
    smarsFriendlyError: smarsFriendlyError
  };
});
