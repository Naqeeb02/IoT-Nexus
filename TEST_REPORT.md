# Verification history

## Phase 11D · Water target

Native Windows, dedicated Mosquitto instances and fresh databases on a separate PostgreSQL cluster. PASS for production build, typecheck, lint, 85 unit cases, 37 database/API cases and 16 Edge cases. The first MQTT run passed rotation and tank tests. The unrelated emergency fan flow failed at the acknowledgement assertion. The isolated execution recorded a 15-second timeout without a reply. The unchanged flow passed on its own rerun. The strengthened tank test also passed separately. All three MQTT cases passed across runs. The cause of the intermittent missing reply remains undetermined. Assertions were retained.

The [live circuit check](TINKERCAD_TEST_REPORT.md) is separate from the 141 automated cases. Docker is NOT APPLICABLE.

## Cleanup regression on Windows

The [cleanup report](PROJECT_CLEANUP_REPORT.md) records the independent install, storage snapshot and launcher checks. Vitest passed 73 unit, 37 database/API and 3 MQTT cases. The broker rotation fixture initially failed with ENOENT. It now creates its own directory and passed on a targeted rerun. Edge passed 16 Playwright cases. The live Chromium tank workflow passed separately, including source restoration. Docker is NOT APPLICABLE.

## Phase 11C · Water bridge

[Live circuit and regression evidence](TINKERCAD_TEST_REPORT.md) covers 129 automated cases across related runs and a separate live Chromium workflow. Earlier results are historical.

## Phase 11B · Final regression

The previous 100 tests are historical. The final run passed 113 tests with zero failures and zero skips. The following times include npm startup. See [the final audit](FINAL_AUDIT.md) for acceptance limits, fixes, report inspection and performance.

| Command                                                 | Expected                                                            | Observed           | Result |
| ------------------------------------------------------- | ------------------------------------------------------------------- | ------------------ | ------ |
| `npm.cmd run build`                                     | Generate Prisma and compile all workspaces                          | Exit 0 in 44 s     | PASS   |
| `npm.cmd run typecheck`                                 | No TypeScript errors                                                | Exit 0 in 10 s     | PASS   |
| `npm.cmd run lint`                                      | No ESLint errors                                                    | Exit 0 in 7 s      | PASS   |
| `npm.cmd run format:check`                              | Prettier matches                                                    | Exit 0 in 6 s      | PASS   |
| `npm.cmd test`                                          | Logic, transport and simulation assertions                          | 58 passed in 4 s   | PASS   |
| `npm.cmd run test:db`                                   | Fresh migrations, constraints, API, socket and reporting assertions | 37 passed in 32 s  | PASS   |
| `npm.cmd run test:mqtt`                                 | Broker flow, recovery and credential rotation                       | 2 passed in 113 s  | PASS   |
| `npm.cmd run test:e2e -- --output=.local/b11/final-web` | Edge workflows on isolated services                                 | 16 passed in 214 s | PASS   |

The final suite used `BROWSER_CHANNEL=msedge`, a random JWT secret, temporary accounts and a separate native PostgreSQL cluster on port 55439. Test databases were created with new names. The final logs are in `.local/b11/final-*.log`. Do not share fixture credentials. Browser binaries for standalone Chromium, Firefox and WebKit were unavailable. Docker is NOT APPLICABLE.

## Phase 10B · Deferred to 11B

Static implementation review only. No tests, type checks, builds, linting, service launches, migrations, report generation or calculation checks were run. The [audit matrix](REQUIREMENTS_AUDIT.md) records pending cases. Historical results below do not cover the new code. Docker verification is Not Applicable.

## Phase 10A · Deferred

Implementation only. The incident migration is unapplied. No execution-based checks were run. Previous results cover earlier code. See [Phase 11B verification items](PROGRESS.md).

## Native Windows acceptance update

The following results cover the startup and requirements change. Earlier phase counts are historical. Docker verification is **Not Applicable** for development, testing, demonstration and acceptance.

