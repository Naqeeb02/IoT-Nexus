# IoT Nexus architecture

## Phase 11D

The [paired sensor control](TINKERCAD_INTEGRATION.md) routes a requested water level through Express, Mosquitto and the loopback bridge to the existing reader. The reader drags the selected ultrasonic target using its SVG coordinates. Only Arduino serial observations update persisted level, incidents and the pump display. No browser debugging permission, public listener or schema change is needed.

## Phase 11C

The [external water source](TINKERCAD_INTEGRATION.md) uses a scoped Manifest V3 extension, authenticated local bridge and dedicated MQTT permissions. Source changes rotate generations for the selected pair. The browser never generates sensor data.

## Phase 11B · Reliability

The PostgreSQL adapter requests UTC sessions. A per-transaction queue serializes raw queries on one client while retaining pool concurrency. Room snapshots use one owner-scoped query for the latest commands, acknowledgements and observations. Simulator schedules advance from the preceding deadline and skip missed slots. New classroom rules stop cooling below 30 °C. New classroom and home rules turn off lights after 300 continuous seconds without motion. Existing definitions are preserved.

The native launcher checks loopback ports against the configured broker listener and tracks process identity. The isolated browser and transport harnesses generate their own password files. Service health and monitoring events remain distinct from inferred topology links.

## Phase 10B · Analytics and operations

The authenticated analytics router uses owner-scoped PostgreSQL queries over half-open UTC windows. Each response uses a repeatable-read transaction. Severity narrows only incidents. Fleet filters use current assignments. Resolution and execution outcomes reflect the snapshot. Numeric means use valid samples grouped by sensor and unit. Motion detections and distinct RFID tags use event records. Only completed success and failure outcomes enter the success rate. Charts use up to 96 time buckets. CSV uses a transaction cursor in 500-row batches. PDF renders escaped, self-contained HTML in local Edge after the transaction closes.

Database triggers record committed transitions and restricted activity metadata. Transaction-local actor IDs associate authenticated edits with their source. Heartbeat evidence expires after ten seconds. Offline periods require continued monitoring. Online time divided by online plus offline and malfunction time gives uptime. Paused, stopped and unknown time remain separate. Topology combines the existing authenticated monitor feed and local service health. Account changes recheck administrator authority under a database lock and revoke affected sessions.

## Phase 10A · Incidents

Accepted numeric readings and RFID events share a transaction with incident evaluation. The device row serializes changes. A unique tracking key groups repeated evidence. Manual closure of a continuous condition keeps its key until a normal observation releases it. Health decisions use persisted simulator checkpoints and timeout transitions. The outcome worker processes up to 50 commands and 50 rule executions per sweep, committing each processing flag with its incident decision. Active and acknowledged incidents are both open.

The workspace subscribes to an authenticated alert summary separately from device and lab snapshots. The server rechecks the session and reads owner-specific counts on changes and at two-second intervals. A changed summary refreshes visible history and details. Reconnection requests current data.

## Phase 11 · Verification boundaries

The browser test launcher generates temporary signing and user credentials and forks a fixture server on random loopback ports. The fixture migrates a new PostgreSQL database, starts a dedicated Mosquitto broker and simulator, and serves the built React app alongside the API. The scenario test uses its own second fixture. The launcher passes the isolated origin to Playwright and disconnects the server on completion.

The dashboard checks report generation, room and heartbeat age independently of the offline sweep. For motion it compares the latest transition with the periodic sample. Reset hides older readings from current values while keeping historical queries intact. Automation evaluates current device generations, checks pending commands and counts automated dispatches in the last minute directly in PostgreSQL.

## Phase 9 · Interactive lab

The React lab combines an accessible SVG scene, device controls, rule indicators and a topic-filtered MQTT console. Each tab subscribes to its own authenticated snapshot. Only the API can provision scenario devices. It locks the owner row during provisioning and configuration changes. Existing devices and automation definitions stay separate from the dedicated starter inventory.

1. The independent simulator discovers lab membership, seed, mode, generation and pause state through MQTT configuration sync.
2. Manual sensor inputs change configuration. The simulator produces readings. Scanning a virtual card issues a one-shot SCAN command and the simulator publishes an RFID event.
3. The automation worker consumes stored observations, ignores paused devices and excludes observations older than the reset boundary. Actuator actions use the normal MQTT command path. A current report supplies initial state. A state command requires a matching successful acknowledgement before the lab confirms the resulting state.
4. Low water below 20% and overflow risk at or above 95% create warning and critical Alert rows respectively. A later in-range reading resolves the alert. A device row lock serializes water alert decisions with reset.
5. Pausing freezes simulation steps while preserving checkpoints. Reset changes seeds and generations, resets starter rule runtime memory and resolves selected tank alerts. It preserves history, other scenarios and user edits to starter rule definitions.

The console retains 1,000 recent lab messages across one API process. Snapshots include up to 60 messages matching the authenticated owner, member devices and reset boundary. Restarting the API clears this temporary buffer.

