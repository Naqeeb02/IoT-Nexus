# Progress

## Phase 11D · Bidirectional Tinkercad control

Created `codex/tinkercad-bidirectional` from cleanup commit `8044009`. The water lab now controls the original circuit's selected ultrasonic target through the existing paired tab. The tank still uses real serial readings, and the sketch controls the pump. No migration, new dependency or browser permission. See [rehearsal steps](TINKERCAD_SETUP.md) and [evidence](TINKERCAD_TEST_REPORT.md). Pending owner rehearsal in the normal browser profile and review of the intermittent fan acknowledgement timeout. Phase 12 remains closed.

## Maintenance after Phase 11C

The [cleanup report](PROJECT_CLEANUP_REPORT.md) covers removal of obsolete incident handling, smaller pairing queries, bounded polling and reconnect timers, fresh-install fixture setup, storage accounting and regression results. Existing migrations, credentials, simulation behavior and circuit calibration were retained. Pending owner review covers submission contents and the personal demonstration checklist. Phase 12 remains closed.

## Phase 11C · Water integration

Verified real serial output before integrating. Implemented optional source switching, Arduino-controlled pump reporting, alert thresholds, activity and reading provenance. Verified live capture, recovery and return to internal simulation on isolated services. Backed up and restored a separate copy before the native upgrade. Review [test limits](TINKERCAD_TEST_REPORT.md) and [personal setup](TINKERCAD_SETUP.md). No merge or Phase 12.

## Phase 11B · Consolidated audit

Completed the native Windows regression across Phases 0–10B and the additional topology, activity, settings, admin and launcher work referred to as 10C. All 113 final automated cases passed. See [FINAL_AUDIT.md](FINAL_AUDIT.md) for evidence, defects, outstanding checks and personal acceptance. The earlier audit and deferred entries below are historical.

Corrected schema drift, UTC handling, transactional query concurrency, lab queries, missing inverse starter actions, timer drift, responsive charts, test credentials and native startup behavior. Existing user records, settings and lab definitions were left intact. Development migrations and personal acceptance remain separate. No Phase 12 work is authorized.

## Phase 10B · Implementation and static audit

Added the analytics workspace, six CSV report types, local PDF rendering, interactive topology, activity history, profile preferences, account administration and native launcher shutdown. Added status periods, transactional audit events and access controls. Reviewed earlier device, simulator, MQTT, automation, incident and monitoring paths. See [requirements audit](REQUIREMENTS_AUDIT.md).

Pending Phase 11B work includes isolated migration deployment and Prisma generation, type checks, lint, builds, API and browser suites, all three scenarios, role and session races, telemetry and command flows, interval calculations, reporting security and layout, responsive controls, startup and safe shutdown. No runtime checks, report generation or database changes were performed in this phase. Earlier history is incomplete. Existing services launched before ownership tracking require separate management.

## Phase 10A · Implementation only

Added a persistent incident lifecycle, owner-only API and Socket.IO summaries, dashboard counts, notification bell, searchable history and incident actions. Connected MQTT readings and device health, water warnings, RFID scans, command outcomes and automation results. Added an additive migration and updated affected migration and browser expectations. No migration, client generation, builds, lint, test runs or browser verification in this phase.

**Pending Phase 11B**

- Deploy twice on isolated PostgreSQL. Check existing water alerts and history, indexes, constraints, credentials, schema drift and Prisma generation. Run production builds, type checks, lint, unit, Supertest, database and regression suites.
- With a dedicated native broker, exercise exact thresholds, stale and reordered packets, duplicates, repeated scans, missing ACKs, failed rules and successful retries. Check network loss, malfunction, recovery, intentional stop, pause, resume, reset and recurrence after resolution.
- Race read, acknowledge, resolve, reset and recovery across sessions. Check that event processing survives API restarts and only one incident tracks a continuing condition.
- Verify owner isolation for both roles, session revocation, socket interruption and catch-up. Compare counters, pagination, filtering, empty/error states, history, keyboard use and phone/tablet/desktop layouts in both themes.

## Native Windows requirements update