| Check                       | Expected                                     | Observed                                                                                                                                   | Result         |
| --------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| Native service verification | Web page, API and three dependencies healthy | IoT Nexus title recognized. Both direct and proxied probes succeeded. Database, MQTT and simulator returned true                           | Pass           |
| Repeat startup              | Healthy processes reused                     | Two successive `npm.cmd start` runs preserved the listening process IDs on 5432, 1883, 4000 and 5173 and the tracked application processes | Pass           |
| Port conflict               | Reject overlapping web and API ports         | Temporary WEB_PORT of 4000 produced a nonzero exit without changing process IDs                                                            | Pass           |
| Existing PostgreSQL cluster | No setup or data reset required              | Prisma reported six migrations and an up-to-date database. No migration, seed or reset ran                                                 | Pass           |
| Regression                  | No lint or unit failures                     | ESLint clean and 56 unit tests passed                                                                                                      | Pass           |
| Cold start                  | Start stopped dependencies                   | Existing services were left running. Cold start and individual missing-service recovery were not exercised                                 | Unverified     |
| Docker                      | Optional files remain inactive               | No installation or activation                                                                                                              | Not Applicable |

## Phase 11 · Application audit

**100 automated cases passed, zero failed in the final suite runs.** This count includes the isolated native stack only. Rows below group related assertions. Earlier phase entries are historical. A passing unavailable-page check only verifies the disclosure.

Windows with Node 26.14.0, npm 11.21.3, Prisma 7.10.1, native PostgreSQL and Eclipse Mosquitto, and Microsoft Edge. Each database fixture created a unique local database, applied migrations twice and checked schema drift. Playwright served the production client build with an isolated API, simulator, database and broker. Lab tests ran on a separate second fixture. Broker rotation used a separate password file. Development credentials were unchanged.

| Suite                            | Expected                                                     | Actual                                                         | Result |
| -------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------- | ------ |
| Production build                 | Prisma client generation and all workspace builds succeed    | Shared, backend, simulator and Vite production build completed | Pass   |
| TypeScript and ESLint            | No errors                                                    | Both commands completed without diagnostics                    | Pass   |
| Vitest unit                      | Valid contracts, physical behavior and deterministic rules   | 56 passed across 6 files                                       | Pass   |
| Vitest, Supertest and PostgreSQL | Persistent relationships, protected routes and live feeds    | 28 passed across 2 files                                       | Pass   |
| Mosquitto integration            | Authenticated round trips, recovery and password replacement | 2 passed across 2 files, including broker restart              | Pass   |
| Playwright                       | Browser flows and responsive layouts                         | 14 passed in 2.7 minutes on the final run                      | Pass   |

### Roadmap verification

