# IoT Nexus

## Phase 11C · Optional Tinkercad input

Use [setup and rehearsal](TINKERCAD_SETUP.md) for the existing Smart Water Management screen. [Architecture](TINKERCAD_INTEGRATION.md) and [live evidence](TINKERCAD_TEST_REPORT.md) describe the one-way Arduino feed. This checkout needs nine migrations. On the audited Windows installation the ninth migration and bridge credentials have already been applied. Older phase notes below describe earlier states.

## Phase 11B · Windows demonstration

See the [final audit and personal checklist](FINAL_AUDIT.md). The audit used disposable identities, separate clusters and dedicated brokers. It did not migrate the development database. Check `npm.cmd run db:status` against the intended native cluster before the first demonstration. Do not reset or reseed it. Keep a backup before applying pending migrations. Existing lab rules remain unchanged. Start a fresh classroom with a new test account to demonstrate the new fan and inactivity rules.

## Phase 10B · Analytics and operations

Both migrations were exercised on isolated PostgreSQL. With the intended native PostgreSQL cluster running and app watchers stopped, use the following commands for a local upgrade. On subsequent starts use only `npm.cmd start`.

```powershell
npm.cmd run db:migrate
npm.cmd run prepare
npm.cmd start
```

Use `npm.cmd stop` to stop processes started and recorded by this launcher. Previously running services are left alone. Docker and WSL are unnecessary.

Open Analytics & reports and apply a time window. Custom inputs use the computer clock. Charts and activity use the saved time zone. Tables and downloads use UTC. Report previews are paginated. Download CSV for all matching records or PDF for a summary with up to 25 selected detail rows. PDF uses the existing Playwright package and local Microsoft Edge. No browser installation command is needed on the provisioned laptop.

Network topology shows recent activity along logical links. Profile settings control appearance, notification visibility and display time zone. Administrators can manage accounts and inspect platform events. Analytics remains limited to your own current inventory.

## Phase 10A · Alerts

The Alerts page and bell show incidents for your own devices. Opening details leaves the notification unread until you mark it read. Acknowledging keeps the incident open. Manual resolution requires a reason. A continuing threshold or connectivity issue must clear before it can raise another incident.

The incident and analytics migrations are included in the upgrade above. Database sessions use UTC. Older records written under other session settings may reflect an offset. The audit did not rewrite timestamps.

A local, software-only university project for IoT monitoring and automation. Phase 9 adds three interactive labs backed by the independent simulator, authenticated Eclipse Mosquitto, PostgreSQL and Socket.IO. No hardware, cloud account or paid service is needed.

## Try the simulation lab

Sign in and open **Simulation lab** at `/simulation`. Choose a scenario and press **Start simulation** once. Wait for Online. Select a device in the scene or its card. Compare its reported value with the MQTT console and the automation panel.

- In Smart Classroom apply 39 °C, then detect motion. Expect the fan and lamp to activate. Return temperature to Automatic to see cooling.
- In Smart Home scan RESIDENT-01, then VISITOR-02. Expect the lock to open and the buzzer to activate. Trigger motion for entry lighting.
- In Smart Water Management apply 12%, return to Automatic, then apply 98%. Expect a low alert, pump activation and rising water followed by pump shutdown and an overflow warning.

Manual overrides hold readings. Device Failure stops device work. Network Failure interrupts delivery until the offline timeout. Use Automatic mode to recover. Pause suspends the selected room and Resume continues it. Switching tabs leaves other rooms running. Reset restores device defaults and clears active water alerts while preserving history, rule edits and other rooms.

## Start from the repository root

Use the existing Windows laptop with native Node.js, PostgreSQL and Eclipse Mosquitto. From PowerShell in this checkout run

```powershell
npm.cmd start
```

The launcher requires the provisioned `.local` tools and data, installed dependencies and the existing `.env`. It verifies port ownership for PostgreSQL and Mosquitto, identifies the API and web client, and checks simulator responsiveness over MQTT through the API. New processes run in the background with logs and PID files in `.local`. Loopback port 45173 is reserved during startup. If a port is occupied by an unexpected service, inspect the conflict before retrying. Startup never initializes, migrates or seeds the database. Use `npm.cmd run db:status` to check migrations separately.

