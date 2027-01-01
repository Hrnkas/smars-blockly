# SMARS Robot – Blockly@rduino Custom Blocks (German / Elementary School Edition)

## 1. Project Overview
This project extends **Blockly@rduino** with a set of child-friendly, German-language visual programming blocks designed for first-grade students (~6–7 years old) to program a **SMARS robot**.

To keep the interface intuitive for young learners:
- **Discrete Action Blocks:** Every movement command (`Vorwärts`, `Rückwärts`, `Links drehen`, `Rechts drehen`, `Stopp`) is a separate block rather than hidden inside dropdown menus.
- **Seconds Instead of Milliseconds:** Movement durations are entered in seconds (decimals like `0.5` are supported) instead of thousands of milliseconds.
- **Hidden PWM Complexity:** Base motor speed is fixed at `200` in the background, with a simple straight-line trim (`Geradeaus-Korrektur`) in the setup block to compensate for motor RPM tolerances.
- **Modular Front/Back Inversion:** Because the SMARS robot uses attachments that redefine which side is "front", a single checkbox swaps forward/backward AND flips left/right steering automatically.
- **Hardware Troubleshooting by Design:** Individual motor wiring inversion is intentionally omitted from software so children learn physical debugging by swapping motor terminal wires when a wheel spins the wrong way.

---

## 2. Hardware Architecture & Constraints
- **Microcontroller:** Arduino Uno
- **Motor Driver:** Adafruit Motor Shield V1 (74HC595 shift register + 2x L293D)
- **Motor Library:** `#include "AFMotor_R4.h"` (compatible API with classic `AFMotor.h`: `AF_DCMotor`, `setSpeed()`, `run()`)
- **Drive Motors:** 2x DC motors connected to selectable shield channels `M1`–`M4` (Default: Left = `M1`, Right = `M2`)
- **Ultrasonic Sensor (HC-SR04):**
  - Because the Motor Shield V1 occupies almost all digital pins, the ultrasonic sensor (`Trig` and `Echo`) **must be wired to Analog Pins (`A0`–`A5`)**, which are operated as digital `INPUT`/`OUTPUT`.
  - **Field-of-View & Range Limit:** The HC-SR04 has a ~20°–30° detection cone. Since the SMARS chassis is only 10–12 cm wide, detection is strictly capped at **40 cm** (`pulseIn` timeout of `2400 µs`, max ~8–10 cm lateral cone spread) so the robot does not trigger false positives on walls or chair legs it can easily drive past.

---

## 3. Pre-Coding Preparation Checklist (Human TODO)

### A. Arduino IDE & Library Setup
- [ ] **Install `AFMotor_R4.h`:**
  - Download the `AFMotor_R4` repository as a `.ZIP` (or gather `AFMotor_R4.h` and `AFMotor_R4.cpp`).
  - In Arduino IDE, go to **Sketch -> Include Library -> Add .ZIP Library...** (or place the files inside `Documents/Arduino/libraries/AFMotor_R4/`).
- [ ] **Compile Check:**
  - Open a blank sketch in Arduino IDE, add `#include "AFMotor_R4.h"`, and click **Verify** to ensure the compiler locates the header without errors.

### B. Blockly@rduino Environment Setup
- [ ] **Download Blockly@rduino:**
  - Clone or download the repository from: `https://github.com/technologiescollege/Blockly-at-rduino`
- [ ] **Run Local Server for Testing:**
  - Modern browsers block local XML file loading (`toolbox.xml`) via `file://` due to CORS policies.
  - Open a terminal in the Blockly@rduino root directory and run a local web server:
    ```bash
    python -m http.server 8000
    ```
  - Open `http://localhost:8000/index.html` in your browser and verify the workspace loads.
- [ ] **Locate Integration Files:**
  - `blocks/` (where block UI definitions live)
  - `generators/arduino/` (where C++ code emission functions live)
  - `toolbox/` (e.g., `toolbox_arduino_all.xml` where categories and shadow blocks are registered)
  - `index.html` (where `<script>` tags include custom block and generator JS files)

---

## 4. Windows Desktop-App (Electron)
SMARS Blockly kann als eigenständige Windows-Anwendung ohne vorinstalliertes Node.js, Arduino IDE oder zusätzliche Bibliotheken verpackt werden.

- **Entwicklungsmodus starten:**
  ```bash
  npm run start:electron
  ```
- **Portable (entpackte) Windows-App bauen:**
  ```bash
  npm run dist:dir
  ```
  Ausgabe: `dist/win-unpacked/SMARS Blockly.exe`
- **Windows-Installer (One-Click-Setup) bauen:**
  ```bash
  npm run dist:win
  ```
  Ausgabe: `dist/SMARS-Blockly-Setup-<version>.exe`

Die gebaute App enthält bereits `arduino-cli`, den Arduino-Uno-Core (`arduino:avr`), die integrierten Arduino-Bibliotheken (u. a. `Servo`) sowie `AFMotor_R4` (`Adafruit_Motor_Shield_R4_Compatible`). Auf den Ziel-PCs wird lediglich der CH340-USB-Treiber benötigt, falls günstige Uno-Klone mit CH340-Chip verwendet werden.

---

## 5. Future Roadmap (TODO Later)
- **Active Attachment Servo Blocks (`SERVO_1` & `SERVO_2`):**
  - The Adafruit Motor Shield V1 routes Arduino pins **D9** and **D10** directly to two 3-pin servo headers at the top corner of the board.
  - Add German-language blocks (`Hebearm / Greiferwinkel setzen`) using `<Servo.h>` on pins `9` and `10` to control motorized SMARS attachments.