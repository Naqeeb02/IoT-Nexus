import { test, expect, type WebSocketRoute } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("real MQTT readings and actuator state update without reload and catch up after interrupted Socket.IO", async ({
  page,
}) => {
  test.setTimeout(95000);
  const key = "live-" + randomUUID();
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/login");
  await page.getByLabel("Email address").fill(process.env.DEMO_USER_EMAIL!);
  await page.getByLabel("Password").fill(process.env.DEMO_USER_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/account$/);
  const headers = { "X-Nexus-Request": "1" };
  const base = "/api/v1/devices";
  const ids: string[] = [];
  async function add(type: string) {
    const actuator = type === "fan";
    const response = await page.request.post(base, {
      headers,
      data: {
        type,
        name: key + type,
        key: key + type,
        location: key,
        groupName: null,
        enabled: true,
        desired: actuator ? "OFF" : null,
        intervalSeconds: 1,
        minimum: actuator ? null : 0,
        maximum: actuator ? null : 100,
      },
    });
    expect(response.ok()).toBeTruthy();
    const id = (await response.json()).data.id;
    ids.push(id);
    return id;
  }
  try {
    const humidity = await add("humidity"),
      fan = await add("fan");
    const configure = async (settings: object) =>
      expect(
        (
          await page.request.post(base + "/" + humidity + "/simulation", {
            headers,
            data: { action: "configure", settings },
          })
        ).ok(),
      ).toBeTruthy();
    await configure({ mode: "Manual", manual: 53 });
    let active: WebSocketRoute | undefined;
    let blocked = false;
    await page.routeWebSocket(
      /\/api\/socket\.io(?!.*feed=alerts)/,
      (socket) => {
        if (blocked) {
          const server = socket.connectToServer();
          server.onMessage(() => {
            void socket.close();
            void server.close();
          });
          return;
        }
        active = socket;
        socket.connectToServer();
      },
    );
    await page.goto("/dashboard");
    const documentStart = await page.evaluate(() => performance.timeOrigin);
    const status = page.getByRole("status").filter({ hasText: "Live" });
    await expect(status).toBeVisible({ timeout: 10000 });
    const row = (id: string) =>
      page
        .locator('a[href="/devices/' + id + '"]')
        .filter({ hasText: /Online|Malfunctioning|Offline|Unconnected/ })
        .first();
    await expect(row(humidity)).toContainText("53 %", { timeout: 15000 });
    await page
      .getByRole("combobox", { name: "Humidity sensor" })
      .selectOption(humidity);
    const chart = page.getByRole("region", { name: "Humidity history" });
    await expect(chart.locator("[data-points]")).toBeVisible({
      timeout: 10000,
    });
    const n = Number(
      await chart.locator("[data-points]").getAttribute("data-points"),
    );
    await expect
      .poll(async () =>
        Number(
          await chart.locator("[data-points]").getAttribute("data-points"),
        ),
      )
      .toBeGreaterThan(n);
    await expect(row(fan)).toContainText("Online");
    expect(
      (
        await page.request.post(base + "/" + fan + "/commands", {
          headers,
          data: { state: "ON" },
        })
      ).ok(),
    ).toBeTruthy();
    await expect(row(fan).getByText("ON", { exact: true })).toBeVisible();
    const overflow = await page.evaluate(() =>
      Array.from(document.querySelectorAll("main *"))
        .filter((x) => x.getBoundingClientRect().right > 376)
        .slice(0, 10)
        .map((x) => [
          x.tagName,
          x.getAttribute("class"),
          x.getBoundingClientRect().right,
        ]),
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      JSON.stringify(overflow),
    ).toBeLessThanOrEqual(376);
    blocked = true;
    await active!.close();
    await expect(page.getByText(/Reconnecting/)).toBeVisible();
    await configure({ mode: "Manual", manual: 67 });
    await expect
      .poll(
        async () =>
          (
            (await (await page.request.get("/api/v1/monitor")).json()).data
              .devices as { id: string; value: number }[]
          ).find((d) => d.id === humidity)?.value,
        { timeout: 16000 },
      )
      .toBe(67);
    await expect(row(humidity)).toContainText("53 %");
    blocked = false;
    await expect(status).toBeVisible({ timeout: 14000 });
    await expect(row(humidity)).toContainText("67 %");
    await expect(chart).toContainText("67 %");
    await configure({ mode: "Device Failure" });
    await expect(row(humidity)).toContainText("Malfunctioning", {
      timeout: 10000,
    });
    await expect(row(humidity)).toContainText("Stale");
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(
      documentStart,
    );
    await chart.getByLabel("End time").fill("2001-01-01T12:00");
    await expect(chart.getByText("No readings in this period.")).toBeVisible();
    await chart.getByRole("button", { name: "Return to live" }).click();
    await expect(chart.locator("[data-points]")).toBeVisible();
    await row(humidity).click();
    await configure({ mode: "Manual", manual: 71 });
    await expect(page.getByText("71 %", { exact: true }).first()).toBeVisible({
      timeout: 14000,
    });
  } finally {
    for (const id of ids)
      await page.request.delete(base + "/" + id, { headers });
  }
});
