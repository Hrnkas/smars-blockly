
# Task Specification: SMARS Robot Custom Blocks for Blockly@rduino

## Objective
Create a complete custom Blockly@rduino block library (block definitions, Arduino C++ code generators, and toolbox XML configuration) for a modular **SMARS robot** controlled by an Arduino Uno and an **Adafruit Motor Shield V1** using the `AFMotor_R4.h` library. All user-facing block labels and tooltips must be in **child-friendly German** tailored for first-grade elementary school students.

---

## 1. Hardware & C++ Code Generation Rules

### 1.1 Motor Shield & Preamble (`AFMotor_R4.h`)
- Inject `#include "AFMotor_R4.h"` into `Blockly.Arduino.includes_['include_afmotor']`.
- Base PWM speed is fixed at `200`.
- Define global configuration variables in `Blockly.Arduino.definitions_`:
  ```cpp
  AF_DCMotor motorLeft(1);
  AF_DCMotor motorRight(2);
  int smarsTrimLeft = 0;
  int smarsTrimRight = 0;
  bool smarsInverted = false;

  ```

* Provide a shared JavaScript helper function `ensureSmarsCore()` called by **all** SMARS blocks so that valid default definitions and helper functions are always emitted even if a student forgets to place the setup blocks in the workspace.

### 1.2 Movement Helper Functions & Chassis Inversion

* Inject the following C++ functions into `Blockly.Arduino.definitions_`:
* `void stopMotors()`
* `void forward(int durationMs)`
* `void backward(int durationMs)`
* `void left(int durationMs)`
* `void right(int durationMs)`


* **Speed & Trim Calculation:**
* Left motor speed: `constrain(200 + smarsTrimLeft, 0, 255)`
* Right motor speed: `constrain(200 + smarsTrimRight, 0, 255)`


* **Chassis Inversion Logic (`smarsInverted`):**
* When `smarsInverted == false`:
* `forward`: Left `FORWARD`, Right `FORWARD`
* `backward`: Left `BACKWARD`, Right `BACKWARD`
* `left`: Left `BACKWARD`, Right `FORWARD`
* `right`: Left `FORWARD`, Right `BACKWARD`


* When `smarsInverted == true` (attachment reverses the front of the robot):
* `forward` and `backward` swap directions (`BACKWARD` and `FORWARD`).
* `left` and `right` also swap directions so left/right turns match the reversed front orientation.




* **Step Execution Behavior:**
* Every timed movement function (`forward`, `backward`, `left`, `right`) must apply speed, call `.run(...)`, wait `delay(durationMs);`, and then call `stopMotors();` (`RELEASE` on both motors) so sequential blocks execute as predictable discrete steps for young children.



### 1.3 Ultrasonic Sensor (`HC-SR04` on Analog Pins `A0`–`A5`)

* The Motor Shield V1 uses all digital pins; therefore, `Trig` and `Echo` dropdowns must **only allow Analog Pins `A0` through `A5**` operated via `pinMode(..., OUTPUT/INPUT)`, `digitalWrite()`, and `pulseIn()`.
* Default pins if setup block is omitted: `SMARS_TRIG = A0`, `SMARS_ECHO = A1`.
* **40 cm Hardware Cap:**
* Because the robot is 10–12 cm wide and must ignore side obstacles outside its path, cap detection strictly at **40 cm** using a `2400` microsecond timeout:
```cpp
int smarsGetDistance() {
  digitalWrite(SMARS_TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(SMARS_TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(SMARS_TRIG, LOW);
  long duration = pulseIn(SMARS_ECHO, HIGH, 2400);
  if (duration == 0) return 40;
  int cm = (int)(duration * 0.0343 / 2.0);
  return (cm > 40) ? 40 : cm;
}

```





---

## 2. Required Block Specifications (German UI)

### 2.1 Setup & Configuration Blocks (Colour: `230`)

