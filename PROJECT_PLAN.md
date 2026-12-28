# IoT Nexus roadmap

## Phase 11D · Bidirectional water control

Use the water lab slider to move the selected Tinkercad ultrasonic target and confirm the returned Arduino observation. Keep the internal simulator independent. Rehearse on the demonstration laptop using the [pairing guide](TINKERCAD_SETUP.md) before any merge. Phase 12 remains on hold.

## Phase 11C · Feature branch

The optional one-way Tinkercad feed reached the existing tank through MQTT. [Review the remaining manual checks](TINKERCAD_TEST_REPORT.md) before approving a merge. Phase 12 is on hold.

Development, testing, demonstration and acceptance target the provisioned Windows laptop with native Node.js, PostgreSQL and Mosquitto. Verify the frontend, API, database, authenticated broker and independent simulator. Repeating `npm.cmd start` should reuse healthy services. Docker verification is **Not Applicable**. Compose remains optional and inactive.

Phase 11B consolidated the deferred incident, analytics and integration work. See [the final audit](FINAL_AUDIT.md) and [test history](TEST_REPORT.md). Phase 12 remains on hold until personal verification and explicit approval.

| Phase | Scope                                          | Exit evidence                                                                                                             |
| ----- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 0     | Local foundation, contracts and health         | Build and tests, PostgreSQL query, MQTT round trip and browser check                                                      |
| 1     | Relational schema and backend foundation       | Reviewed Prisma migration, validated API and persistence tests                                                            |
| 2     | Authentication and authorization               | Cookie sessions, access control and isolation tests                                                                       |
| 3     | Responsive management interface                | Role-aware routes, inventory statistics, themes and mobile browser checks                                                 |
| 4     | Virtual device management                      | Ownership, CRUD, validation, persistence and archive tests                                                                |
| 5     | Authenticated MQTT transport                   | Configuration sync, numeric ingestion, diagnostic acknowledgements, liveness and reconnect tests                          |
| 6     | Independent simulation engine                  | All 12 models, six modes, actuator feedback, failure recovery and MQTT checkpoints                                        |
| 7     | Real-time dashboard and individual monitoring  | Authenticated Socket.IO, bounded Recharts history, user isolation and interruption recovery                               |
| 8     | Database-backed automation and no-code builder | Time windows, conditions, actions, safety guards and acknowledged execution history                                       |
| 9     | Virtual IoT simulation lab                     | Three interactive scenarios, live MQTT, alerts, pause, recovery and isolated reset                                        |
| 10A   | Real-time alerts and incident management       | Owner-scoped notifications, lifecycle, history and automatic recovery. Verification deferred to 11B                       |
| 10B   | Analytics, reporting and requirements audit    | Persisted evidence, filters, exports, topology, activity, preferences, administration and native lifecycle                |
| 11B   | Deferred verification                          | Exercise the [audit matrix](REQUIREMENTS_AUDIT.md) on isolated native Windows services, including both pending migrations |
| 11    | Quality audit, access controls and resilience  | Credential rotation, input limits, recovery and isolated full-stack regression                                            |
| 12    | Release and university demonstration           | Clean local setup, end-to-end regression, documentation and demo walkthrough                                              |

Each phase includes tests, fixes, documentation and a review stop. Keep development endpoints local. Revisit access control before any remote exposure.
