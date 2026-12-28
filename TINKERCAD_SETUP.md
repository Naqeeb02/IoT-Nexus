# Tinkercad setup and rehearsal

The native Windows installation used for Phase 11C already has the additional broker identity and ninth migration. On this checkout run `npm.cmd start` from the repository root. Check [bridge health](http://127.0.0.1:41883/health). The default internal simulation does not require an extension.

## Connect the shared circuit

1. In Edge open `edge://extensions` or in Chrome open `chrome://extensions`. Enable developer mode, choose **Load unpacked**, then select the repository's **tinkercad-extension** folder. Review the requested access before accepting. Pin **IoT Nexus · Water tank**.
2. Open the original shared link for circuit `j26pjWaZqnu`. Reload an already open tab. Use the shared simulation view. Choose **Simulate** and **Start Simulation**. Open Code and Serial Monitor if necessary. Keep the Arduino sketch unchanged at 9600 baud.
3. In [Simulation Lab](http://127.0.0.1:5173/simulation) sign in, choose **Smart Water Management** and start or resume the scenario. Choose **Tinkercad**. Copy the private pairing code.
4. With the Tinkercad tab active, open the extension, paste the code and click **Connect this tab**. Keep both views visible. The app should show Connected only after receiving a fresh sample.
5. Select the ultrasonic sensor. Move its round target to about 91 cm, 55 cm and 13 cm. Expect approximately 10%, 50% and 97%. The pump should stay on at 55 cm after LOW and off at 55 cm after FULL. Turning on the motor does not move the target for you.
6. Stop simulation. Check for stale readings and then disconnection. Restart with the same tab. Review the MQTT console, alerts and reading history. Download a readings CSV covering both sources.
7. Choose **Internal Simulator** to restore Nexus control. Disconnect the extension. Use `npm.cmd stop` before shutting down Windows.

## Move the sensor from IoT Nexus

1. After upgrading, run `npm.cmd stop` then `npm.cmd start` so the project broker picks up the target ACL. Reload **IoT Nexus · Water tank** in the browser extension manager, check version 1.1.0 and refresh the original circuit. Pair as above.
2. Arrange the circuit and lab in visible windows. Select the HC-SR04 in the running simulation. Keep its round target visible. Wait a few seconds for **Tinkercad water target** to appear in the lab.
3. Drag the slider and release, or use the arrow keys. Try 10%, 50%, 95%, then 50%. Expect about 91, 55, 14.5 and 55 cm. Check that the pump stays on at the first midpoint and off at the second. The measured value may differ slightly from the request.
4. You can still move the handle in Tinkercad. Arduino controls the pump. If confirmation times out, check the actual reading before retrying. Reselect the sensor, enlarge the circuit view and keep the target unobstructed. An older reader can still supply telemetry without slider control.

## Troubleshooting

- Version 1.0.2 supports **Open and pair the original tank**. Reload the updated extension, enter the private code, expand this option and paste the original Tinkercad share link including its sharecode. Click **Open and pair tank**, then **Simulate** and **Start Simulation** in the new tab. This works from the IoT Nexus tab. Only that new tab is paired. The extension never sends the link to the bridge.

- After updating to 1.0.1, reload the extension from the extensions page and refresh the original shared Tinkercad tab. The popup checks for a responding reader in that tab. A duplicate design has a different identifier. Use the original link and copy the entire 48-character code.

- Bridge unavailable — check the local health link, port 41883, broker and `.local/bridge.log`. A running broker needs a restart to pick up new permissions.
- Waiting or stale — verify that the target is moving and that the Serial Monitor is printing. Keep the tab visible. Reload the shared circuit after loading the extension. Check extension access to Tinkercad and loopback.
- Not configured — use **Pair again** after API restart, expiry or switching tabs. A new code supersedes the previous one. Connection state and telemetry are separate.
- Sensor error — check echo, calibration and wiring. The application cannot infer a level from an absent echo.
- If the shared page changes, inspect the Serial Monitor element before updating the extension. Never enter your IoT Nexus password in the extension.

## Another provisioned checkout

Back up the database first. With the native PostgreSQL instance running and app watchers stopped, run `npm.cmd run db:migrate`. For a checkout with the existing MQTT setup, stop Mosquitto and run `npm.cmd run tank:setup` once to append a dedicated credential, then run `npm.cmd start`. Existing credentials are retained. The setup deliberately refuses to replace an existing tank account.

## Rollback

Switch every paired tank back to Internal Simulator first, disconnect the extension and stop the feature launcher. Keep a fresh database backup. Use `git switch master`, then `npm.cmd start`. The additive columns can stay. Do not reset PostgreSQL or restore over live data. The pre-feature archive contains private data. For recovery extract it into a new directory and start that copy on a different loopback port using PostgreSQL 17. Compare records before considering any replacement. Reverting code alone never reverts database contents.