| Phase and test case         | Expected result                                                                                                       | Actual result                                                                                                                                                                                  | Result               |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| 0 · Local health            | Browser reflects PostgreSQL and real MQTT probe results                                                               | Health refresh succeeded. An interrupted request showed unavailable and unknown states                                                                                                         | Pass on native stack |
| 1 · Schema and persistence  | Repeatable migrations, relationships, constraints and API errors                                                      | Six migrations applied, no drift, fixture repeats and invalid SQL checks passed                                                                                                                | Pass                 |
| 2 · Sessions and access     | Reject invalid logins, duplicate registration, expired or revoked sessions, untrusted origins and foreign data access | Both roles signed in. API and socket checks rejected unauthorized access and replay                                                                                                            | Pass                 |
| 3 · Workspace               | Responsive navigation, role gates, retry, themes and inventory counts                                                 | Desktop, tablet and phone browser checks passed, including API count comparison and keyboard dismissal                                                                                         | Pass                 |
| 4 · Inventory               | Create, edit, persist, validate and archive devices by owner                                                          | Reload retained changes. Bounds, key conflicts, archived keys and foreign access were checked                                                                                                  | Pass                 |
| 5 · MQTT                    | ACLs, configuration, deduplication, diagnostic ACK and reconnection                                                   | One valid 22.375 reading persisted despite repeats, wrong owner, invalid range, missing and wrong generation. PING succeeded and connectivity recovered                                        | Pass                 |
| 6 · Simulation              | Twelve device models, six modes, environmental effects, schedules and checkpoint recovery                             | Seeded tests covered model bounds, motion, RFID, room isolation, latency, loss and failures. Fan state survived process restart                                                                | Pass                 |
| 7 · Live monitoring         | Owner-scoped updates, bounded history, stale status and catch-up                                                      | History retained the latest 180 of 200 fixture points. Humidity changed from 53 to 67 during interruption and caught up without page reload. Newer motion transitions and samples won in order | Pass                 |
| 8 · Rules                   | Boundary comparisons, AND/OR, windows, holds, hysteresis, cooldown, conflict and duplicate guards                     | Rule CRUD and history isolation passed. Multi-action commands were acknowledged. Opposing rules and a seventh alternating pump command were blocked. Wrong-state ACK timed out                 | Pass                 |
| 9 · Classroom               | Temperature and motion trigger cooling and light. Pause freezes telemetry                                             | Fan and lamp activated, pause preserved the sample timestamp, invalid repeated transitions returned 409 and failure recovery worked                                                            | Pass                 |
| 9 · Home                    | Resident unlock, visitor alarm, motion lighting and manual lock                                                       | All four actions observed. A 64-character card input fit a 375-pixel viewport                                                                                                                  | Pass                 |
| 9 · Water                   | Low and overflow alerts, pump action, safe reset                                                                      | At 12% pump started. Automatic level rose. At 98% pump OFF was acknowledged. Reset preserved device IDs and other rooms, and a second account could not reset the room                         | Pass                 |
| 10 · Incident management    | Severity, delivery, acknowledgement and resolution                                                                    | Lab water warnings and clearing were exercised. The general alert page is unavailable. Delivery and incident acknowledgement have no implemented workflow                                      | Incomplete           |
| 11 · Credential replacement | New keys and broker passwords work while old credentials fail                                                         | Fresh login with rotated signing key succeeded. Old cookie and previous broker password were rejected in fixtures                                                                              | Pass                 |
| 11 · Limits and resilience  | Reject oversized requests, invalid commands and invalid transitions. Recover from interruption                        | Oversized registration returned 413. Command argument and lifetime cases passed. MQTT and Socket.IO recovered                                                                                  | Pass                 |
| 12 · Release rehearsal      | Clean installation, end-to-end regression and demo walkthrough                                                        | Regression and written walkthrough available. No clean installation or formal demo rehearsal                                                                                                   | Partial              |
| Analytics and reports       | Historical chart filters and report workflow                                                                          | Historical filters and return to live passed. Analytics page explicitly unavailable. No export to exercise                                                                                     | Partial              |
| Docker Compose              | Optional and inactive                                                                                                 | Excluded from Windows acceptance                                                                                                                                                               | Not Applicable       |

### Issues found and fixes applied

- The browser tests previously wrote to the active development workspace. The test launcher now creates dedicated services and accounts. The Playwright configuration rejects a missing fixture origin.
- The dashboard relied on the offline sweep and could show stale or pre-reset state. It now checks age, location, generation and enablement. Motion transitions can arrive before periodic readings. The dashboard and lab now compare timestamps.
- Individual telemetry could bypass the lab generation check. Both clients now check generations. The API validates report context and device values. MQTT command arguments and lifetimes are constrained. A mismatched success message cannot confirm an action.
- The loop guard counted only a limited recent command list. PostgreSQL now counts automated actions over the full minute and retrieves pending intent separately. Stale-generation devices are excluded from automation.
- Repeated pause and resume calls previously advanced generations. Invalid transitions now return 409. Long RFID and topic text wraps. Invalid chart dates are handled before ISO conversion.
- Obsolete fetch requests and delayed simulator deliveries could outlive their consumers. Navigation and disconnect now cancel outstanding work. Lab sockets avoid unrelated administrator inventory notifications.

### Limits and reproduction

The broker interruption test intentionally generates connection errors. The PostgreSQL driver emitted a concurrent-query deprecation warning during the lab test. Review driver compatibility before a major upgrade. Test databases and ignored broker fixtures remain on disk. No data cleanup, sustained load benchmark, multi-worker deployment, cross-browser matrix or pixel comparison was performed. Docker verification is Not Applicable. Phase 10 and release work remain open.

Run from the provisioned Windows checkout with local PostgreSQL running, CREATEDB permission and native Mosquitto tools configured.