Use the existing foreground `npm.cmd run dev` workflow only when the three app processes are stopped and native infrastructure is running. It also watches shared source changes. When using the background launcher, run `npm.cmd run build -w shared` after editing shared contracts. Docker verification is **Not Applicable**. The optional Compose files stay inactive and no Docker installation is needed.

Open [System health](http://127.0.0.1:5173). The local [API](http://127.0.0.1:4000/health) accepts GET requests. In a second terminal run

```powershell
curl.exe -i http://127.0.0.1:4000/health
npm.cmd run build
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
npm.cmd test
npm.cmd run test:db
npm.cmd run test:mqtt
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

For installed Microsoft Edge, skip Chromium installation and set `$env:BROWSER_CHANNEL="msedge"` before running the browser tests. Unit tests require only installed packages.

## Phase 11 isolated audit

Use the commands above from the workspace root. The integration tests require a local PostgreSQL account with CREATEDB. The broker and browser suites require local Mosquitto and mosquitto_passwd executables plus the existing native MQTT setup. Build first. Use `npm.cmd run test:e2e` so the launcher starts the API, simulator and broker on separate ports and serves the built frontend. The test accounts, JWT signing key and database are separate from development. Existing dev services can stay running. Test databases are retained. See [the audit report](TEST_REPORT.md) for coverage and open items.

## Phase 8 automation

Use `npm.cmd start` from the repository root. One simulator serves the local broker. No reseeding is required.

1. Create an enabled temperature sensor (0–50 °C, two seconds) and a fan at the same location. Wait for both to be online and confirm the fan reports OFF.
2. Open [Automation rules](http://127.0.0.1:5173/automation). Choose the fan-on draft. Select your devices, set status to Enabled and save. Drafts start disabled. Edit values, add conditions or actions and choose AND or OR. Each target can appear once.
3. In Simulation Lab use Manual mode to send 35 °C and then 36 °C. The strict greater-than rule matches only the second value. Open History and expand the execution to inspect the MQTT reply. Repeated matching readings should not send more commands.
4. Save the fan-off example for below 30 °C. Send 29 °C to verify the second rule. Use a nonzero reset margin to prevent threshold chatter. Daily windows include their start and exclude their end, including overnight schedules.
5. Other drafts cover motion, five minutes of inactivity, low and high water, and an RFID alarm. Supply your own comma-separated authorized tag IDs without spaces. A scan outside the list triggers the alarm. No physical hardware is required.

History refreshes every four seconds. A blocked action records a failure or skip. Enable a rule only when you intend it to act on the latest fresh input. Deletion archives the rule and keeps its history.

## Phase 7 live monitoring

For local development, [localhost](http://localhost:5173/login) and [127.0.0.1](http://127.0.0.1:5173/login) both support sign-in on the configured web port. Stick with one address across tabs because each host has its own session cookie. If WEB_ORIGIN is set, use that exact origin.

Use `npm.cmd start` and open [the dashboard](http://127.0.0.1:5173/dashboard) on the configured origin for WebSocket authentication.

1. Sign in and create enabled temperature and humidity sensors with a two-second interval. Open the dashboard and wait for **Live** and the first reading. Check that timestamps and charts advance without reloading.
2. Choose a sensor and a period from 15 minutes to 30 days. Enter an end time in local time to inspect a historical window. **Return to live** resumes the rolling chart. Each plot displays up to the newest 180 samples in the chosen period. The header shows the most recent observation, even when viewing past data.
3. Open Simulation lab in a second tab. Send an actuator command or choose Device Failure on one sensor. Check the dashboard state and stale indicator. Restore Normal mode. Open a device row to monitor it individually.
4. Interrupt the browser connection and restore it. The status should progress from Reconnecting to Live, and readings should catch up. For a repeatable interruption run `npm.cmd run test:e2e -- live.spec.ts --workers=1` with the services running and Edge or Chromium configured.

The counters separate online, offline, malfunctioning and never-contacted devices. Malfunctioning means the simulator reported Device Failure. A network outage eventually counts as offline. The activity list combines the latest numeric observation per sensor with recent tag scans, motion transitions and acknowledgements. The graphs require stored MQTT readings. Missing observations stay empty.

## Phase 6 simulation lab

Use `npm.cmd start` from the repository root. One simulator serves the local broker. No reseeding is required.

1. Sign in and create an enabled temperature sensor (0–50 °C, interval 2 seconds) and smart fan (OFF) at the same location. Open [Simulation lab](http://127.0.0.1:5173/simulation). Select each device and use **Start** if stopped. Allow a sync cycle and refresh.
2. Set the sensor to Normal and leave both scenarios at Default. Select the online fan, send ON and check its acknowledgement. Refresh the sensor after 10–20 seconds to see cooling. Try a pump with water level or a lamp with light intensity. Another scenario or location isolates these effects.
3. Apply Manual with 25 on the temperature sensor. Refresh after two heartbeat cycles. For motion enter 0 or 1. For RFID enter a tag like LAB-01. Motion changes emit transitions and manual RFID repeats the tag at each interval.
4. Test Device Failure, then Normal. Try Network Failure with zero delay and loss for a complete outage. Wait up to 15 seconds for offline detection. Recover with Normal, zero delay and loss, and Disconnect unchecked. Stop and restart one device while checking another.

Automatic adds slow cyclic variation. Normal keeps stable targets with small fluctuations. Manual holds a sensor override or lets you command actuators. Emergency drives sensors toward abnormal targets and enforces fan, light and buzzer ON, pump OFF and lock UNLOCKED. Device Failure suspends execution. Network Failure leaves local physics running. Latency, loss and disconnect also work independently in other modes. Change the seed to start a fresh sequence. Identical seeds, configuration, inputs and logical steps reproduce model behavior. Wall-clock times and MQTT IDs remain unique.

## MQTT setup and diagnostics

This laptop is already provisioned. Use `npm.cmd run mqtt:setup` only during initial provisioning or credential rotation with the broker stopped. It uses the native Mosquitto password utility and refreshes the probe credentials.

```powershell
npm.cmd start



```

For the repeatable demonstration run `npm.cmd run test:mqtt` in a second terminal. PostgreSQL needs CREATEDB and the system must have mosquitto on PATH or .local/broker/mosquitto.exe. It creates a fresh test database and separate loopback listener. It validates a test-only temperature sample, a diagnostic command and acknowledgement, and offline/reconnect behavior. Test databases are retained.

To check development connectivity, sign in at /devices and enable publishing on an owned virtual sensor. Wait several seconds and refresh its details. ONLINE requires an MQTT heartbeat. Disable publishing and refresh again after a few seconds. For an enabled device, the authenticated browser console can also run this from its detail page.

```js
const base = "/api/v1" + location.pathname;
const response = await fetch(base + "/ping", {
  method: "POST",
  headers: { "X-Nexus-Request": "1" },
});
const { data } = await response.json();
if (response.ok) console.log(base + "/commands/" + data.id);
```

Open the printed path in the same browser to see the stored acknowledgement. A queued command alone does not establish success. The independent engine publishes readings and events from enabled devices.

## Phase 4 virtual devices

Use `npm.cmd start` for the existing environment. No seed is required.

1. Sign in and open [Device management](http://127.0.0.1:5173/devices). Choose **New device**.
2. Enter a globally unique lowercase key, display name, location and optional group. Select a model and set the interval in seconds. Numeric endpoints must increase. Units follow the selected model.
3. Save and refresh the details page. Connectivity remains unconnected until the first heartbeat. Compare desired and reported state separately.
4. Use **Edit device** to change settings. Return to the list to search and filter by category, model or group. Sort by name, key, location or registration time.
5. Use **Delete device** only on a disposable device. Confirmation archives it and reserves its current key. The application has no restore action.

See [device contracts](docs/CONTRACTS.md) for limits. Browser tests create and archive a uniquely named device in an isolated test workspace. One worker runs by default to keep the inventory stable during count comparisons.

## Management interface

Open [IoT Nexus](http://127.0.0.1:5173/) and select **Open dashboard**. After sign-in the application returns to the protected link you requested. Direct login opens Profile & settings. Use the top navigation to change theme, access the account or sign out. The sidebar collapses on desktop. On phones use the menu button and close with Escape or the close button.

| Route        | Available behavior                                                                        |
| ------------ | ----------------------------------------------------------------------------------------- |
| /            | Landing page and live system health                                                       |
| /dashboard   | Live status, charts, device readings, actuator reports and recent activity                |
| /devices     | Search by name, key or location and filter by type                                        |
| /devices/:id | View, edit and archive devices. Inspect configuration, reported state and sensor channels |
| /simulation  | Device controls, network conditions and reported state                                    |
| /automation  | No-code rules, editable examples and execution history                                    |
| /topology    | Network topology layout                                                                   |
| /alerts      | Alerts layout                                                                             |
| /analytics   | Analytics and reports layout                                                              |
| /activity    | Activity log layout                                                                       |
| /account     | Profile, theme, sessions and device links                                                 |
| /admin       | Credentialed account and registered device totals for administrators                      |

Four planned feature layouts remain unavailable. Dashboard and device monitoring update automatically. Device management still offers manual inventory refresh.

To verify manually, collapse the sidebar, reload, search for dev-probe and open its details. Toggle dark mode, reload again and check the theme. Repeat at mobile width. A standard user should have no Admin panel link. An administrator should see server totals.

## Local accounts

Open [sign in](http://127.0.0.1:5173/login), [register](http://127.0.0.1:5173/register) or [account](http://127.0.0.1:5173/account). Use 127.0.0.1 consistently. New registrations are standard users with no assigned devices.

`npm.cmd run auth:setup` generates missing secrets in the ignored root .env without printing them. It preserves existing values. Open that file privately for DEMO_ADMIN_EMAIL and DEMO_ADMIN_PASSWORD or DEMO_USER_EMAIL and DEMO_USER_PASSWORD. Never share the file. The demo seed requires distinct passwords and addresses under @dev.example.invalid. The administrator sees all devices and counts. The member owns dev-probe. Existing records without password hashes cannot sign in.

The JWT_SECRET must contain 64 random hexadecimal characters. Changing it invalidates existing tokens. SESSION_TTL_SECONDS accepts 60–86400 and defaults to 3600. WEB_ORIGIN defaults to http://127.0.0.1 with WEB_PORT. For production mode, configure an HTTPS origin and TLS termination. Never enable demo seeds on a public deployment.

For a manual check, register using a new email and a 12–128 character password. Confirm the empty device list, refresh, then sign out. Opening /account should redirect to /login. Try both seeded identities. Sign out everywhere revokes all sessions for only the current account. The browser launcher creates its own test accounts.

## Database and API

See the [ER diagram and table dictionary](docs/DATABASE.md) and [request conventions](docs/CONTRACTS.md). Development seeding is separate from startup.

With the API running, use a second terminal.

```powershell
curl.exe -i http://127.0.0.1:4000/health/db
curl.exe -i "http://127.0.0.1:4000/api/v1/devices?kind=SENSOR&limit=10"
curl.exe -i "http://127.0.0.1:4000/api/v1/devices?limit=0"
npm.cmd run typecheck
npm.cmd run test:db
```

Expect HTTP 200 for connectivity and HTTP 401 for both anonymous device requests. After signing in, open the same device paths through port 5173 to see HTTP 200 for the list and 400 for the invalid limit. The database tests require a local PostgreSQL role with CREATEDB. Each run retains a new isolated database.

## Manual checks

1. Look for four Online rows and HTTP 200. The API represents its own availability through the HTTP response. The body covers the database, broker and simulator.
2. Run `npm.cmd start` again. Confirm the same application remains available and no duplicate processes start.
3. Use `npm.cmd run test:mqtt` to test interruption and recovery on an isolated broker.
4. Ctrl+C stops a foreground dev session. Background processes persist after the launcher exits. Check the PID files against the running processes before stopping them. The existing `.\.local\native.ps1 -Stop` helper stops the native infrastructure only.

## Run separately

After `npm.cmd run build`, start each application in a separate terminal with infrastructure running.

```powershell
npm.cmd run start -w backend
npm.cmd run start -w simulator
npm.cmd run preview -w frontend
```

Use `npm.cmd run format` to apply Prettier. Generated clients, compiled output, dependency folders, test output, local tools and actual environment files are ignored by Git.

## Configuration

Keep the root `.env` private. The provisioned native ports are PostgreSQL 5432 and MQTT 1883. API_PORT and WEB_PORT configure the API and frontend. Restart affected services after changing settings.

The sample database password and authenticated MQTT listener are for loopback development only. Traffic uses local TCP without TLS. Do not expose these ports to a network. The native Windows verification environment described in [TEST_REPORT.md](TEST_REPORT.md) is machine-specific and excluded from Git.

See [architecture](ARCHITECTURE.md), [contracts](docs/CONTRACTS.md), [roadmap](PROJECT_PLAN.md), [progress](PROGRESS.md) and [development rules](AGENTS.md).
