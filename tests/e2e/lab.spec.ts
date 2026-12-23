import { test, expect } from "@playwright/test";
import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
test("isolated classroom, home and tank through the real simulator, broker and web client", async ({
  page,
}) => {
  test.setTimeout(210000);
  const server = fork("tests/lab/server.ts", [], {
    execArgv: ["--import", "tsx"],
    silent: true,
  });
  server.stdout?.resume();
  server.stderr?.on("data", (b) => {
    if (!String(b).includes("MQTT Error")) process.stderr.write(b);
  });
  try {
    const origin = await Promise.race([
      once(server, "message").then(([origin]) => String(origin)),
      once(server, "exit").then(() => {
        throw Error("Lab server exited");
      }),
    ]);
    const headers = { "X-Nexus-Request": "1" };
    const registered = await page.request.post(
      origin + "/api/v1/auth/register",
      {
        headers,
        data: {
          email: randomUUID() + "@example.org",
          displayName: "Lab tester",
          password: randomUUID(),
        },
      },
    );
    expect(registered.status()).toBe(201);
    const button = (name: string) =>
      page.getByRole("button", { name, exact: true });
    const device = (name: string) => page.getByTestId("device-" + name);
    const online = async (name: string) =>
      expect(device(name)).toContainText("Online", { timeout: 18000 });
    const art = (name: string) => page.getByTestId(name + "-art");
    const start = async () => {
      await button("Start simulation").click();
      await expect(page.getByTestId("phase")).toHaveText("Running", {
        timeout: 12000,
      });
    };
    const view = async (key: string) =>
      (await (await page.request.get(origin + "/api/v1/lab/" + key)).json())
        .data;
    const fit = async () =>
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
    const slider = async (n: number) => {
      const input = page.getByRole("slider");
      await input.focus();
      await input.press("Home");
      for (let i = 0; i < n; i++) await input.press("ArrowRight");
      await button("Apply manual value").click();
    };
    const on = async (name: string, state = true) =>
      expect(art(name)).toHaveAttribute("data-on", String(state), {
        timeout: 15000,
      });
    await page.goto(origin + "/simulation");
    await start();
    await online("temperature");
    const labAction = async (action: string) =>
      (
        await page.request.post(origin + "/api/v1/lab/classroom", {
          headers,
          data: { action },
        })
      ).status();
    expect(await labAction("resume")).toBe(409);
    await online("fan");
    await fit();
    await slider(39);
    await on("fan");
    await expect(page.getByText(/^Matched/).first()).toBeVisible();
    await expect(page.getByTestId("console")).toContainText("SUCCESS");
    await device("motion").click();
    await button("Detect motion").click();
    await on("lamp");
    await device("light").click();
    await slider(80);
    await expect(device("light")).toContainText("80 lx", { timeout: 12000 });
    await button("Pause").click();
    await expect(device("fan")).toContainText("Paused");
    expect(await labAction("pause")).toBe(409);
    const frozen = (await view("classroom")).devices.find(
      (d: { type: string }) => d.type === "light",
    ).at;
    await expect
      .poll(
        async () =>
          (await view("classroom")).events.some(
            (e: { message: string }) => e.message === "Paused",
          ),
        { timeout: 10000 },
      )
      .toBe(true);
    expect(
      (await view("classroom")).devices.find(
        (d: { type: string }) => d.type === "light",
      ).at,
    ).toBe(frozen);
    await button("Resume").click();
    await online("fan");
    await on("fan");
    await button("Device Failure").click();
    await expect(device("light")).toContainText("Device failure", {
      timeout: 12000,
    });
    const incidents = async (type: string, status: string) =>
      (
        await (
          await page.request.get(
            origin + "/api/v1/alerts?type=" + type + "&status=" + status,
          )
        ).json()
      ).data.items;
    await expect
      .poll(
        async () => (await incidents("MALFUNCTION", "active"))[0]?.severity,
        { timeout: 12000 },
      )
      .toBe("CRITICAL");
    await button("Automatic mode").click();
    await online("light");
    await expect
      .poll(async () => (await incidents("MALFUNCTION", "resolved")).length, {
        timeout: 12000,
      })
      .toBe(1);
    await button("Network Failure").click();
    await expect(device("light")).toContainText("Offline", { timeout: 18000 });
    await expect
      .poll(async () => (await incidents("NETWORK", "active")).length, {
        timeout: 18000,
      })
      .toBe(1);
    await button("Automatic mode").click();
    await online("light");
    await page.setViewportSize({ width: 768, height: 1024 });
    await button("Smart Home").click();
    await start();
    await online("rfid");
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByLabel("RFID card ID").fill("A".repeat(64));
    await fit();
    await button("RESIDENT").click();
    await page.setViewportSize({ width: 768, height: 1024 });
    await fit();
    await button("Scan card").click();
    await expect(art("lock")).toHaveAttribute("data-open", "true", {
      timeout: 15000,
    });
    await button("VISITOR").click();
    await button("Scan card").click();
    await on("alarm");
    await expect
      .poll(async () => (await incidents("RFID", "active"))[0]?.severity, {
        timeout: 12000,
      })
      .toBe("CRITICAL");
    await expect(device("rfid")).toContainText("VISITOR-02");
    await device("motion").click();
    await button("Detect motion").click();
    await on("lamp");
    await device("lock").click();
    await button("LOCKED").click();
    await expect(page.getByTestId("ack")).toContainText("SUCCESS · LOCKED", {
      timeout: 12000,
    });
    await expect(art("lock")).toHaveAttribute("data-open", "false");
    await page.setViewportSize({ width: 375, height: 812 });
    await button("Smart Water Management").click();
    await start();
    await online("water");
    await fit();
    await slider(12);
    await expect(page.getByRole("alert")).toContainText("Low water", {
      timeout: 14000,
    });
    await on("pump");
    await expect(page.getByTestId("tank-fill")).toBeVisible();
    await button("Automatic mode").click();
    await expect
      .poll(
        async () =>
          (await view("water")).devices.find(
            (d: { type: string }) => d.type === "water",
          ).value,
        { timeout: 14000 },
      )
      .toBeGreaterThan(12);
    await slider(98);
    await expect(page.getByRole("alert")).toContainText("Overflow", {
      timeout: 14000,
    });
    await on("pump", false);
    await expect
      .poll(
        async () =>
          (await view("water")).devices.find(
            (d: { type: string }) => d.type === "pump",
          ).command,
        { timeout: 12000 },
      )
      .toBe("SUCCESS · OFF");
    const prior = await view("water");
    await button("Reset").click();
    await button("Confirm reset").click();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await online("water");
    await expect
      .poll(
        async () =>
          (await view("water")).devices.find(
            (d: { type: string }) => d.type === "water",
          ).value,
        { timeout: 12000 },
      )
      .toBeCloseTo(45, 0);
    expect(
      (await view("water")).devices.map((d: { id: string }) => d.id).sort(),
    ).toEqual(prior.devices.map((d: { id: string }) => d.id).sort());
    expect(
      (await view("home")).devices.find(
        (d: { type: string }) => d.type === "buzzer",
      ).value,
    ).toBe("ON");
    expect(
      (await view("classroom")).devices.find(
        (d: { type: string }) => d.type === "fan",
      ).value,
    ).toBe("ON");
    await page.request.post(origin + "/api/v1/auth/register", {
      headers,
      data: {
        email: randomUUID() + "@example.org",
        displayName: "Other account",
        password: randomUUID(),
      },
    });
    expect((await view("water")).devices).toEqual([]);
    expect(
      (
        await page.request.post(origin + "/api/v1/lab/water", {
          headers,
          data: { action: "reset" },
        })
      ).status(),
    ).toBe(409);
  } finally {
    if (server.connected) server.disconnect();
  }
});