```powershell
npm.cmd run build
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
npm.cmd test
npm.cmd run test:db
npm.cmd run test:mqtt
$env:BROWSER_CHANNEL='msedge'
npm.cmd run test:e2e -- --workers=1
```

## Phase 9 · Interactive scenario lab

Windows, native PostgreSQL and Eclipse Mosquitto, Microsoft Edge. The scenario test serves the built web app on a random loopback port. It uses a freshly migrated PostgreSQL database, a separate authenticated Mosquitto listener, an API and a forked simulator. It creates isolated accounts and leaves test databases intact. The other browser regressions use the running development app.

| Check                                | Observed result                                                    |
| ------------------------------------ | ------------------------------------------------------------------ |
| Production build, TypeScript, ESLint | Passed after fixing a test harness declaration                     |
| Vitest unit                          | 55 passed, including paused clocks and actuator refusal            |
| Database and API                     | 26 passed, migrations reapplied with no schema drift               |
| Dedicated MQTT integration           | 1 passed, including broker interruption                            |
| Playwright Edge                      | 14 passed in the first full run, including the three-scenario test |
| Local health                         | Database, MQTT and simulator all returned true                     |

The final Edge rerun passed all 14 tests in 3 minutes with additional assertions for a matched rule and the successful pump OFF acknowledgement. The final dedicated broker rerun also passed. Prettier reported no issues.

The classroom run exercised manual readings, fan activation, lighting, a frozen sample timestamp, pause heartbeats, resume and separate device and network failure recovery. The home run exercised resident and visitor scans, door lock commands, alarm and motion lighting. The water run exercised both warnings, refill physics, pump shutdown, reset, stable IDs, unaffected rooms and a separate account. The browser checked horizontal fit on desktop, tablet and phone using functional DOM assertions.

The local PostgreSQL driver emitted a concurrent query deprecation warning. The broker interruption test logged expected MQTT connection errors. Docker verification is Not Applicable.

With the provisioned native tools and running development app, execute from the repository root.

```powershell
npm.cmd run build
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
npm.cmd test
npm.cmd run test:db
npm.cmd run test:mqtt
$env:BROWSER_CHANNEL='msedge'
npm.cmd run test:e2e -- --workers=1
```

To run only the isolated lab case after building, use `npm.cmd run test:e2e -- lab.spec.ts --workers=1` with the same browser setting. The harness requires the native Mosquitto executable and local password and ACL setup.

## Phase 8 · Automation

94 distinct tests passed across the completed runs and targeted reruns. Production builds, TypeScript and lint succeeded. Native local PostgreSQL and Eclipse Mosquitto were used. The health endpoint confirmed database, broker and simulator availability.

- `npm.cmd test` passed 54 tests. Controlled inputs covered all six comparison boundaries, stale observations, hysteresis, cooldown, a five-minute inactivity hold, AND and OR, midnight windows, RFID membership and conflicting actions.
- `npm.cmd run test:db` passed 26 tests in fresh databases. The first attempt encountered a stopped PostgreSQL service. PostgreSQL recovered its local cluster before the successful retry. Six migrations deployed twice without drift. The development migration was applied afterward.
- `npm.cmd run test:mqtt` passed the extended integration test in 102 seconds using a separate authenticated broker, database and simulator process. Two real actions received success acknowledgements. Repeated matching messages caused one run. Opposing rules, duplicate targets, cross-user writes and history, emergency rejection and offline targets were checked. Stopping the test simulator during a delayed command resulted in a timeout failure with no acknowledgement. Broker errors during deliberate interruption were expected.
- `npm.cmd run test:e2e -- --workers=1` passed all 13 Edge tests before the toggle refinement. The subsequent run passed 12 including rule creation, editing, range rejection, enable, disable, archival and phone layout. A localhost test overlapped the API watcher restart. The Vite log recorded a failed session request. All four authentication cases then passed with `npm.cmd run test:e2e -- auth.spec.ts --workers=1`. Temporary browser-test devices were archived. The browser builder test kept devices disabled. The isolated broker test exercised actual commands.

## Phase 7 follow-up · Local sign-in

