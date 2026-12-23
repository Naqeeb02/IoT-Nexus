# Phase 10B database

## Phase 11C addendum

SensorReading now records source, distanceCm and pumpOn. Existing internal rows receive the Internal default. A Tinkercad row requires both a distance between 2 and 400 cm and a reported pump flag. The relationships remain unchanged. Active lab source sessions are identified inside DeviceConfiguration.simulation.lab.external. The pairing secret is never stored there.

The [analytics migration](../backend/prisma/migrations/20261223001100_analytics/migration.sql) adds User.active and User.preferences. DevicePeriod stores non-overlapping status intervals, the last observation and optional end. A partial unique index permits one open interval per device. ActivityLog stores actor, device, action, resource ID and outcome. Existing data is retained. Collection begins at deployment.

# Phase 10A database

The [incident migration](../backend/prisma/migrations/20261223001000_incidents/migration.sql) extends Alert without changing ER relationships. It stores type, device and location names, observed value, threshold, observation time, read and acknowledgement times, and resolution reason. Existing water alerts retain IDs and messages. Earlier names use the device and location available during migration. Unknown historical values remain null. A unique nullable tracking key prevents concurrent duplicate incidents.

Command and RuleExecution gain indexed alertChecked markers. Earlier outcomes are excluded from new notifications. Device ownership scopes all reads and mutations, including historical rows.

# Phase 9 database

No relational schema or ER changes. SimulationScenario names identify an owner and lab key. ScenarioDevice joins the dedicated devices and stores the starter rule IDs in parameters. Each room has its own Location. DeviceConfiguration.simulation contains lab membership, pause flag and reset timestamp. The generation fences superseded messages. The lab runs until paused independently of duration metadata.

SensorReading and DeviceEvent retain observations. DeviceState holds simulator checkpoints. Command and acknowledgement records track scans and actuator actions. AutomationRule and RuleExecution provide rule indicators. Tank warnings use Alert and retain resolution timestamps. Reset preserves these records and existing device IDs.

# Phase 8 database

The [automation migration](../backend/prisma/migrations/20261221000800_automation/migration.sql) adds NE to Comparison. The first sensor and action retain the existing relational fields. The full ordered condition and action arrays live in a validated JSONB definition. Their device UUIDs are checked against the author's inventory at save and evaluation. Existing foreign keys and the ER diagram are unchanged. Legacy rows without a definition remain inactive in the new engine. A command has exactly one origin, a user or a rule execution.

The [engine migration](../backend/prisma/migrations/20261220000600_engine/migration.sql) adds simulation settings in DeviceConfiguration.simulation (JSONB, empty object uses defaults) and a nonnegative lifecycle generation. DeviceState.attributes stores the last accepted simulator checkpoint. Scenario names partition a running room. SimulationScenario and ScenarioDevice remain reserved for reusable timed scenarios.

The [MQTT migration](../backend/prisma/migrations/20261219000500_mqtt/migration.sql) adds unique nullable messageId UUIDs on SensorReading and Acknowledgement. Existing rows can retain null IDs. Command.id is also the outgoing message ID. No foreign keys or ER relationships changed. DeviceState.lastSeenAt records the newest accepted status time. Timeouts change connectivity without inventing a contact.

[Device migration](../backend/prisma/migrations/20261219000400_devices/migration.sql) adds columns without changing the ER relationships. Device.type stores a catalog model, groupName an optional group and deletedAt an archive timestamp. An owner/archive/type index supports inventory access. Legacy rows can have null type. The seeded temperature probe is identified by its existing key and metric. DeviceConfiguration.desired stores requested actuator intent. DeviceState remains exclusively reported data. Sensor.minimum and maximum are a nullable ordered numeric(20,6) pair. The database checks model/category compatibility and allowed desired values.

[Prisma schema](../backend/prisma/schema.prisma) · [Migration SQL](../backend/prisma/migrations/20261219000100_foundation/migration.sql)

[Authentication migration](../backend/prisma/migrations/20261219000200_auth/migration.sql)

## Entity relationships

Each line represents a foreign key. A circle marks an optional end. A crow's foot means many. Command origin is exclusive, so exactly one of User and RuleExecution supplies the origin.

```mermaid
erDiagram
  User ||--o{ Session : opens
  User o|--o{ Device : owns
  User ||--o{ UserRole : holds
  Role ||--o{ UserRole : grants
  Location ||--o{ Device : contains
  Device ||--o| DeviceConfiguration : configures
  Device ||--o| DeviceState : reports
  Device ||--o{ DevicePeriod : tracks
  Device ||--o{ DeviceEvent : emits
  Device ||--o{ Sensor : exposes
  Sensor ||--o{ SensorReading : produces
  Sensor ||--o{ AutomationRule : monitors
  User ||--o{ AutomationRule : authors
  AutomationRule ||--o{ RuleExecution : triggers
  User o|--o{ Command : issues
  RuleExecution o|--o{ Command : initiates
  Device ||--o{ Command : receives
  Command ||--o| Acknowledgement : receives
  RuleExecution o|--o{ Alert : raises
  Device ||--o{ Alert : concerns
  User o|--o{ ActivityLog : performs
  Device o|--o{ ActivityLog : concerns
  SimulationScenario ||--o{ ScenarioDevice : includes
  Device ||--o{ ScenarioDevice : participates
```

