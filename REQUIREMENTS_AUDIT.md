# Requirements audit through Phase 11B

## Phase 11C addendum

PASS for the live circuit through the extension, authenticated bridge, broker, persistence and existing tank. PARTIAL for retail browser installation, extended reliability and complete reporting review. See [live evidence](TINKERCAD_TEST_REPORT.md).

The [Phase 11B classification matrix](FINAL_AUDIT.md) supersedes the implementation notes below. The regression passed 113 tests including the deferred 10A–10C workflows. Overall acceptance remains PARTIAL pending the listed coverage gaps and personal review.

## Earlier static inventory

“Existing” and “Added” describe source status before testing. The pending column records the original verification plan.

| Requirement                                 | Status              | Gap identified and change                                                                                                                                    | Pending verification                                                                                 |
| ------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| 0–1 · Native foundation, API and PostgreSQL | Extended            | Added database and authenticated broker readiness, Vite guard, launcher ownership and stop command. Kept strict ports, lock and health checks.               | Cold and repeated start, port races, reused processes, PID reuse, safe shutdown and migration replay |
| 2 · Sessions and permissions                | Extended            | Added inactive-account checks, credential change protection and revocation on access changes. Existing cookie, JWT and origin checks retained.               | Duplicate login, expiry, concurrent password edits, revoked sockets, owner isolation                 |
| 3 · Navigation, themes and responsive UI    | Extended            | Replaced three unavailable routes and extended the account and admin pages. Added preference persistence.                                                    | Keyboard, phone, tablet and desktop in both themes and roles                                         |
| 4 · Device management                       | Existing + activity | Kept catalog, owner validation, CRUD, archive, filters, detail and configuration controls. Bound actor to writes.                                            | Invalid ranges, duplicate keys, edits, archive and isolation                                         |
| 5–6 · Transport and simulation              | Existing + history  | Kept MQTT validation, deduplication, configuration sync, command acknowledgements and simulator checkpoints. Added monitoring periods and transition logs.   | Dedicated broker, duplicate and delayed packets, reconnect and restart                               |
| 7 · Live monitoring                         | Existing + topology | Reused committed Socket.IO snapshots, dashboard and individual history. Added logical diagram, health, recent flow, focus, zoom, pan and reset.              | Sensor to database to dashboard, stale readings and recovery                                         |
| 8 · Rules                                   | Extended            | Retained conditions, hysteresis, cooldowns, conflicts and MQTT execution. Excluded disabled authors and separated skipped, pending and completed results.    | Boundary and loop cases, command failure, ACK and dashboard convergence                              |
| 9 · Virtual lab                             | Existing + activity | Classroom, home and water retain dedicated memberships and reset boundaries. Added lifecycle tracking and pause exclusion.                                   | Run each scenario, check coupled devices, RFID, failure, pause and reset isolation                   |
| 10A · Incidents                             | Extended            | Kept persisted severity, read state, acknowledgement and recovery. Added user attribution and reporting.                                                     | Abnormal reading through notification, acknowledgement, recovery, recurrence and concurrent writes   |
| 10B · Dashboard                             | Added               | Missing status history, aggregates and filters. Added owner-scoped intervals, sensor statistics, incident and automation results, time buckets and Recharts. | Compare calculations with isolated fixtures, empty ranges, time zones, gaps and repeated events      |
| 10B · Reports                               | Added               | Added preview pages, six CSV selections and local PDF summaries with tables and charts.                                                                      | Check query consistency, escaping, spreadsheet safety, page breaks, Unicode and large exports        |
| Activity                                    | Added               | Added transactional records, restricted metadata, search, outcome filters and pagination.                                                                    | Check actor, resource, failure outcomes and disclosure boundaries                                    |
| Profile                                     | Added               | Added name, email, password, theme, bell and chart/activity time zone preferences.                                                                           | Check password confirmation, account switching, session revocation and persistence                   |
| Administration                              | Added               | Added account search, activation, role edits, serialized last-admin guard, device overview, service status and logs.                                         | Concurrent last-admin changes, direct API denial and health degradation                              |

## Simulation scope

The shared catalog and simulator cover temperature, humidity, motion, light intensity, ultrasonic distance, water level and RFID, plus fan, light, lock, pump and buzzer. Exercise Automatic, Manual, Normal, Emergency, Device Failure and Network Failure with deterministic inputs. Check fan cooling, lighting, pump fill, motion changes, scans, configured bounds and separate rooms. Confirm every actuator command travels through Mosquitto before an acknowledgement is shown.

## Historical blockers and limits at the start of 11B

The incident and analytics migrations and regenerated Prisma client are required before runtime use. No historical connectivity or activity can be inferred before collection. Reports use current non-archived device assignments. Each request uses its own repeatable-read snapshot. Local PDF rendering requires Edge and limits selected detail to 25 rows. Use CSV for full history. Topology displays logical paths and recent observations. Shutdown ownership starts with the updated launcher. Docker is Not Applicable. No WSL dependency.