1. **`smars_setup_motors`**
* **Connections:** `previousStatement(true)`, `nextStatement(true)`
* **Inputs & Fields:**
* Row 1: `"Roboter-Motoren: Links"` -> `FieldDropdown` (`[["1","1"], ["2","2"], ["3","3"], ["4","4"]]`, default `"1"`), `"Rechts"` -> `FieldDropdown` (default `"2"`)
* Row 2: `"Geradeaus-Korrektur: Links"` -> `FieldNumber(0, -50, 50, 1)` (`TRIM_L`), `"Rechts"` -> `FieldNumber(0, -50, 50, 1)` (`TRIM_R`)
* Row 3: `"Vertausche Vorwärts und Rückwärts"` -> `FieldCheckbox("FALSE")` (`INVERT_DIR`)


* **Generator Behavior:** Overrides the motor channel definitions, trim values, and initial `smarsInverted` boolean in `Blockly.Arduino.definitions_`. Emits no loop code (`return '';`).


2. **`smars_invert_direction`**
* **Connections:** `previousStatement(true)`, `nextStatement(true)`
* **Inputs & Fields:** `"Vertausche Vorwärts und Rückwärts"` -> `FieldCheckbox("TRUE")` (`INVERT_DIR`)
* **Generator Behavior:** Emits runtime statement `smarsInverted = true;\n` (or `false;\n`) so direction can also be changed dynamically inside the program.


3. **`smars_setup_ultrasonic`**
* **Connections:** `previousStatement(true)`, `nextStatement(true)`
* **Inputs & Fields:**
* `"Ultraschall-Sensor: Sender (Trig)"` -> `FieldDropdown` (`A0`–`A5`, default `A0`)
* `"Empfänger (Echo)"` -> `FieldDropdown` (`A0`–`A5`, default `A1`)


* **Generator Behavior:** Overrides `SMARS_TRIG` and `SMARS_ECHO` pin constants in `Blockly.Arduino.definitions_` and registers `pinMode` calls in `Blockly.Arduino.setups_`.



### 2.2 Discrete Movement Statement Blocks (Colour: `120`, Stop Colour: `0`)

*Note: Do NOT use dropdowns for movement directions. Create 5 distinct blocks with `setInputsInline(true)`.*

4. **`smars_forward`**
* **UI:** `"Fahre vorwärts für"` [ValueInput `SECONDS`, Check `"Number"`] `"Sekunden"`
* **Toolbox Shadow Default:** `1`
* **Generator Output:** `forward((int)(<SECONDS> * 1000));\n`


5. **`smars_backward`**
* **UI:** `"Fahre rückwärts für"` [ValueInput `SECONDS`, Check `"Number"`] `"Sekunden"`
* **Toolbox Shadow Default:** `1`
* **Generator Output:** `backward((int)(<SECONDS> * 1000));\n`


6. **`smars_left`**
* **UI:** `"Drehe links für"` [ValueInput `SECONDS`, Check `"Number"`] `"Sekunden"`
* **Toolbox Shadow Default:** `0.5`
* **Generator Output:** `left((int)(<SECONDS> * 1000));\n`


7. **`smars_right`**
* **UI:** `"Drehe rechts für"` [ValueInput `SECONDS`, Check `"Number"`] `"Sekunden"`
* **Toolbox Shadow Default:** `0.5`
* **Generator Output:** `right((int)(<SECONDS> * 1000));\n`


8. **`smars_stop`** (Colour: `0`)
* **UI:** `"Stopp"` (DummyInput only, no parameters)
* **Generator Output:** `stopMotors();\n`



### 2.3 Sensor Block (Colour: `180`)

9. **`smars_read_distance`**
* **Connections:** `setOutput(true, "Number")`
* **UI:** `"Abstand in cm (max 40)"`
* **Generator Output:** `['smarsGetDistance()', Blockly.Arduino.ORDER_ATOMIC]`



---

## 3. Deliverables Required from Coding Agent

1. **`blocks/smars.js`:** Complete Blockly block definitions with German labels and tooltips.
2. **`generators/arduino/smars.js`:** Complete Arduino C++ code generators including `ensureSmarsCore()` fallback logic.
3. **Toolbox XML Snippet:** The `<category name="SMARS Roboter" colour="#2ca02c">` block configuration with pre-attached `<shadow type="math_number">` defaults (`1` for driving, `0.5` for turning).
4. **Integration Instructions:** Exact `<script>` tags to add to `index.html` and where to paste the toolbox XML category.