## Table dictionary

The names match quoted PostgreSQL identifiers. Unless stated otherwise the primary key is a database-generated UUID named id.

| Table               | Purpose and keys                                                                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| User                | Identity and unique lowercase email. An optional Argon2id hash allows login. Legacy identities without a hash remain disabled.                                                                                     |
| Session             | UUID referenced by the JWT identifier. userId, creation, expiration and optional revocation timestamps. No raw tokens. Indexed by user and revocation, and by expiry.                                              |
| Role                | Unique role name shared across users.                                                                                                                                                                              |
| UserRole            | Membership and assignment time. Composite primary key (userId, roleId).                                                                                                                                            |
| Location            | Physical or logical site identified by unique code.                                                                                                                                                                |
| Device              | Unique topic-safe key, display name, kind and required locationId. Optional ownerId references User. Unassigned devices are admin-only.                                                                            |
| DeviceConfiguration | Desired enabled flag and reporting interval in seconds. deviceId is both primary and foreign key. Disabled by default.                                                                                             |
| DeviceEvent         | Motion transitions and RFID scans. The message UUID prevents duplicate inserts. Device and observation time are indexed.                                                                                           |
| DeviceState         | Latest connectivity, last contact and optional device-specific attributes. deviceId is the primary key. Absence means no reported state.                                                                           |
| Sensor              | Measurement channel and unit, unique by (deviceId, metric). A device can expose multiple metrics.                                                                                                                  |
| SensorReading       | Bigint identity, decimal value and separate observation and receipt times. One sample per sensor per millisecond.                                                                                                  |
| Command             | Target device, action, arguments, creation, dispatch and expiry. Origin is either a user or an execution. Absence of an acknowledgement does not imply success.                                                    |
| Acknowledgement     | One terminal outcome per command. commandId is the primary key.                                                                                                                                                    |
| AutomationRule      | Authored definition, first sensor, optional numeric threshold, comparison, first action, enabled flag, latch and hold memory, last attempt and archive timestamps.                                                 |
| RuleExecution       | Attempt time, optional primary numeric value, immutable definition and observations in evidence, skipped targets and expected commands. Outcome stays null while pending or skipped. Detail explains the decision. |
| Alert               | Affected device, optional originating execution, severity, message and optional resolution timestamp. Null resolution means open.                                                                                  |
| ActivityLog         | Bigint event ID, action, time and metadata. Actor and device can be absent for system events.                                                                                                                      |
| SimulationScenario  | Named, reusable simulation definition with positive duration in seconds.                                                                                                                                           |
| ScenarioDevice      | Scenario-specific parameters for a participating device. Composite primary key (scenarioId, deviceId).                                                                                                             |

Prisma also manages _prisma_migrations for deployment history. It is outside the application model.

## Integrity and performance

- All foreign keys restrict deletion of referenced parents. User roles and scenario membership use joins. Device state and desired configuration have separate lifecycles. Readings store the channel reference instead of repeating device, metric and unit.
- Dates use PostgreSQL timestamptz(3). Prisma maintains updatedAt on mutable records. Direct SQL updates must set that field themselves. Measurements and thresholds use numeric(20,6). SQL checks exclude NaN.
- Additional SQL checks cover blank text, key syntax, lowercase email shape, object-shaped JSONB, positive durations, 1–86400 second intervals, command origin and timing, and alert resolution order. Preserve these checks in future migrations. Prisma schema comparison alone does not test them.
- Composite indexes support per-sensor samples, per-device command and alert history, rule execution history and per-actor audit lookups. Reverse indexes support join traversal. Unique constraints provide indexes for alternate identifiers.
- JSONB is limited to variable payloads and metadata. Entity references, statuses and timestamps remain typed columns.

## Operations

Run `npm run db:migrate` to deploy pending migrations, then `npm run db:status`. Run `npm run generate` after schema changes. Never edit a deployed migration. Add a reviewed migration for later changes.

Run `npm run auth:setup` to generate missing local credentials. ADMIN and USER roles are migration data. The demo seed adds one account per role and assigns the unowned dev-probe to the demo member. It rejects existing account conflicts without replacing passwords. The optional `npm run db:seed` targets local nexus only and rejects production mode. Reserved examples include DEV_OPERATOR, operator@dev.example.invalid, dev-lab, dev-probe and [DEV] Lab baseline. The transaction reuses records by unique key and does not reset edits. No readings, online states, execution history or alerts are seeded.

`npm run test:db` uses the local connection credentials to create a unique nexus_test_ database through the postgres maintenance database. The role needs CREATEDB. Tests run migrations twice, check drift and verify the actual database name before inserting fixtures. Each run retains its database to respect the no-deletion policy. These databases consume disk space and can be reviewed separately. Never point tests at production.
