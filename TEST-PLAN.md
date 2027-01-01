# SMARS Blockly – Test Plan (Kid-Friendly UX/UI Redesign)

Comprehensive 4-layer test plan for branch `feat/kids-ux`. Layers 1–3 are **100% automated** with zero external npm dependencies (using Node 24's built-in `node:test`, `fetch`, `WebSocket`, and headless Chrome/Edge via CDP). Layer 4 covers physical Arduino Uno + SMARS hardware checks.

---

## How to Run Automated Tests

```powershell
# Run everything (unit + assets/API + headless Chrome E2E)
npm test

# Run individual layers
npm run test:unit     # Layer 1: Pure logic unit tests (< 1s)
npm run test:assets   # Layer 2: Syntax, SVG, bundles, HTTP & server API tests
npm run test:e2e      # Layer 3: Headless Chrome/Edge E2E UI + real arduino-cli compiles
```

> **Note:** Layer 2 and Layer 3 spawn an isolated `node server.js` instance on an ephemeral local port, so they do **not** interfere with any manually running server on port `3000`.

---

## Layer 1 — Unit Tests (`scripts/tests/smars_kids.test.js`)

| ID | Title | Preconditions | Steps | Expected Result | Automation |
|---|---|---|---|---|---|
| `TC-U-01` | Missing `AFMotor_R4.h` error mapping | None | Call `smarsFriendlyError('fatal error: AFMotor_R4.h: No such file or directory')` | `kidTitle` mentions missing puzzle piece; `adultHint` mentions `AFMotor_R4.h` | Automated (`smars_kids.test.js`) |
| `TC-U-02` | Busy serial port error mapping | None | Call `smarsFriendlyError("avrdude: ser_open(): can't open device ... Access is denied.")` | `kidTitle` matches `/beschäftigt/` | Automated (`smars_kids.test.js`) |
| `TC-U-03` | Sync timeout error mapping | None | Call `smarsFriendlyError('avrdude: stk500_getsync(): not in sync: resp=0x00')` | `kidTitle` matches `/antwortet nicht/` | Automated (`smars_kids.test.js`) |
| `TC-U-04` | `NO_PORT` & `SERVER_OFFLINE` error codes | None | Call `smarsFriendlyError('', 'NO_PORT')` and `('','SERVER_OFFLINE')` | Friendly German kid titles returned for both | Automated (`smars_kids.test.js`) |
| `TC-U-05` | Compile error mapping | None | Call `smarsFriendlyError("error: expected ';' before '}' token")` | `kidTitle` matches `/Block passt nicht/` | Automated (`smars_kids.test.js`) |
| `TC-U-06` | German decimal comma normalization | None | Normalize `'0,5'`, `'1,25'`, `'2.5'`, `'1.000,5'`, `'1,000.5'`, `'O,5'` | Outputs `'0.5'`, `'1.25'`, `'2.5'`, `'1000.5'`, `'1000.5'`, `'0.5'` | Automated (`smars_kids.test.js`) |
| `TC-U-07` | Trim slider symmetric mapping & round-trip | None | Map slider `0`, `15`, `-20` with `trimSliderToMotors` and back with `motorsToTrimSlider` | `{0,0}`, `{-15,0}`, `{0,-20}` and exact inverse `15`, `-20` | Automated (`smars_kids.test.js`) |
| `TC-U-08` | Robot config merge & safe clamping | None | Call `mergeConfig({ motorL: 99, trimL: -120, trig: 'D4', secPerCell: -2 })` | Clamped to `motorL=4`, `trimL=-50`, fallback `trig='A0'`, `secPerCell=1.0` | Automated (`smars_kids.test.js`) |
| `TC-U-09` | Simulator square closure (repeat 4×) | None | Simulate `controls_repeat_ext(4)` with `forward(1)` + `right(0.5)` | 8 steps, final pose `x ≈ 0`, `y ≈ 0`, `loopTruncated=false`, no warnings | Automated (`smars_kids.test.js`) |
| `TC-U-10` | Simulator direction & turn inversion | None | Simulate `forward(1)` + `left(0.5)` with `inverted: true` | Moves down (`y > 0.99`) and turns right (`angle ≈ 0`) | Automated (`smars_kids.test.js`) |
| `TC-U-11` | Simulator obstacle raycast & 40 cm cap | None | Call `measureDistanceCm` facing wall at `y=-1.6` and facing away | Returns `32` cm facing wall, `40` cm facing away | Automated (`smars_kids.test.js`) |
| `TC-U-12` | Simulator `if/else` stop before wall & loop cap | None | Simulate `base_setup_loop` `LOOP` with `obstacle_closer(20)` + wall at 28 cm | `loopTruncated=true`, 3 steps: `['smars_forward','smars_stop','smars_stop']` | Automated (`smars_kids.test.js`) |
| `TC-U-13` | Simulator unsupported block warning | None | Simulate AST node `{ type: 'unknown_magic_block' }` | Does not throw; `warnings` equals `['unknown_magic_block']` | Automated (`smars_kids.test.js`) |

---

## Layer 2 — Bundle, Asset & Server API Tests (`scripts/tests/bundles_and_assets.test.js`)

| ID | Title | Preconditions | Steps | Expected Result | Automation |
|---|---|---|---|---|---|
| `TC-A-01` | JS syntax check | None | Run `node --check` on all 16 new/modified `.js` files | Exit code 0 for every file | Automated (`bundles_and_assets.test.js`) |
| `TC-A-02` | SVG icon & mascot integrity | None | Verify all 11 icons in `media/smars/icons/` and 5 mascots in `media/smars/mascot/` exist and contain valid `<svg>…</svg>` markup | All 16 SVGs exist and are well-formed | Automated (`bundles_and_assets.test.js`) |
| `TC-A-03` | SMARS toolbox XML & offline bundle sync | `npm run build:toolbox` run | Check `toolbox/toolbox_smars_{1,2,3}.xml` contain `defaultCategories` and matching keys exist in `toolbox_bundle.js` | All 3 toolboxes exist on disk and in bundle | Automated (`bundles_and_assets.test.js`) |
| `TC-A-04` | Missions JSON, XMLs, images & offline bundle sync | `npm run build:examples` run | Parse `examples/smars/missions.json` (6 entries); verify every `start_xml`, `solution_xml`, and `image` exists; verify `window.SmarsMissions` and XML keys exist in bundles | All 6 missions and 18 referenced files valid and bundled | Automated (`bundles_and_assets.test.js`) |
| `TC-A-05` | Static HTTP 200 & `.otf` MIME type | Isolated `server.js` started | Fetch `/`, all SMARS CSS/JS/SVG/XML/JSON URLs, and `/fonts/OpenDyslexic-Regular.otf` | Every asset returns HTTP 200; `.otf` has `font/otf` `Content-Type` | Automated (`bundles_and_assets.test.js`) |
| `TC-A-06` | Path traversal protection | Isolated `server.js` started | Send raw HTTP GET for `/..%2F..%2Fpackage.json`, `/..%2F..%2FWindows%2Fwin.ini`, and `/../nonexistent_outside_file.txt` | Returns `403` or `404`, never `200` | Automated (`bundles_and_assets.test.js`) |
| `TC-A-07` | `/api/ports` & `/api/upload` `NO_PORT` | Isolated `server.js` started | `GET /api/ports`; `POST /api/upload` with `{ code: 'void setup(){} void loop(){}', port: 'no_com' }` | Ports returns JSON array `ports`; upload returns HTTP `400` with `errorCode: 'NO_PORT'` | Automated (`bundles_and_assets.test.js`) |
| `TC-A-08` | `/api/compile` validation & real compile | Isolated `server.js` + `arduino-cli` | 1. POST empty code → 400. 2. POST `int x = ;` → `ok: false`. 3. POST valid SMARS sketch with `AFMotor_R4.h` → `ok: true` | All 3 responses match expected status & `ok` flag | Automated (`bundles_and_assets.test.js`) |

---

## Layer 3 — Headless Chrome E2E UI Tests (`scripts/tests/e2e_browser.test.js`)

| ID | Title | Preconditions | Steps | Expected Result | Automation |
|---|---|---|---|---|---|
| `TC-E2E-01` | Fresh Kids Mode load & German UI | Clean `localStorage`/`sessionStorage`, no `?lang=` | 1. Open `http://127.0.0.1:<port>/`. 2. Wait for `BlocklyDuino.workspace`. 3. Inspect DOM & language. | `document.body.classList.contains('kids-mode')` is true; `Code.LANG === 'de'`; `#menuPanel`, `#btn_delete`, `#div_paypal` hidden; `#kids_header` visible with mascot, level pills, buttons; default `base_setup_loop` seeded with `Beim Start` / `Immer wiederholen`; zero uncaught JS exceptions | Automated (`e2e_browser.test.js`) |
| `TC-E2E-02` | Level 1 icon blocks & single-line inline check | Fresh Kids Mode | 1. Verify active toolbox is `toolbox_smars_1` with category `Fahren`. 2. Create `smars_forward`, `smars_backward`, `smars_left`, `smars_right`, `smars_wait`, `smars_stop`. 3. Check `getInputsInline()` and `FieldImage` icon presence | All 6 blocks have `getInputsInline() === true` and `smars_forward`/`left`/`stop`/`wait` include `FieldImage` icons; no duplicate `CAT_SMARS` | Automated (`e2e_browser.test.js`) |
| `TC-E2E-03` | Progressive level switching (⭐ → ⭐⭐ → ⭐⭐⭐) | Kids Mode active | 1. Click `⭐⭐ Entdecker` button. 2. Check toolbox categories. 3. Click `⭐⭐⭐ Profi` button. 4. Check toolbox categories. | Entdecker shows `Fahren`, `Sensor`, `Wiederholen & Wenn`, `Zahlen`. Profi adds `Speicher`, `Eigene Blöcke`, `Roboter-Setup`. Neither is empty. | Automated (`e2e_browser.test.js`) |
| `TC-E2E-04` | German decimal comma input (`0,5` → `0.5`) | Blockly workspace loaded | 1. Load a `smars_forward` block with `math_number` shadow. 2. Call field validator / `setValue('0,5')` on `NUM` field. | Field value normalizes to `'0.5'` and generated C++ contains `0.5 * 1000` | Automated (`e2e_browser.test.js`) |
| `TC-E2E-05` | “Mein Roboter” modal, trim slider & OpenDyslexic | Kids Mode active | 1. Click `#kids_btn_robot_cfg`. 2. Set slider to `20`, toggle `OpenDyslexic`, click Save. 3. Inspect `localStorage`, `body.smars-dyslexic`, and generated C++ | `trimL === -20`, `trimR === 0`, `dyslexicFont === true`, `body` has `smars-dyslexic`, generated C++ contains `int smarsTrimLeft = -20;` | Automated (`e2e_browser.test.js`) |
| `TC-E2E-06` | Legacy XML `smars_setup_motors` override compatibility | `localStorage` has `trimL = -20` | 1. Load XML containing `smars_setup_motors` (`MOTOR_L=4`, `MOTOR_R=2`, `TRIM_L=5`, `TRIM_R=-3`, `INVERT_DIR=TRUE`). 2. Generate Arduino C++ | Workspace block overrides modal defaults: `motorLeft(4)`, `motorRight(2)`, `smarsTrimLeft = 5`, `smarsTrimRight = -3`, `smarsInverted = true` | Automated (`e2e_browser.test.js`) |
| `TC-E2E-07` | Lehrer-Modus toggle (`Ctrl+Shift+L`) & return button | Kids Mode active | 1. Dispatch `Ctrl+Shift+L` keydown. 2. Verify Teacher Mode UI. 3. Click `#btn_back_to_kids`. | Teacher Mode removes `kids-mode`, shows `#menuPanel` & `#btn_back_to_kids`. Clicking return restores `kids-mode` and hides `#menuPanel`. | Automated (`e2e_browser.test.js`) |
| `TC-E2E-08` | “Aufgaben” modal & completion persistence | Kids Mode active | 1. Click `#kids_btn_missions`. 2. Verify 6 mission cards render with loaded images. 3. Mark `erste_fahrt` done and reload modal. | All 6 `.smars-mission-card` elements present; `erste_fahrt` shows `.completed` & `✓ Geschafft` badge | Automated (`e2e_browser.test.js`) |
| `TC-E2E-09` | 2D “Probelauf” simulator — square path & obstacle stop | Workspace loaded | 1. Load `das_quadrat_loesung.xml`, open `#kids_btn_sim`, click `Start`. 2. Verify canvas size > 0 & `simResult.steps.length === 8`, `x ≈ 0`, `y ≈ 0`. 3. Load `stopp_vor_wand_loesung.xml` with mission wall, reset simulator, confirm stop step triggers and `loopTruncated === true` | Canvas rendered, square closes cleanly, obstacle stop triggers in `Probelauf` | Automated (`e2e_browser.test.js`) |
| `TC-E2E-10` | `</>` code view toggle | Kids Mode active | 1. Click `#kids_btn_code`. 2. Verify `#content_arduino` is active and contains `AFMotor_R4.h`. 3. Click `#kids_btn_code` again. | Toggles cleanly between code view and blocks view | Automated (`e2e_browser.test.js`) |
| `TC-E2E-11` | Friendly upload overlay when no robot connected | No port selected (`no_com`) | 1. Force `no_com` port. 2. Click `#kids_btn_send`. 3. Inspect `#smars_upload_overlay`. 4. Click Close. | Overlay opens with `data-status="error"`, friendly German title (`Ich finde deinen SMARS nicht`), expandable `<details>`, closes cleanly | Automated (`e2e_browser.test.js`) |
| `TC-E2E-12` | Compile all 6 mission solutions via real `arduino-cli` | Server running with `arduino-cli` & `AFMotor_R4.h` | For each of the 6 missions in `missions.json`, load `solution_xml` into Blockly, generate Arduino C++, POST to `/api/compile` | All 6 mission solutions compile with `ok: true` | Automated (`e2e_browser.test.js`) |

---

## Layer 4 — Manual Hardware-in-the-Loop Test Cases (Real SMARS Robot)

Run these with a physical **Arduino Uno + Adafruit Motor Shield V1 + DC motors + HC-SR04** connected over USB.

| ID | Title | Preconditions | Step-by-Step Procedure | Expected Result |
|---|---|---|---|---|
| `TC-HW-01` | USB plug & unplug live status badge | App open at `http://localhost:3000`, robot unplugged | 1. Observe connection badge in `#kids_header`. 2. Plug USB cable into SMARS & PC. 3. Wait up to 6 seconds. 4. Unplug USB cable and wait up to 6 seconds. | Initially `🔌 SMARS anschließen` (`sad-plug` mascot). After plug-in: `🟢 SMARS verbunden!` (`happy` mascot, pulsing orange button). After unplug: returns to `🔌 SMARS anschließen`. |
| `TC-HW-02` | Multi-device port selector | Two Arduino/USB serial boards plugged in | 1. Observe connection badge in `#kids_header`. 2. Inspect port dropdown `#kids_port_select`. 3. Select the SMARS port. | Badge shows `🟡 Anschluss wählen`; dropdown lists both boards; selection persists in `localStorage`. |
| `TC-HW-03` | End-to-end 2-stage flash & drive | SMARS connected, wheels lifted or clear floor | 1. Open `📚 Aufgaben` → start `Erste Fahrt`. 2. Snap `Fahre vorwärts 2 Sek.` + `Stopp` inside `Beim Start`. 3. Click `🚀 An SMARS senden`. 4. Wait for completion. 5. Unplug USB, power robot on floor. | Overlay shows Step 1 (`1. Ich übersetze deine Blöcke…`), then Step 2 (`2. Ich schicke es an SMARS…`), then `🎉 Fertig!` with confetti + chime. Robot drives forward ~2 s and stops. |
| `TC-HW-04` | Mid-upload USB disconnect error UX | SMARS connected | 1. Click `🚀 An SMARS senden`. 2. As soon as Step 2 (`2. Ich schicke es…`) appears, carefully unplug USB cable. 3. Observe overlay and expand *Details für Erwachsene*. | Shows `sad-plug` mascot, friendly message (`SMARS antwortet nicht. Steckt das USB-Kabel fest drin?`), and raw `arduino-cli` stderr inside the collapsible details box. |
| `TC-HW-05` | Floor straight-line trim & rear attachment inversion | SMARS on smooth flat floor | 1. Flash `Fahre vorwärts 3 Sek.` with trim at `0` and note drift direction. 2. Open `🔧 Mein Roboter`, drag slider opposite drift (e.g. `15` if drifting right), click `💾 Speichern`, re-flash. 3. Toggle *Aufsatz hinten?*, save, re-flash. | Robot tracks noticeably straighter after trim adjustment. Rear-attachment toggle reverses forward/backward AND left/right turns. |
| `TC-HW-06` | Physical HC-SR04 obstacle stop | HC-SR04 wired to `A0`/`A1`, Lehrer-Modus solution loaded | 1. Load `Stopp vor der Wand` solution and flash to SMARS. 2. Place robot facing open space (> 40 cm). 3. Slowly hold a book/wall ~15 cm in front of sensor. | Drives forward in open space; stops immediately when obstacle is closer than 20 cm. Ignores distant walls (> 40 cm). |
