# Tinkercad verification

## Phase 11D · Live control

Ran `npm.cmd run test:tank` with Chromium, extension 1.1.0, a temporary profile, fresh PostgreSQL database, isolated Mosquitto and the original shared simulation. The test first moved Tinkercad directly, then changed the IoT Nexus slider using the keyboard and checked the committed result, pump visualization and connection. The slider test did not use Playwright to move the circuit handle. The paired reader performed that action.

| Requested level | Target distance | Observed serial distance | Measured level | Pump |
| --------------- | --------------- | ------------------------ | -------------- | ---- |
| 50% after low   | 55 cm           | 53.8 cm                  | 51.3%          | ON   |
| 95%             | 14.5 cm         | 13.7 cm                  | 95.9%          | OFF  |
| 50% after full  | 55 cm           | 53.8 cm                  | 51.3%          | OFF  |
| 10%             | 91 cm           | 90.3 cm                  | 10.8%          | ON   |

PASS for out-of-range input rejection, an unselected sensor, direct pump denial, external-only history during pairing, disconnect, reload and internal source restoration. The original circuit's SVG and Serial Monitor are external dependencies. Rehearse with the target visible. Changes to Tinkercad or extreme zoom may need recalibration. No normal-profile browser automation was performed.

A second live run with the final pointer handling passed the full workflow. A mouse click at the high end of the frontend slider requested 100% and measured 9.6 cm, 100%, FULL and OFF. The endpoint returned 401 without a session and 409 for a separate authenticated account while the first account was connected. Switching back to Internal Simulator restored live status and preserved both sources in history.

## Phase 11C · Native Windows verification

## Live feasibility before app changes

An isolated Edge session opened the supplied shared circuit and changed the actual simulated sensor. A temporary Manifest V3 extension and loopback Node receiver then recorded 29 valid samples in Playwright Chromium. The first capture stalled at Tinkercad's 1,000-character rolling buffer. Overlap handling restored capture. The successful proof included 13.5 cm at 96.1% FULL/OFF, 61.6 cm at 42.7% MEDIUM/OFF and 113.4 cm at 0% LOW/ON.

## Integrated live test

Version 1.0.2 popup verification in isolated Chromium passed incomplete code, wrong tab, direct original circuit recognition and rejection of a different share link. Opening the original link from the popup started a new paired tab. After simulation started the extension delivered two live messages with a disposable pairing code to an isolated loopback receiver. This check did not publish to the development broker.

`tests/lab/live-tank.ts` runs the project extension, the real shared simulator, local bridge, dedicated broker, independent simulator, API, PostgreSQL, Socket.IO and built frontend. The initial run below used a disposable user and assigned the code directly in browser session storage.

In 1.0.1 the harness now exercises the popup instead. The popup portion passed separately in isolated Chromium with a disposable code. It rejected a short code and an unrelated tab, then recognized the original shared circuit and entered the waiting state. ESLint and type checking passed. The full transport run below predates this popup adjustment.

| Final live observation | Expected                                                 | Actual                           |
| ---------------------- | -------------------------------------------------------- | -------------------------------- |
| 335 cm                 | Empty, pump on                                           | PASS · 0%, LOW, ON               |
| 13.5 cm                | Full, pump off                                           | PASS · 96.1%, FULL, OFF          |
| 61.4 cm                | Retain off after full                                    | PASS · 42.9%, MEDIUM, OFF        |
| 113.4 cm               | Empty, pump on                                           | PASS · 0%, LOW, ON               |
| Manual pump request    | Refuse                                                   | PASS · HTTP 409                  |
| UI and incidents       | Tank visible, pump matches, low and full alerts, console | PASS                             |
| Refresh and restart    | Disconnect, then accept fresh measurements               | PASS · LOW after restart         |
| Tab closure            | Disconnected                                             | PASS                             |
| Return to internal     | Online with historical sources preserved                 | PASS · CSV contains both sources |

## Automated checks

- PASS · Production build, TypeScript and ESLint. Fixed one component scope error, an unused import and a UUID literal inference issue during development.
- PASS · 73 unit cases, including 15 serial/calibration cases.
- PASS · 37 database/API cases. A fresh database deployed all nine migrations twice with a clean schema diff.
- PASS · Two original MQTT cases and one targeted bridge case. The first broker restart failed because the automatic resubscription and explicit subscribe competed. Disabled automatic resubscription for the bridge and repeated the test successfully, including rejected pairing, delayed input, duplicate IDs and genuine repeated values.
- PASS · 16 original Edge workflows. The live test above ran separately in Chromium after the final display and threshold edits. These totals combine related runs, not a single combined invocation.
- PASS · Cold archive restored on port 55443 before migration, all eight prior migrations present and SensorReading readable. Test cluster on 55445 stopped after use. Native ninth migration applied. Broker, bridge, simulator, database and API ready. Repeated start reused the ownership record.

For a repeat run use a dedicated local test cluster, isolated credentials and an available 41883. Stop the normal launcher first. Set DATABASE_URL to the test server, TANK_LINK privately to the shared circuit and PLAYWRIGHT_BROWSERS_PATH to a Playwright Chromium installation. Run `npm.cmd run build`, `npm.cmd run typecheck`, `npm.cmd run lint`, `npm.cmd run format:check`, `npm.cmd test`, `npm.cmd run test:db`, `npm.cmd run test:mqtt`, `npm.cmd run test:e2e` with BROWSER_CHANNEL=msedge, and `npm.cmd run test:tank`. Do not commit share codes, profiles or logs.

## Limits

Manual installation and popup pairing in personal Edge/Chrome profiles, long background-tab behavior, multi-account simultaneous pairing, independent bridge process restart and exhaustive failure timing remain unverified. Sensor timeout parsing has unit coverage. A sustained live sensor fault and visual inspection of new fields in exported PDFs remain pending. No hardware or paid service was used. Docker is not applicable.