Reproduced INVALID_ORIGIN on localhost before the fix. Afterward 44 unit tests, 26 isolated database and socket tests and 4 Edge authentication tests passed. Edge signed in with demonstration accounts, confirmed live Socket.IO access on localhost and verified both user roles on 127.0.0.1. Empty login forms reached input validation on both hosts. A different port and an unrelated origin returned 403. No personal credentials were used.

## Phase 7 · Real-time monitoring

80 tests passed in the final runs. Production build, frontend rebuild after code splitting, TypeScript, lint and formatting checks succeeded. The Vite health proxy returned database, mqtt and simulator true.

- `npm.cmd test` passed 42 unit tests.
- `npm.cmd run test:db` passed 26 tests against fresh local databases. The new test used real Socket.IO clients to check origin and missing-cookie rejection, server-derived ownership, cross-user isolation, revocation and reconnect denial. An isolated fixture of 200 numeric rows verified chronological ordering, the 180-point cap and end-time filtering.
- `npm.cmd run test:mqtt` passed one isolated broker test covering genuine telemetry, status, actuator acknowledgements, failure and restart. Connection errors during the deliberate broker outage were expected.
- `npm.cmd run test:e2e -- --workers=1` passed 11 Edge tests with BROWSER_CHANNEL=msedge. The live test created temporary humidity and fan devices through the API. The actual simulator published via Mosquitto. The chart grew, the fan reported ON and a WebSocket interruption left the dashboard at 53% while PostgreSQL reached 67%. On reconnection the dashboard caught up with an unchanged browser time origin. Device Failure, stale indicators, past and live filters, and a subsequent 71% report on the individual page were verified. A separate test revoked the active session and verified automatic redirection.

Earlier runs exposed mobile overflow, a duplicated status label and timing assumptions during navigation and revocation. These were corrected and the complete browser suite rerun. The live test archives its own QA devices. The earlier interrupted CRUD run may have left an additional QA sensor. Isolated databases are retained. Native Windows infrastructure was used. Multi-server scaling was outside this verification.

## Phase 6 · Independent engine

78 tests passed in the final runs. Production build, type checking and lint also succeeded. The live API returned HTTP 200 with database, mqtt and simulator true.

| Command                             | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| npm.cmd test                        | 42 passed. Fixed-clock models, all 12 types, configured bounds, per-device deadlines, effects across owners, rooms and scenarios, manual events, failure modes and seeded checkpoint continuation.                                                                                                                                                                                                                                                                                  |
| npm.cmd run test:db                 | 25 passed on an isolated PostgreSQL database. Five migrations, schema comparison, relationships, API validation, sessions, role and ownership regression.                                                                                                                                                                                                                                                                                                                           |
| npm.cmd run test:mqtt               | 1 passed. Dedicated authenticated native Mosquitto and isolated PostgreSQL. The fixture exercises duplicates and broker restart. The real simulator process produces motion samples, motion and RFID events, executes fan commands, restores ON after process replacement, stops, starts and restarts independently, recovers from device and network faults, rejects an emergency override and returns a delayed ACK. Connection errors during the deliberate outage are expected. |
| npm.cmd run test:e2e -- --workers=1 | 10 passed in Edge with BROWSER_CHANNEL=msedge. The phone scenario submitted a manual 61% override, started the device, verified its actual report through the API and refreshed the UI at 375 px. An earlier run timed out locating the mode control during rebuilds. A role-based locator and a sequential rerun passed.                                                                                                                                                           |

Native services were used. Docker verification is Not Applicable. Interaction physics and repeatable loss patterns were checked with controlled inputs. The live test exercises a representative subset of models. Test databases are preserved.

## Phase 5 · MQTT

| Check                               | Result         |
| ----------------------------------- | -------------- |
| Workspace build, TypeScript, ESLint | Passed         |
| Unit tests                          | 23 passed      |
| Database and API tests              | 25 passed      |
| Real Mosquitto integration          | 1 passed       |
| Edge regression tests               | 10 passed      |
| Compose configuration               | Not Applicable |

