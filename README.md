# IoT Nexus

Monitor and automate virtual devices on a Windows laptop. React, Tailwind and Recharts display data from a TypeScript API built with Express, Prisma, PostgreSQL and Socket.IO. An independent Node.js simulator exchanges real MQTT messages through Eclipse Mosquitto. The internal scenarios require no hardware or paid services.

## Start the provisioned laptop

In PowerShell at the repository root run `npm.cmd start`. Open [IoT Nexus](http://127.0.0.1:5173/) and [sign in](http://127.0.0.1:5173/login) or [register](http://127.0.0.1:5173/register). Use the same hostname across tabs to keep the session cookie. If configured, use the exact WEB_ORIGIN. Run `npm.cmd stop` to shut down launcher-owned processes.

The launcher reuses recognized services and checks PostgreSQL (5432), MQTT (1883), API (4000), simulator and Vite (5173). Port 45173 guards startup. The optional tank bridge uses 41883. Check [health](http://127.0.0.1:4000/health) for database, MQTT and simulator availability. Inspect the relevant `.local/*.log` and port owner on failure. Avoid a second Vite or simulator process. Startup never migrates or seeds.

## Prepare a new checkout

1. Use native Windows x64 with Node.js and npm (cleanup used Node 26 and npm 11). Run `npm.cmd ci` to install the locked workspaces, generate Prisma and build shared types. Docker is optional and inactive. WSL is unnecessary.
2. The single-command launcher expects machine-local infrastructure outside Git. Provision PostgreSQL 17 binaries under `.local/node_modules/@embedded-postgres/windows-x64/native/bin` and Mosquitto with its DLLs and password utility under `.local/broker`. For a new installation only, initialize an **empty** cluster at `.local/data` with password authentication, start it on loopback and create a dedicated role and database. Never initialize over an existing cluster.
3. Copy `.env.example` to `.env` only if absent. Set matching PostgreSQL parameters and DATABASE_URL. Keep local TCP services on loopback. Run `npm.cmd run auth:setup` for missing secrets. On first provisioning with Mosquitto stopped, run `npm.cmd run mqtt:setup`. For optional external water input follow [Tinkercad setup](#tinkercad-setup).
4. With PostgreSQL up and application watchers stopped, check `npm.cmd run db:status`. Back up existing data before any upgrade. Apply reviewed migrations with `npm.cmd run db:migrate` and `npm.cmd run prepare`. This revision expects nine migrations. For a new disposable demonstration database only, `npm.cmd run db:seed` creates development fixtures. Never reset or reseed an existing installation.
5. Start the application as above. For foreground development with infrastructure already running and background app processes stopped, `npm.cmd run dev` watches shared, backend, simulator and frontend code. Stop it with Ctrl+C.

## Local accounts

Open [sign in](http://127.0.0.1:5173/login), [register](http://127.0.0.1:5173/register) or [account](http://127.0.0.1:5173/account). Use 127.0.0.1 consistently. New registrations are standard users with no assigned devices.

`npm.cmd run auth:setup` generates missing secrets in the ignored root .env without printing them. It preserves existing values. Open that file privately for DEMO_ADMIN_EMAIL and DEMO_ADMIN_PASSWORD or DEMO_USER_EMAIL and DEMO_USER_PASSWORD. Never share the file. The demo seed requires distinct passwords and addresses under @dev.example.invalid. The administrator sees all devices and counts. The member owns dev-probe. Existing records without password hashes cannot sign in.

The JWT_SECRET must contain 64 random hexadecimal characters. Changing it invalidates existing tokens. SESSION_TTL_SECONDS accepts 60–86400 and defaults to 3600. WEB_ORIGIN defaults to http://127.0.0.1 with WEB_PORT. For production mode, configure an HTTPS origin and TLS termination. Never enable demo seeds on a public deployment.

## Demonstration

Sign in and open **Simulation lab** at `/simulation`. Choose a scenario and press **Start simulation** once. Wait for Online. Select a device in the scene or its card. Compare its reported value with the MQTT console and the automation panel.

- In Smart Classroom apply 39 °C, then detect motion. Expect the fan and lamp to activate. Return temperature to Automatic to see cooling.
- In Smart Home scan RESIDENT-01, then VISITOR-02. Expect the lock to open and the buzzer to activate. Trigger motion for entry lighting.
- In Smart Water Management apply 12%, return to Automatic, then apply 98%. Expect a low alert, pump activation and rising water followed by pump shutdown and an overflow warning.

Manual overrides hold readings. Device Failure stops device work. Network Failure interrupts delivery until the offline timeout. Use Automatic mode to recover. Pause suspends the selected room and Resume continues it. Switching tabs leaves other rooms running. Reset restores device defaults and clears active water alerts while preserving history, rule edits and other rooms.

- **Devices and dashboard** — create an enabled sensor with a unique key. Watch for an MQTT heartbeat and fresh chart points. Compare reported state with desired configuration. Archiving reserves the key.
- **Automation** — select a draft, choose your sensor and actuator, enable and save. Check execution history for an acknowledgement. A queued command alone cannot confirm success.
- **Topology and activity** — follow logical connections and inspect the event history. Profile settings control theme, notifications and time zone. Administrators can manage users and inspect service health.

The Alerts page and bell show incidents for your own devices. Opening details leaves the notification unread until you mark it read. Acknowledging keeps the incident open. Manual resolution requires a reason. A continuing threshold or connectivity issue must clear before it can raise another incident.

Open Analytics & reports and apply a time window. Custom inputs use the computer clock. Charts and activity use the saved time zone. Tables and downloads use UTC. Report previews are paginated. Download CSV for all matching records or PDF for a summary with up to 25 selected detail rows. PDF uses the existing Playwright package and local Microsoft Edge. No browser installation command is needed on the provisioned laptop.

Analytics is owner-scoped even for administrators. Database sessions use UTC. Legacy timestamps may reflect earlier session offsets.

## Tinkercad setup

1. On a new installation with MQTT configured, stop Mosquitto and run `npm.cmd run tank:setup` once. Skip this step if the tank account already exists. Run `npm.cmd start` and check [bridge health](http://127.0.0.1:41883/health).
2. In Edge or Chrome, enable developer mode in Extensions and load the unpacked `tinkercad-extension` folder. Reload the extension after updates. Open the original shared circuit, start the simulation and open the Serial Monitor.
3. In **Simulation Lab**, start **Smart Water Management** and choose **Tinkercad**. Copy the private pairing code. With the circuit tab active, open the extension, paste the code and choose **Connect this tab**.
4. Select the ultrasonic sensor and leave its round target visible. Move **Tinkercad water target** in the lab and wait for the measured distance. Arduino controls the pump. To return to the built-in simulation, select **Internal Simulator** and disconnect the extension.

## Isolated verification

Use a separate checkout with a local PostgreSQL role that can create databases, a private test environment, and native Mosquitto tools. The integration fixtures create and retain new databases. Build before browser testing. Use the isolated launcher for Playwright and keep development inventory out of tests.

```powershell
npm.cmd run build
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run format:check
npm.cmd test
npm.cmd run test:db
npm.cmd run test:mqtt
$env:BROWSER_CHANNEL = "msedge"
npm.cmd run test:e2e
```

For the separate live check, free port 41883, supply the private original circuit link through TANK_LINK and provide the Playwright Chromium binary. Run `npm.cmd run test:tank` against isolated services only. Keep links, pairing codes, profiles and logs private.
