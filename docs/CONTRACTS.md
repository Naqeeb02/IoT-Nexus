# Phase 10A incidents

Authenticated GET `/api/v1/alerts` accepts q, type, severity, status (open, active, acknowledged or resolved), unread=true and page. Results contain at most 12 incidents. GET `/summary` and `/:id` below that path return counts and details. PATCH `/:id` takes action read, acknowledge or resolve. Resolve requires a nonblank reason of up to 500 characters. POST `/read-all` takes an empty JSON object. Socket.IO clients request alerts in handshake auth and receive `alerts:snapshot`.

Default warnings use temperature above 35 °C, humidity above 80%, light below 10 lx, distance below 20 cm and water below 20%. Water at or above 95% is critical. Physical sensor ranges remain separate. RFID uses the union of permitted tags from enabled inequality conditions for that reader. Smart Home falls back to RESIDENT-01. No access judgment is made for a standalone reader without an allowlist.

An offline transition with network failure settings raises a network incident. Other losses raise a disconnection incident. A reported device failure raises a malfunction incident. A healthy heartbeat clears eligible incidents and records an informational recovery. A successful subsequent actuator command or rule execution clears the corresponding failure. RFID incidents require manual review.

# Phase 11 transport validation

Run the API and simulator from the same build. Device telemetry and commands must match the configured generation. Status requires a checkpoint matching the room, scenario, mode, seed and generation. PING accepts no state or tag, SET_STATE requires state only and SCAN requires tag only. Command lifetimes must be positive and at most 30 seconds. The API sends a 15-second lifetime. A successful acknowledgement must echo PONG, the requested actuator state or the scanned tag. Mismatches leave the command unconfirmed.

Repeated pause or resume outside the corresponding running or paused state returns HTTP 409. Start remains idempotent.

# Phase 9 simulation contracts

Use authenticated GET and POST at `/api/v1/lab/:key` with classroom, home or water. The existing request header and session protections apply. The owner comes from the session. GET returns phase, device observations, rule status, alerts and recent messages. The live connection selects a lab and receives `lab:snapshot` updates.

- POST with action start provisions once. Pause, resume and reset use the lowercase action name. A 204 confirms a configuration transaction. Wait for the simulator before treating a change as observed.
- Action mode accepts a member deviceId and Automatic, Manual, Device Failure or Network Failure. Manual numeric values must fit the shared lab ranges. Motion uses 0 or 1.
- Action scan accepts a tag of 1 to 64 letters, digits, underscores or hyphens. A 202 returns a command for acknowledgement tracking. Actuator buttons use the existing device commands API.
- Lab telemetry carries the device generation. Paused and superseded telemetry is ignored. SCAN uses the existing command, telemetry and ack channels. Full MQTT paths and message identifiers can be expanded in the console.

# Health contracts

The runtime schemas and inferred TypeScript types live in shared/src/index.ts.

## HTTP

GET /health returns non-cacheable JSON with exactly three boolean fields. HTTP 200 requires all three checks to succeed. Any failed check yields HTTP 503 and the same shape.

| Field     | Meaning                                               |
| --------- | ----------------------------------------------------- |
| database  | Prisma returned the expected scalar from SELECT 1     |
| mqtt      | The API MQTT client is connected at response time     |
| simulator | A matching simulator reply arrived within two seconds |

A valid 503 still proves API reachability. A transport error, timeout (6.5 seconds), unexpected status or invalid body means the API check failed and downstream state is unknown. Results update on initial load and manual refresh.

## MQTT

Health requests use QoS 0 and responses QoS 1. Use UTF-8 JSON, no retention and strict objects. The backend generates a fresh UUID per probe. The simulator echoes it. Invalid JSON, missing or extra fields and unrelated replies cannot satisfy a check.

| Topic                    | Publisher → subscriber | Payload                                      |
| ------------------------ | ---------------------- | -------------------------------------------- |
| nexus/v1/health/request  | API → simulator        | `{"id":"<uuid>"}`                            |
| nexus/v1/health/response | simulator → API        | `{"id":"<same uuid>","service":"simulator"}` |

The Compose broker check separately publishes a non-retained QoS 1 ping on nexus/v1/health/broker. No application subscriber is required. A missed reply indicates that the round trip failed. It cannot identify the cause or authenticate the responder.

## Phase 8 automation