The existing laptop is the development, testing, demonstration and acceptance environment. Docker verification is Not Applicable. Retained the optional configuration without activating it. Added `npm.cmd start` to verify the existing services, reuse running processes, guard against conflicts and launch missing components. Startup requires the existing cluster and never seeds or resets it.

Repeated warm startup, port conflict handling, service health, migration status, ESLint and 56 unit tests passed. Cold startup remains unverified because the services were already running. No application phase was started.

## Phase 11 · Quality audit

Phase 11 was requested directly after Phase 9. Reviewed the existing frontend, API, persistence, MQTT clients, simulation, rules, sessions, live updates and Compose configuration. Added full browser service isolation, credential replacement checks, stricter MQTT validation, current-generation and freshness checks, motion ordering, safer lab transitions, responsive RFID rendering, cancellation of obsolete work and an accurate automation command count. No migration or development credential change.

The [verification matrix](TEST_REPORT.md) tracks coverage. Phase 10, analytics exports and the clean release rehearsal remain open. Docker verification is Not Applicable.

## Phase 9 · Virtual IoT simulation lab

Implemented Smart Classroom, Smart Home and Smart Water Management, interactive scenes, manual inputs, failure controls, pause and resume, isolated reset, RFID scans, water alerts, starter automations and an MQTT console. Existing independent controls remain under Individual devices. No new dependency or migration was needed.

The browser harness uses a fresh database, isolated API, dedicated native Mosquitto listener and independent simulator. The console has process-local history. Lab membership is fixed and room reset preserves edited rule definitions. Proposed Phase 10 covers general alert delivery and incident management. Await instructions.

## Phase 8 · Automation

- Implemented author-scoped CRUD and toggling, seven editable drafts, a no-code builder and a 50-entry history view. The worker combines committed MQTT inputs with one-second clock evaluation. It supports six comparisons, AND or OR, timed holds, daily windows, hysteresis, cooldowns, conflict checks and duplicate and feedback protection.
- Deployed the automation migration after successful isolated migration and schema tests. PostgreSQL recovered its existing data directory through pg_ctl after the native helper found an old process marker. No data reset or new seed was needed.
- Acknowledgements determine outcomes. Dispatch to multiple actuators cannot be rolled back atomically. One local API worker handles automation. An attempted action, including a blocked one, requires a condition reset before another attempt. Rule deletion preserves execution history.
- Proposed next phase is alert and incident management. No alert UI or alert delivery was implemented.

## Phase 7 · Real-time monitoring

- Fixed a local sign-in rejection when opening the app through localhost. HTTP writes and live connections now accept both default loopback hostnames on the development web port.

- Final runs passed 80 tests, including live browser interruption recovery and session revocation. The shared device list was separated so that sign-in does not load monitoring charts. See [test evidence](TEST_REPORT.md).

- Implemented authenticated Socket.IO snapshots and scoped history for the dashboard and individual devices. The simulator and MQTT wire format remain unchanged. No database migration was needed.
- Reused the existing HttpOnly session and owner or administrator policy. Changes are batched after persistence. Numeric history uses the newest 180 points per window and reconnects reload persisted samples. Never-contacted devices remain a distinct category.
- The notification service runs in one API process. Browsers require WebSocket support. History is a bounded recent sample view, with a selectable end time for earlier periods. Rules and alerts remain pending for a proposed Phase 8.

## Phase 6 · Independent simulation

- Implemented all seven sensors and five actuators, six modes, lifecycle and network controls, seeded physics, localized effects and the Simulation lab. Commands and reactions travel through Mosquitto. The browser reads API state.
- Applied the additive engine migration after isolated testing. Persisted motion and RFID events separately from numeric samples. Device status carries the last checkpoint.
- Recovery is limited to the newest delivered checkpoint. One simulator serves each local broker. The first interrupted phone test may have left a disposable QA device in the local inventory. Existing data was preserved.
- Proposed next step is owner-scoped live monitoring and history. Phase 7 has not started.

## Phase 5 · Authenticated MQTT

