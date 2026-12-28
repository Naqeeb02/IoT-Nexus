# Tinkercad live water tank · Phase 11C

[Setup and rehearsal](TINKERCAD_SETUP.md) · [Evidence and limitations](TINKERCAD_TEST_REPORT.md)

```mermaid
flowchart LR
  Uno[Shared Uno simulation] --> Serial[Serial Monitor]
  Serial --> Reader[MV3 content script]
  Reader --> Worker[Selected tab worker]
  Worker -->|Loopback HTTP| Bridge[Node bridge]
  Bridge -->|QoS 1| Broker[Mosquitto]
  Broker --> API
  API --> PG[(PostgreSQL)]
  API -->|Socket.IO| Lab[Existing tank and dashboard]
  API -->|Pairing grant| Broker
  Broker -->|Grant| Bridge
  Lab -->|Authenticated level request| API
  API -->|One sample-bound target| Broker
  Broker -->|Target| Bridge
  Bridge -->|Paired sample response| Worker
  Worker -->|Drag selected sensor| Reader
```

The tank account reads only `nexus/v1/tank/grant` and `nexus/v1/tank/target` and writes only `nexus/v1/tank/sample` and `nexus/v1/tank/health`. The combined serial sample carries one observation of water and pump. The API binds its opaque session to the authenticated owner's water scenario. The bridge cannot select owner or device identifiers.

## Sensor control

`POST /api/v1/lab/water/target` accepts only an integer `level` from 0 to 100. The server derives ownership from the session. A selected, fresh sensor permits one outstanding request per grant. The next eligible database commit triggers a non-retained QoS 1 target bound to that exact sample and pairing. The bridge waits up to 650 ms on that sample and discards late or mismatched messages. The worker rechecks the tab and pairing before returning the drag request.

The bridge converts percent to centimeters with `100 − 0.9 × level`. Extension 1.1.0 maps that distance into the original inspector's SVG space and dispatches a mouse drag on its visible handle. The inspector geometry is specific to this circuit. Screen pixel rounding and simulated echo timing limit precision. The reader returns the move ID on subsequent serial samples. The API responds with measured distance only after a newer committed reading with that ID falls within 1.5 cm. No match within eight seconds returns HTTP 504. The target is transient and never inserted as a reading.

Selecting the source locks the owner and devices, changes both generations, clears current state and rotates the pairing session. The original device IDs, settings, stored readings and rule definitions remain. The internal simulator stops receiving these devices at its next sync. The API rejects internal reports immediately while external, including packets from the previous generation. Pump commands and automation targeting the external actuator are blocked. Arduino remains in control. External pump transitions are recorded as activity, never as successful Nexus commands.

The private code is returned to the authenticated caller. The bridge gets its SHA-256 digest over the local broker. Pairing lasts up to eight hours. The extension uses browser session storage, restricted circuit matching, the selected tab and loopback port 41883. The API checks active owner, membership, source session, timing and calibration. Revoking the source prevents further writes even if the bridge still caches an old grant. Keep machine access and pairing codes private. This design trusts the local machine and the selected browser. The serial text itself has no device signature.

The Arduino sends rounded centimeters, percent, condition and pump state. Calibration is 100 cm empty and 10 cm full. The sensor can report beyond those endpoints and percent is clamped. The parser allows rounding at the two boundaries. The reported Arduino condition selects LOW below 30%, FULL from 90%, or MEDIUM with the last pump state. FULL produces an informational threshold incident. It cannot establish physical overflow. A timeout carries no level, so the ingestion service records sensor failure and pump OFF without inserting a zero reading.

Server and browser clocks are on the same laptop. Timestamps represent capture time. The reader processes the newest complete line from the rolling serial window. Old content is ignored on attach. A newly completed identical line can carry a new ID. Delays, browser throttling or a completely unchanged text window can cause gaps. Missing data must remain visible as such. No backfill or artificial water motion is used.

The additive migration extends SensorReading with source, distanceCm and pumpOn. Historical rows default to Internal. The unchanged relationships are described in [the schema guide](docs/DATABASE.md). The readings CSV and preview carry this provenance. Aggregates cover both sources for the selected device and period. Use the readings export to distinguish them.