The root npm workspace coordinates the native frontend, API and simulator on Windows. Local PostgreSQL and Mosquitto complete the five-service environment. Only the backend has a database connection. The [database design](docs/DATABASE.md) separates reference records, latest state and history.

```text
Browser → Vite (5173) → Express (4000) → Prisma / pg → PostgreSQL (5432)
                            ↕
                       Mosquitto (1883) ↔ Node simulator
```

- The browser requests a same-origin path through Vite. Only server-side tooling reads the root environment. The frontend validates the HTTP response before rendering.
- Express checks PostgreSQL and the simulator concurrently. It uses a read-only SQL constant query through Prisma. Overlapping probes share one pending MQTT request to limit listeners.
- Backend and simulator connect independently with distinct client IDs and credentials. Both restore subscriptions on reconnect. The browser communicates only with the HTTP API.
- PostgreSQL preserves the existing cluster in `.local/data`. Mosquitto denies anonymous access, restricts directions by service role and uses nonpersistent local messaging. The optional Compose configuration stays inactive.
- Eclipse Mosquitto carries device traffic. Socket.IO delivers database-backed monitoring snapshots to authenticated browsers.

See [wire contracts](docs/CONTRACTS.md) for failure semantics.

## Backend boundaries

Express routes health and device requests to controllers. The device controller validates UUIDs and bounded query parameters using Zod. The service selects device and location records through one shared Prisma client. The database-only check executes SELECT 1 independently of MQTT. It checks connectivity, while Prisma migrate status checks schema deployment.

Request middleware assigns a UUID and emits JSON completion logs with route template, status and elapsed time. The centralized handler maps errors to public codes and omits stack traces and SQL. The HTTP logs are distinct from future domain ActivityLog records. Only the API has runtime database access. Migration, seed and test tools use separate short-lived connections.

## Authentication and authorization

React Router keeps / public. The protected workspace checks /api/v1/auth/me before rendering. React stores only public profile data and expiry in memory, rechecks on focus and notifies other tabs of session changes using BroadcastChannel. Vite proxies /api to the backend. Sign-in and registration share validation and accessible form errors.

The server hashes passwords with Argon2id (19 MiB, two iterations, one lane). The library supplies a fresh salt. A successful login or registration creates a PostgreSQL Session. The HS256 JWT contains the user and session IDs, issuer, audience and timing claims. Verification restricts the algorithm, issuer and audience and requires the identifiers and timestamps. Each request also checks expiry, revocation and current roles through Prisma. Changing roles takes effect on the next request. No refresh token is issued.

The host-only HttpOnly cookie is restricted to /api with SameSite Strict. Production mode adds Secure and requires an HTTPS deployment. The local loopback setup uses HTTP. Authentication POSTs require a custom header and reject unexpected browser origins. Express applies an in-memory IP limit of 30 registration and login attempts per 15 minutes. This is shared by clients on the local proxy and resets when the API restarts.

The API rejects role injection on registration. ADMIN sees all devices and aggregate account counts. USER sees only assigned devices. Unknown and inaccessible device IDs have the same 404 response. Current health probes remain public.

## Phase 8 automation

The API hosts one serialized evaluation worker. Committed sensor readings and device events wake it. A one-second tick checks timers and pending command outcomes even when the MQTT stream is quiet. Busy cycles coalesce wakeups and examine the newest measurement per channel. Motion uses the newer transition or numeric sample. RFID uses the latest scan. Each sensor must be enabled, online, owned, and fresh using the dashboard age policy.

A daily server-local window gates the combined AND or OR result. Holds measure continuous matches. A missing sample breaks the hold. For greater comparisons the reset threshold moves down by the hysteresis margin. Less comparisons move it up. The rule fires on entry and stays latched until reset. If entry occurs during cooldown, the rule fires once after cooldown only if still true. The database stores condition start times, latch and last attempt across worker restarts.

Concurrent matching rules requesting opposite states block dispatch to that actuator. A failed preflight blocks the whole group. Identical pending or already reported states are skipped. Commands have absolute states, and a guard limits each actuator to six automation sends per rolling minute. Commands and acknowledgements do not recursively trigger rules. Archived and offline actuators cannot execute. A failed attempt must reset before another trigger.

Each execution records observations and the rule definition. The existing command transaction stores intent with executionId as the exclusive origin. Only the simulator applies state via MQTT. The worker reconciles all expected acknowledgements and marks rejection, dispatch interruption or timeout as failure. Skipped runs never count as success. Multiple MQTT publishes have no distributed rollback. Run one API worker per installation.

## Phase 7 monitoring

The local API hosts Socket.IO at /api/socket.io over WebSocket. Vite proxies this path with upgrade support. The API cookie stays HTTP-only and scoped to /api. The handshake requires the configured web origin. The server derives identity and permissions from the current session, rechecking before pushes and every five seconds when idle. A revoked session loses its feed.

