# IoT Nexus cleanup and submission

Maintenance on `codex/project-cleanup` from `ba628e7`. No schema change, reseed, credential rotation, extension permission change, merge or release. Phase 12 remains closed.

## What changed

- `backend/src/services/{devices,lab,labEvents}.ts` and `backend/src/transport.ts` use the current incident and monitoring paths. Removed the pre-incident water writer, duplicate reset path and obsolete generated-client feature checks. The nine migrations and generated client are required. Historical water labels remain searchable. Pairing checks now select one scenario member's simulation configuration with the same owner and archive constraints.
- `frontend/src/VirtualLab.tsx` prevents overlapping bridge polls, aborts abandoned requests and avoids redundant clock and unchanged connection updates. The live feed retains its clock. `frontend/src/monitor.ts` clears duplicate or obsolete reconnect timers.
- `tests/mqtt/rotation.test.ts` creates its fixture directory independently. Assertions unchanged. README consolidates installation, rehearsal and troubleshooting. PROGRESS and TEST_REPORT preserve prior evidence. The ignore rules now cover backup archives, private keys, profiles and authentication state.
- Removed 47,136,004 bytes of ignored files. These were frontend, backend and simulator dist outputs, root Vitest cache under node_modules/.vite, frontend node_modules/.vite and .vite-temp in this checkout and both archived workspaces (.native-audit and .local/b11/native), and six byte-identical .local lint logs (origin-lint, p6lint, p7lint, q11lint, q11lint2, r8lint). Rebuilding, testing and starting Vite regenerate outputs as needed.
- No tracked file or npm package removed. Checked workspace imports, tooling, dynamic references and npm scripts. Retained CLI and type packages, the browser dependency used by PDF export and tests, shared output and generated Prisma client. The existing lockfile installed successfully. No dependency upgrades.

## Storage

Logical file bytes on the same checkout before cleanup and at the final snapshot. Count regular files once, excluding .git and Windows reparse points. Source means Git-listed working files, including documentation, tests and lockfile. Code lines include blanks in TS, TSX, JS, MJS, CSS, SQL, Prisma and HTML. Line endings and generated logs affect totals. This measures the checkout, not total free disk space.

```text
Category                  Before bytes    After bytes    Before files    After files
Tracked submission               1085750        1081391            152            153
Root npm                       537994908      537993889          31829          31828
Workspace npm                   15223600       15223600             32             32
Native tools                   293195578      293195578           3200           3200
Database trees                1686187871     1686204256          54469          54469
Backup archives               1099593783     1099593783              3              3
Browser binaries               724780102      724780102            313            313
Build and generated              3215590        1638442            126             44
Other local and temporary      268627810      238426420           2568           2509
Whole checkout                4629904992     4598137461          92692          92551
Code lines                         18713          18680
Source bytes saved                                 4359         0.401%
Workspace bytes saved                          31767531         0.686%
```

Archive suffixes take precedence over directory categories. Database includes data and testpg directories. Native includes .local broker and node_modules and the corresponding .native-audit tools. Other includes nested audit copies, local configuration, installers, evidence and temporary logs. The new external backup and isolated test workspace are outside both measurements.

## Verification on native Windows

A separate tracked checkout under %TEMP%/NexusCleanup-ba628e7 used npm ci, local Mosquitto binaries, randomly generated credentials and a separate PostgreSQL cluster on loopback port 55447. Test databases were created fresh and retained. The cluster was stopped after the suites. No automated browser accessed development inventory.

- PASS — npm.cmd ci --prefer-offline --no-audit --no-fund, production build, typecheck and lint. npm warned about dependency lifecycle scripts. Generation and builds succeeded without changing install policy.
- PASS — npm.cmd test (73), run test:db (37, including migrations and API), run test:mqtt (3 after correction). First MQTT run passed two cases and failed rotation because .local/mqtt did not exist. The affected test and ESLint on that file passed separately after the fix. No full suite was repeated.
- PASS — npm.cmd run test:e2e (16 Edge cases, one worker). Covered account roles, validation, inventory, rules, responsive navigation, health, alerts, analytics downloads, settings, topology, three scenario labs and live catch-up. Total 129 distinct passing tests, excluding the separate live workflow.
- PASS — npm.cmd run test:tank in temporary Chromium with extension 1.0.2. The owner authorized the private circuit check after initial approval review blocked it. Real readings included 11.6 cm at 98.3% FULL/OFF, 34.6 cm at 72.6% MEDIUM/OFF and 103.7 cm at 0% LOW/ON. Command rejection, disconnect, restart, internal recovery and source-specific CSV history passed. The unchanged sketch uses 100 cm empty, 10 cm full, ON below 30%, OFF at 90% or higher and retains state in between. The external source retains exclusive pump control.
- PASS — npm.cmd stop shut down owned services before backup. npm.cmd start restored the native stack. A second start left the ownership file unchanged. API health showed database, MQTT and simulator true. Bridge identified nexus-tank, Vite returned HTTP 200 and db:status found nine migrations up to date. Services were left running as found.
- PASS — npm.cmd run format:check.
- NOT APPLICABLE — Docker. NOT TESTED — new-machine native infrastructure provisioning, disaster restore, exhaustive manual review and additional browser engines. The clean install used existing laptop binaries. Automated checks cover representative workflows.

## Recovery and submission

- Local tag `cleanup-baseline-ba628e7` and verified Git bundle in `%LOCALAPPDATA%/IoTNexusBackups/cleanup-ba628e7`. The same private folder holds the cold PostgreSQL 17 cluster.tar and sha256.txt. Verified SHA-256, archive listing and all 18,775 archived file contents against the stopped cluster. Never put these in a submission.
- For rollback switch water to Internal Simulator and disconnect the extension. Run `npm.cmd stop`, save any work and use `git switch -c recovery/cleanup-baseline cleanup-baseline-ba628e7` from a clean tree. Run `npm.cmd ci` and `npm.cmd start`. If the repository is lost, clone baseline.bundle into a separate directory. No database rollback is needed for this cleanup. Only restore a checked backup into a separate empty path with matching PostgreSQL binaries and explicit approval.
- Submit reviewed tracked contents only. Include all four workspaces, bridge, extension, infrastructure templates and ACL, nine migrations, Prisma schema, scripts, tests, dotfiles including .env.example, manifests, lockfile, documentation and audits. Use `git archive --format=zip -o ../IoT-Nexus-cleanup.zip HEAD` after checking the commit and destination.
- Exclude .git, .env, .local, .native-audit, native tools, database files, backups, node_modules, generated clients, dist, caches, browser profiles, private links and test output. No submission archive was published.
- Retained for owner review — archived workspaces and database replicas, .local/b11, phase11c browser binaries, popup-check copy, report11c, screenshots, historical test logs, installers and archives. They may be needed for recovery or academic evidence. The external test directory holds sensitive throwaway material and retained test records. Keep it private. No high-risk deletion is proposed.

## Personal acceptance

- [ ] Start from PowerShell, check health, log in as a member and administrator separately and confirm intended visibility.
- [ ] Rehearse each scenario, read MQTT acknowledgements and check the dashboard, incident history and downloads.
- [ ] Pair the original circuit privately, confirm pump hysteresis in both directions and switch back to internal.
- [ ] Check the archive contents and confirm the demonstration laptop has its own private configuration. Stop launcher-owned services after the demo.