GET /api/v1/rules lists the authenticated author's active inventory of saved rules including disabled ones. POST creates a rule (201), PUT /api/v1/rules/:id replaces it (204), PATCH with `{"enabled":true}` or `{"enabled":false}` switches it on or off (204), and DELETE archives it (204). GET /api/v1/rules/history accepts optional ruleId and returns up to 50 newest executions including archived history and per-command acknowledgements. Session and write header rules apply. Each author, including an administrator, selects only their own devices.

See shared/src/rules.ts for the strict JSON contract. Conditions reference sensor device UUIDs. Use numeric values for measured channels, 0 or 1 for motion, or a comma-separated list of authorized tag IDs with != for unauthorized scans. Times use HH:mm on the API server. Hold and cooldown are integer seconds from 0 to 86400. At most eight conditions and eight distinct actuator targets are accepted. Commands use the existing SET_STATE protocol.

## Phase 7 monitoring

- GET /api/v1/monitor returns devices and up to 12 recent activity items. The payload follows Snapshot in shared/src/monitor.ts. Stamps are ISO UTC. Missing values and timestamps are null.
- GET /api/v1/devices/:id/history accepts range (15m, 1h, 24h, 7d or 30d) and optional ISO UTC end. Defaults are one hour ending now. The response contains unit, truncated and points ordered oldest to newest, limited to the most recent 180 numeric MQTT observations. Invalid filters return 400. An inaccessible or missing sensor returns 404.
- Socket.IO uses /api/socket.io with the normal API session cookie and the configured Origin. The server sends monitor:snapshot on connect and after relevant committed changes. monitor:unavailable signals a temporary failure. session:expired closes a revoked or expired session. Clients reconnect after transport loss and reload current history.
- Device Failure in a stored report takes precedence over connectivity. Devices without a contact remain Unconnected. Others use the stored Online or Offline status. Values become stale if offline or malfunctioning, after ten seconds for actuators, or after the greater of ten seconds and twice the sensor interval plus five seconds. A tag timestamp refers to the last scan.

## Phase 6 controls

Under /api/v1/devices/:id the owner or administrator sends JSON with X-Nexus-Request set to 1.

- POST /simulation accepts `{"action":"start"}`, stop or restart. POSTing `{"action":"configure","settings":{"mode":"Manual","manual":42,"scenario":"West","seed":123}}` replaces settings, applying shared defaults for omitted fields. Success returns the stored configuration. The simulator discovers the change on its next sync.
- POST /commands accepts a catalog actuator state such as `{"state":"ON"}`. HTTP 202 records intent and publishes SET_STATE. Poll GET /commands/:commandId for acknowledgement. A failed or expired command can leave desired and reported states different.
- Settings support latencyMs from 0 to 5000, lossPercent from 0 to 100, disconnected, and an optional seed from 0 to 2147483647. Manual sensors require an in-range number, motion 0 or 1, or an RFID identifier with 1–64 letters, digits, underscores or hyphens.

## Device protocol

See shared/src/mqtt.ts. Each device message uses QoS 1, no retention, a unique UUID id and UTC ISO timestamp. The topic uses the owner's UUID and immutable device UUID. All objects are strict. The backend ignores retained deliveries, payloads over 8192 bytes, invalid identities, disabled or archived devices, and events more than two seconds in the future. Heartbeats expire at ten seconds and other device events at thirty seconds.

| Topic                               | Sender    | Other fields                                                                                                            |
| ----------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------- |
| nexus/{userId}/{deviceId}/telemetry | simulator | metric, numeric value and unit, or event (motion or rfid) and string value                                              |
| nexus/{userId}/{deviceId}/status    | simulator | online boolean and optional report with value, room, scenario, mode, generation, seed, tick and random stream positions |
| nexus/{userId}/{deviceId}/command   | API       | action PING or SET_STATE with state, expiresAt UTC, id equals the stored command UUID                                   |
| nexus/{userId}/{deviceId}/ack       | simulator | commandId, outcome SUCCESS or FAILURE and optional detail                                                               |

Every three seconds the simulator sends an envelope to nexus/v1/config/request. The API responds on nexus/v1/config/snapshot with its own envelope, requestId and devices. Each item includes userId, deviceId, type, intervalSeconds, desired, room, generation, settings, previous checkpoint and channel metadata. The simulator accepts only its current response, replaces its inventory, and emits a heartbeat per configured device. Stale configuration expires after ten seconds. The simulator is a trusted multi-user service. MQTT ACLs separate service directions. The API validates ownership per message.