The registry, configuration writes, accepted MQTT traffic and the heartbeat timeout worker notify the feed after database writes. Each socket coalesces changes over 400 ms and allows one snapshot query at a time. Regular users receive only owned devices. Verified administrators follow the existing global inventory policy. No client chooses an owner or joins a device room. Indexed PostgreSQL lookups select the newest MQTT reading or tag per device. Recent activity combines latest readings, motion changes, RFID scans and acknowledgements. The process-local notification system assumes one API instance.

Dashboard and device details use the same React hook. An authenticated HTTP snapshot supports initial loading. Socket connections send a fresh snapshot and trigger history reloads on every reconnect. Recharts merges numeric observations by timestamp in a bounded 180-point series per selected sensor. Readers can freeze a historical window with a local end time. The browser never creates sample values.

## Phase 6 simulation

The browser sends authorized configuration and command requests, reads stored reports on refresh and polls for command acknowledgements. Each start, stop or restart advances a generation counter. The simulator reconciles enabled assignments every three seconds. A new generation resets the selected scheduler. Stopped assignments disappear. Changes to the location, scenario or seed start a fresh environment for that device.

The independent Node process advances one logical step per second. Each runtime owns a publication deadline, value, tick and separate random streams for physics and delivery. Each step first captures active devices by owner, location UUID and case-sensitive scenario name, keeping effects independent of iteration order. Numeric values move toward targets with bounded rates and small drift. Fans cool toward 18 °C, pumps fill toward 100%, lamps brighten toward 650 lx and motion draws distance toward 35 cm. Configured bounds always apply. These teaching models are approximations.

Status checkpoints include the last value and random stream positions. Recovery resumes from the newest accepted heartbeat with a fresh publication interval. A crash can lose changes since that report. A network fault filters or delays individual messages in both directions while configuration remains reachable. The shared broker connection stays available to other devices. Local physical effects continue during simulated network outages. Device failure freezes the model and removes its effects.

## Phase 5 transport

```text
PostgreSQL ↔ API client ↔ local Mosquitto ↔ independent simulator
               → configuration snapshots, diagnostic commands →
               ← discovery, status, numeric samples, acknowledgements ←
```

The trusted simulator requests the enabled inventory every three seconds and immediately after subscribing. It has no database dependency. A correlated snapshot replaces the previous inventory and drives fresh status reports. Disconnect clears local assignments. The API marks a device offline when disabled, archived or missing a fresh heartbeat for ten seconds, checked once per second. Graceful simulator shutdown sends offline reports. The probe for overall simulator health is independent of device status.

The API validates device ownership against the topic, model, configuration, metric, units and numeric bounds. Only newer status timestamps advance state. A short-lived message ID cache filters immediate duplicates. PostgreSQL unique constraints protect stored readings and acknowledgements across process restarts. The simulator reuses a cached reply to repeated command IDs until expiry. QoS 1 covers delivery to MQTT peers. There is no durable offline queue or transactional guarantee across a database outage.

Broker roles use [Mosquitto password and ACL files](https://mosquitto.org/man/mosquitto-conf-5.html). The API publishes commands and snapshots. Only the simulator publishes device data and replies. The dedicated probe can publish only its health message. This trust boundary assumes one local multi-user simulator. JWT credentials never travel over MQTT. See [wire contracts](docs/CONTRACTS.md).

Design references include the [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html), [session management guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) and [CSRF prevention guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).

## Phase 3 frontend

- Landing.tsx keeps the public service checks and isolates the decorative SVG network from measured data. The local Inter font and Lucide icons require no runtime CDN.
- auth.tsx restores the session before mounting Workspace.tsx. Deep links return to the requested protected route after login. The admin route is conditional and the API still enforces authorization. A 401 during a protected read clears the session view.
- The sidebar uses React Router links on desktop and a modal dialog on small screens. The header provides appearance, account and sign-out controls. ui.tsx and style.css share theme tokens, loading states, errors and navigation components. Local storage holds nexus:theme and nexus:sidebar. The initial theme follows the browser preference until a selection is saved.
- Device management reads inventory in pages of 100. Monitoring uses the dedicated snapshot and history services described above.
- Devices.tsx filters records locally and loads one authorized detail record on demand. The absence of reported state does not mean offline. Page data is refreshed on navigation or explicit refresh. Client aggregation is intended for local university-scale inventories. A larger deployment would benefit from server-side aggregates.

## Phase 4 device lifecycle

The React editor and authenticated Express controller validate the same strict Zod input. PostgreSQL enforces unique keys and foreign keys. Prisma transactions save the device, configuration, sensor and location together. A deterministic location code groups matching location names within an owner. Administrators editing another user's device preserve that owner. Group names are optional inventory labels. Search, filtering and sorting run over the loaded authorized inventory.

The UUID stays fixed. The editable registry key remains globally unique. The model is fixed after registration so edits cannot reinterpret historical measurements. The shared catalog derives category and units. Numeric channels have bounds while motion and RFID are discrete. A desired actuator setting does not update DeviceState. The registry write alone produces no command or device report. Archiving sets deletedAt, keeps foreign keys intact and removes the record from operational queries and administrator totals.