The isolated test started an authenticated Mosquitto listener on a temporary loopback port. The API used its real transport and the simulator ran as a separate Node process. Anonymous login and an API publish to a simulator-only channel were denied. The fixture joined through configuration discovery and reported online. Duplicate, malformed, wrong-owner and out-of-range publishes left exactly one stored numeric sample. A separate SQL join after the test returned temperature 22.375000 °C and one SUCCESS acknowledgement matching the PING command ID. A second account could neither ping nor read the command.

Stopping the dedicated broker caused expected connection errors and heartbeat expiry. Both clients reconnected and the database recorded a newer heartbeat. Disabling the device made it offline and a subsequent ping returned 409. The development broker separately rejected anonymous publishing and /health returned all true.

Retained isolated databases include nexus_test_e38826c8a8cd4a1194d1d9c8ed9fb2b3 (first transport check), nexus_test_aa0ee63e72664e3f81ebfe5f287ce29f (regression) and nexus_test_f191e954aa444c67bc425e88ebf02df1 (final transport check). The browser suite archived its own QA sensor in the development workspace. No test telemetry was inserted into development.

## Phase 4 · Virtual devices

| Check                     | Result                                                                                                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vitest unit tests         | 23 passed including all 12 model definitions                                                                                                                     |
| Isolated database and API | 25 passed using nexus_test_d26d50d5b5c8448facf56ca968e8824c. All three migrations applied, repeated deployment had no work and schema comparison showed no drift |
| Edge with one worker      | 10 passed including a 375px sensor creation, invalid range, reload, edit, archive and subsequent 404                                                             |
| Builds and checks         | Shared, backend and frontend builds passed. Type checking and ESLint passed                                                                                      |

Integration tests exercised duplicate create and edit keys, owner isolation, administrator writes, missing credentials and headers, invalid configuration, persisted range and interval, archive retention and independent actuator intent without reported state or commands. The local development migration succeeded. One QA sensor was created and archived in the demo account. The database suite retains its isolated database. No hardware or telemetry generation was included.

## Phase 0 verification · 2026-12-19

Windows x64, Node.js 26.14.0, npm 11.21.3, Git 2.56.0.windows.1. Native PostgreSQL 17.12 and Eclipse Mosquitto 2.1.4 used loopback ports 5432 and 1883.

| Check                                             | Observed result                                                                                                                               |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Optional Docker Compose configuration and startup | Not Applicable                                                                                                                                |
| Prisma generation and npm run build               | Passed for all four workspaces                                                                                                                |
| TypeScript root test check                        | Passed after compiling shared                                                                                                                 |
| Vitest and Supertest                              | 9 passed covering valid and invalid messages, status mapping and caching. HTTP unit checks use injected dependency states                     |
| MQTT CLI                                          | Matching unique publish and subscription payload received                                                                                     |
| Live compiled API and simulator                   | HTTP 503 before simulator startup, 200 through Vite while running, 503 after simulator shutdown. Database and broker stayed true              |
| npm run dev                                       | Vite, shared watcher, API and simulator started                                                                                               |
| Live outage and recovery                          | Stopping both native dependencies produced 503 with all fields false. Restarting restored 200 and all true without restarting the application |
| Playwright on Microsoft Edge                      | Both tests passed with compiled services and again with development services. Live refresh and an intercepted API outage were checked         |

A registry connection reset was resolved using the npm cache and fewer sockets. ESLint was upgraded to 10. Aligning Vite 8 and React plugin 6 fixed incompatible plugin types. No clean-machine installation result is implied.

ESLint and Prettier checks both passed. Git status excluded the actual environment file, portable service data, generated clients and build output.

## Local Windows fallback

This checkout retains the existing native Windows tools and database under `.local`. Use `npm.cmd start` for routine startup.

From the project root with the local services stopped, run

```powershell
.\.local\native.ps1
npm.cmd run dev
```

In another PowerShell terminal run

```powershell
curl.exe -i http://127.0.0.1:5173/health
$env:BROWSER_CHANNEL="msedge"
npm.cmd run test:e2e
```

For the older foreground workflow press Ctrl+C, then use `.\.local\native.ps1 -Stop` only when intentionally stopping the native infrastructure. Docker verification is Not Applicable.

## Phase 1 · 2026-12-19