- Added separate MQTT clients, service credentials, topic ACLs, shared messages, periodic inventory sync, status updates, timeout detection, numeric telemetry persistence and correlated diagnostic acknowledgements. Existing health checks remain live.
- Deployed the additive message ID migration after isolated testing. The independent simulator generates no continuous readings. An explicit integration fixture sends one test sample. Only PING is supported. RFID text events, full simulation, actuation and live charts remain future work.
- All 59 tests passed. Native broker authentication and reconnect were verified. TLS was outside scope.
- Recommended Phase 6 is the configuration-driven simulation engine. Awaiting authorization.

## Phase 4 · Virtual device management

- Delivered 12 catalog models, authenticated create, read, update and soft delete, transactional persistence, owner-scoped locations, grouping, search, sort and filters. The UI supports both themes and confirmation before removal.
- Desired actuator settings are independent of reports. New devices have no state. Device keys are reserved on archival. Model and units are fixed after registration. Legacy records without model metadata remain viewable and archivable.
- Applied the third migration after isolated verification. All 58 automated tests passed. The isolated database and archived browser QA device are retained.
- Proposed Phase 5 covers simulator publishing and MQTT ingestion. Awaiting authorization.

## 2026-12-19 · Phase 0

- Created seven project directories, Git exclusions, npm workspaces and a lockfile. Added TypeScript, ESLint, Prettier, development, build and test scripts.
- Built the React and Tailwind health page, Express health route, Prisma connectivity query, independent MQTT responder and shared Zod contracts. Documented the protocol and proposed roadmap.
- Configured Compose, loopback ports, PostgreSQL storage, Mosquitto and environment examples. Verified all five components together using native Windows infrastructure. See [test report](TEST_REPORT.md).
- Chose one root environment, same-origin Vite proxy and a correlated MQTT round trip so a broker connection alone cannot indicate simulator health. No device records, telemetry, commands, dashboards or business features were created.
- Docker verification is Not Applicable. The optional Compose configuration remains inactive.
- Phase 1 followed this milestone.

## 2026-12-19 · Phase 1

- Deployed 17 normalized tables, indexes, foreign keys and SQL checks to local nexus after isolated validation. Ran the explicit development seed twice. One disabled dev-probe remains and no operational history was seeded.
- Added a shared Prisma connection factory, structured logging, request IDs, error handling, validation, database health and read-only device list and detail routes. The original health contract and frontend remain unchanged.
- Documented relationships and table purposes. All 27 tests passed. Two isolated test databases are retained.
- The subsequent Phase 2 request prioritized authentication.

## 2026-12-19 · Phase 2

- Added registration, Argon2id hashing, sign-in, single-session and account-wide sign-out, JWT cookies and database revocation checks. Role checks and owner filters run on the server. Legacy identities remain disabled and unassigned devices are admin-only.
- Added protected React account views, session restoration, cross-tab changes, validated forms, administrator counts and scoped device names. Retained public health checks.
- Upgraded nexus with an additive migration and seeded two demonstration accounts from local configuration. No passwords or signing keys are committed. Reviewed the ER diagram and updated API contracts.
- All 38 automated cases passed in the final run. The additional mobile registration and two-tab check passed. Two new isolated databases are retained.
- Limitations include local HTTP, process-local rate limiting and retained session history.

## 2026-12-19 · Phase 3

- Built the twelve requested layouts, including public service health, authenticated navigation, a responsive sidebar and keyboard-accessible mobile dialog. Light and dark modes plus sidebar choice persist in browser storage.
- Implemented inventory counts and a device-type chart from real authorized records, search and filters, detail views, account settings and the administrator summary. The six planned views, telemetry chart and recent activity section explicitly explain unavailable feeds.
- Preserved backend, simulator and database contracts. No dashboard telemetry or event history was synthesized. Device configuration remains read-only.
- Final verification passed all 42 automated checks. One new isolated PostgreSQL database was retained. Non-Edge browsers and physical mobile devices were not verified.
- Recommended Phase 4 is software device simulation and MQTT telemetry ingestion. Awaiting authorization.