POST /api/v1/devices/:id/ping requires the authenticated owner or admin and the normal write header. A connected device returns HTTP 202 with a stored command ID. A disconnected device returns 409. GET /api/v1/devices/:id/commands/:commandId returns the command and nullable acknowledgement. An unanswered command expires after 15 seconds.

## Device and health endpoints

Use the API origin directly. Existing GET /health retains its three booleans. All routes return X-Request-Id and Cache-Control no-store.

| GET path            | Response                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------- |
| /health/db          | HTTP 200 with data.database true after a successful query, otherwise HTTP 503 DATABASE_UNAVAILABLE              |
| /api/v1/devices     | Devices ordered by UUID with location. meta includes limit, offset and returned count                           |
| /api/v1/devices/:id | UUID lookup with location, sensors, configuration and latest state. Missing device returns 404 DEVICE_NOT_FOUND |

List filters are optional. kind accepts SENSOR, ACTUATOR or HYBRID. locationId must be a UUID. limit defaults to 25 and allows 1–100. offset defaults to zero and allows 0–1000000. Repeated, unknown or invalid parameters on device routes return HTTP 400 INVALID_REQUEST.

New success bodies contain data and requestId. Error bodies contain requestId and error with code, message and optional validation issues. Unexpected failures return HTTP 500 INTERNAL_ERROR. Device routes require a live session. A standard user can query only their own devices. An administrator can query all devices.

## Phase 4 device writes

Use the session cookie, X-Nexus-Request header set to 1 and the same origin policy as authentication. POST /api/v1/devices returns 201. PUT /api/v1/devices/:id replaces the editable configuration and returns 200. Both return the device row in data. GET details returns related records. DELETE on the same ID archives it and returns 204. Inaccessible or archived IDs return 404, duplicate keys 409 and invalid input 400. Writes are restricted to the owner or administrator. Creation always uses the caller's identity.

Required JSON fields are key (1–64 lowercase alphanumeric characters, underscores and hyphens, first character alphanumeric), name, location (both 1–100), groupName (null or 1–80), type, enabled (boolean), intervalSeconds (integer 1–86400), minimum, maximum and desired. Category, owner, unit and reported state are server-controlled.

| Type                    | Unit or allowed desired intent | Numeric limits   |
| ----------------------- | ------------------------------ | ---------------- |
| temperature             | °C                             | −273.15 to 10000 |
| humidity, water         | %                              | 0 to 100         |
| light                   | lx                             | 0 to 1000000     |
| distance                | cm                             | 0 to 100000      |
| motion, rfid            | boolean, UID respectively      | null             |
| fan, lamp, pump, buzzer | OFF or ON                      | null             |
| lock                    | LOCKED or UNLOCKED             | null             |

These are software validation limits. Numeric bounds must increase and have at most six fractional digits. Sensors require null desired. Actuators and discrete sensors require null minimum and maximum.

## Phase 2 sessions

HTTP writes and Socket.IO share an origin check. In development with no WEB_ORIGIN override, both http://127.0.0.1 and http://localhost are accepted on WEB_PORT (default 5173). Production or an explicit WEB_ORIGIN uses one exact origin. The required write header and WebSocket origin check remain enforced.

POST requests require X-Nexus-Request set to 1 and the configured web origin when an Origin header is present. Send JSON for login and registration. The server returns a host-only nexus_session cookie. Clients must send it on subsequent requests. Tokens never appear in JSON. Public health checks keep their original contract.

| Method and path              | Access and result                                                                                                                          |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| POST /api/v1/auth/register   | Public. Requires displayName (1–100), email and password (12–128). Returns 201 and starts a USER session. The .invalid domain is reserved. |
| POST /api/v1/auth/login      | Public. Email and password return 200 and a new session.                                                                                   |
| GET /api/v1/auth/me          | Authenticated. Returns user and expiresAt as do registration and login.                                                                    |
| POST /api/v1/auth/logout     | Authenticated. Revokes the current session, clears its cookie and returns 204.                                                             |
| POST /api/v1/auth/logout-all | Authenticated. Revokes all sessions belonging to the caller and returns 204.                                                               |
| GET /api/v1/admin/summary    | ADMIN only. Returns counts of credentialed accounts and devices.                                                                           |

The user shape includes id, email, displayName and role. Missing, invalid, expired or revoked sessions receive 401. A wrong email or password returns the same 401 message. Invalid origin or insufficient role returns 403. Duplicate normalized email returns 409. Oversized requests return 413 and excess attempts return 429.