Tested using native PostgreSQL 17.12, Prisma 7.10.1, Mosquitto and Microsoft Edge. The development database had zero public tables before deployment.

| Check                                | Observed result                                                                                                                                                                                                |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma format, validate and generate | Succeeded                                                                                                                                                                                                      |
| Fresh migration and second deploy    | Applied once, then no pending migrations. Prisma comparison detected no differences                                                                                                                            |
| npm run build, typecheck and lint    | Passed                                                                                                                                                                                                         |
| npm test                             | 11 passed including aggregate health, error redaction and database failure response                                                                                                                            |
| npm run test:db                      | 14 passed including isolated target verification, migration history, repeated seed, relationships, decimal round trip, duplicate acknowledgement, missing parent, SQL checks, filtering and request validation |
| npm run test:e2e                     | 2 passed in Edge against the existing live page                                                                                                                                                                |
| Development rollout                  | Migration status up to date. Seed ran twice. Live API returned one development device and successful database health                                                                                           |

The final run used nexus_test_b363111b18c04dedb282dda063d138e6. The earlier verification used nexus_test_ceac3f5b702c44ca89458727ccd9d0c8. Both were preserved. Test-only telemetry and command outcomes were confined to those databases. No authentication or frontend changes were included.

## Phase 2 · 2026-12-19

Native PostgreSQL and Mosquitto, local Vite and Express, Microsoft Edge. The additive migration was tested in isolation before deployment to nexus. Both migrations are current. Development seeding ran twice successfully.

| Check                     | Final result                                                                     |
| ------------------------- | -------------------------------------------------------------------------------- |
| Build, TypeScript, ESLint | Passed                                                                           |
| npm test                  | 11 passed                                                                        |
| npm run test:db           | 22 passed including the previous persistence checks                              |
| npm run test:e2e          | 5 passed including both Phase 0 health checks                                    |
| Extra isolated Edge check | Successful registration at 375px, empty device list and sign-out across two tabs |

The 38 automated cases include valid and invalid login, duplicate normalization, weak input and attempted role injection, anonymous requests, invalid tokens, revoked-token replay, separate JWT and database expiry, role checks, scoped device lists and individual lookups, and account-wide logout. Browser coverage includes validation, wrong-password feedback, both demo roles, session restoration and route protection. Test databases nexus_test_12eaab31c97b4dd3b3da32018d174a0d and nexus_test_72476a4aa806474ebacdbae749cdf1f2 are retained.

An initial concurrent browser/build run failed the live health check. The endpoint returned 200 afterward and all five browser tests passed when run after the build. The first additional mobile check used the wrong Playwright context for two tabs. Repeating with a shared browser context passed. ESLint flagged an undeclared URL global in the setup script, fixed with an explicit import. HTTPS was not tested.

## Phase 3 · 2026-12-19

| Verification                      | Final outcome                                                                                                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| npm run build, typecheck and lint | Passed                                                                                                                                                                   |
| npm test                          | 11 passed                                                                                                                                                                |
| npm run test:db                   | 22 passed in nexus_test_e808a0bcd69b46918e1dfa315b2c66a8. Both existing migrations applied and the second deploy had no pending work. The isolated database is retained. |
| npm run test:e2e                  | 9 passed in headless Microsoft Edge using local services and seeded accounts                                                                                             |

The 42 automated tests include four new browser cases. Desktop checks cover protected-route return, live inventory count, sidebar collapse across reload, search, type filter, device details, all planned views and restricted admin access. Mobile checks cover Escape and focus return, drawer navigation, admin totals, details, appearance changes and persistence. The tablet test deliberately interrupts an inventory request, verifies retry against the real API and clears the test browser's cookies to check session loss.

Playwright checked viewport widths 320, 375, 768 and 1440 pixels. Visual review additionally covered 1366px landing and dashboard screens and a 390px dark dashboard. No physical mobile device, non-Edge browser or formal accessibility audit was included.

Corrected an unavailable Inter CSS entry point during compilation. The first browser run passed eight of nine tests. The phone test matched both registration password fields before the login route was ready. It now waits for navigation and matches the exact label. The subsequent full browser run passed all nine tests.
