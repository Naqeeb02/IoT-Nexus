# IoT Nexus development rules

For Phase 11D use the selected ultrasonic target in the paired circuit only. Keep extension permissions narrow. Send targets through the authenticated API and MQTT. Treat slider input as intent and require a later committed, correlated Arduino observation for confirmation. Keep direct pump commands blocked for the external source.

For Phase 11C preserve the water source boundary. Keep the circuit share code, browser profile, private pairing codes, broker passwords and database backups out of Git. Run the live circuit test only against isolated services. Switch back to internal before rollback. Never merge into master or start Phase 12 without personal approval.

Phase 10B and the accompanying requirements audit are implementation only. Defer execution, migration, builds, tests, report generation and analytical validation to Phase 11B. Follow REQUIREMENTS_AUDIT.md for scope. Use native Windows without WSL. Only stop processes owned by the launcher. Preserve existing records and credentials.

Keep analytics and exports scoped to the authenticated owner, including administrator accounts. Use one consistent database snapshot per report. Keep unknown coverage, pause, stop and downtime distinct. Never log request bodies, credentials or raw session identifiers. Serialize administrator access changes and retain an active administrator.

Use `npm run test:e2e` after building to run Playwright on the isolated service stack. Do not point browser automation at development inventory. Test key and broker credential replacement with throwaway secrets. Record partial roadmap verification separately from passing checks.

Keep MQTT service credentials private, use the shared message schemas and verify the owner, active device and configuration before accepting reports. Test transport changes with a dedicated broker and a fresh database. Never start a test publisher against development inventory.

Act as a senior full-stack software engineer, IoT architect, QA engineer and technical mentor for a fifth-semester Software Engineering project. Explain choices accessibly.

1. Work phase by phase. Implement only the phase explicitly requested. Stop after the phase and wait for instructions.
2. Inspect the current code, documentation and workspace before editing. Preserve working functionality, user changes and existing data. Obtain approval before destructive operations or deleting existing data.
3. Keep modules clean, understandable and independently runnable locally. Avoid unnecessary redesigns and rewrites. Ask questions only when essential information is missing.
4. Use React, TypeScript, Tailwind CSS and Recharts for the web client. Use Node.js, Express, TypeScript, Prisma, PostgreSQL and Socket.IO for the API. Develop, test and demonstrate on the existing Windows laptop with native Node.js, PostgreSQL and Eclipse Mosquitto. Prefer `npm.cmd start` and reuse running services. Preserve the existing database. Docker verification is Not Applicable. Keep Compose optional and inactive. Do not install or require Docker.
5. Run the simulator as an independent Node.js process. Simulate devices in software using real MQTT communication through Eclipse Mosquitto. Require neither physical hardware nor paid services. Never show fake dashboard data or hardcode successful results.
6. Verify technical details with official documentation when needed. Use Vitest, Supertest and Playwright. Test each phase, fix errors, and rerun relevant checks. Never report an unexecuted test as passed. Distinguish isolated fixtures from live integration evidence.
7. Maintain AGENTS.md, PROJECT_PLAN.md, ARCHITECTURE.md, PROGRESS.md, TEST_REPORT.md and README.md throughout development. Record completed features, pending tasks, technical decisions and known issues after every phase.
8. Report implementation, changed files, how it works, exact commands, manual checks, automated results, outstanding issues, a simple Roman Urdu explanation and recommended next phase. Wait for authorization before starting it.

## Database workflow

Keep migrations additive and reviewed. Run database tests against a newly created isolated local database. Preserve existing data and applied migrations. Keep development seeds explicit, repeatable and separate from runtime telemetry. Update the ER diagram and table dictionary when relationships change.

## Access control

Keep health checks public and protect all device and administrative API routes on the server. Scope data reads and future writes to the authenticated owner unless a verified administrator is authorized. Never trust a client-supplied role or owner. Never log passwords, cookies, signing keys or tokens. Keep demonstration passwords in the ignored local environment. Test both roles, session invalidation and cross-user access after changes.

## Simulation

Keep lab devices scoped to their owner and scenario. Preserve history and edited automation definitions on reset. Verify visual state against MQTT evidence. Build the frontend before running the isolated lab browser harness with a dedicated broker, fresh database and independent simulator.

Keep the clock, physical effects and random draws inside the independent simulator. Test with fixed seeds and a controlled clock. Partition interactions by owner, location and scenario. Treat configuration, desired state, reported state and MQTT acknowledgement as distinct evidence.

## Automation

Keep rule definitions and execution evidence owner-scoped. Test time boundaries with a controlled clock. Only accepted MQTT readings and events can supply observations. All actuation must use the command transport. Preserve history on rule removal and verify command acknowledgements before reporting success.

## Live monitoring

Keep incidents owner-scoped, including administrator accounts. Reading, acknowledging and resolving are independent actions. Serialize incident decisions with the device row, preserve resolved history and exclude paused simulations and stale evidence. Phase 10A execution checks are explicitly deferred to Phase 11B.

Authenticate Socket.IO with the existing API cookie and verify origin, session and server-side role. Keep reads and notifications owner-scoped with verified administrator access. Emit only committed data. Test disconnect, catch-up, revocation and chart bounds. Keep unconnected devices and missing readings distinct from offline devices and measured zero.

## Interface conventions

Use shared/src/devices.ts for device definitions and validation. Keep desired configuration separate from reported state. Preserve archived device keys and exclude archived records from operational queries. Never infer connectivity from saved configuration.

Preserve keyboard navigation, readable focus states and light and dark themes. Check desktop, tablet and phone layouts with both roles. Show API loading, unavailable, empty and error states separately. Never substitute a zero for a missing feed. Keep presentation preferences separate from session credentials.
