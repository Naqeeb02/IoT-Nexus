import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import type { RuleInput } from "@nexus/shared";

test("live incidents, inverse classroom actions, analytics downloads, topology and settings", async ({
  page,
}) => {
  test.setTimeout(160000);
  const headers = { "X-Nexus-Request": "1" };
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.name));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 90));
  });
  page.on("response", (r) => {
    if (r.status() >= 400)
      errors.push(r.status() + " " + new URL(r.url()).pathname);
  });
  const registration = await page.request.post("/api/v1/auth/register", {
    headers,
    data: {
      email: randomUUID() + "@example.org",
      displayName: "Reviewer",
      password: randomUUID(),
    },
  });
  expect(registration.status()).toBe(201);
  const lab = "/api/v1/lab/classroom";
  async function action(data: object) {
    expect((await page.request.post(lab, { headers, data })).ok()).toBe(true);
  }
  const get = async (path = lab) =>
    (await (await page.request.get(path)).json()).data;
  await action({ action: "start" });
  const devices: { type: string; id: string }[] = (await get()).devices;
  const set = (type: string, value: number) =>
    action({
      action: "mode",
      mode: "Manual",
      deviceId: devices.find((d) => d.type === type)!.id,
      value,
    });
  const state = async (type: string) =>
    (await get()).devices.find((d: { type: string }) => d.type === type);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const fit = async () =>
    expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      )
      .toBeLessThanOrEqual(1);
  await page.goto("/dashboard");
  await expect
    .poll(async () => (await state("fan")).status, { timeout: 18000 })
    .toBe("Online");
  await set("temperature", 39);
  await expect(
    page.getByRole("link", { name: /[1-9]\d* unread alerts/ }),
  ).toBeVisible({ timeout: 16000 });
  await expect
    .poll(async () => (await state("fan")).command, { timeout: 14000 })
    .toBe("SUCCESS · ON");
  await page.goto("/alerts");
  await page.getByLabel("Search alerts").fill("temperature");
  await page
    .getByRole("button", { name: /Sensor threshold/ })
    .first()
    .click();
  await button("Mark as read").click();
  await expect(button("Mark as read")).toHaveCount(0);
  await button("Acknowledge").click();
  await expect(button("Acknowledge")).toHaveCount(0);
  await expect(button("Resolve incident")).toBeVisible();
  await button("Close details").click();
  await set("temperature", 28);
  await expect
    .poll(async () => (await state("fan")).command, { timeout: 18000 })
    .toBe("SUCCESS · OFF");
  await expect(
    page.getByRole("button", { name: /Sensor threshold.*Resolved/ }),
  ).toBeVisible({ timeout: 10000 });
  const rules: { id: string; definition: RuleInput }[] =
    await get("/api/v1/rules");
  const quiet = rules.find((r) => r.definition.name.includes("quiet minutes"))!;
  expect(quiet.definition.conditions[0].hold).toBe(300);
  quiet.definition.conditions[0].hold = 4;
  expect(
    (
      await page.request.put("/api/v1/rules/" + quiet.id, {
        headers,
        data: quiet.definition,
      })
    ).status(),
  ).toBe(204);
  await set("motion", 1);
  await expect
    .poll(async () => (await state("lamp")).command, { timeout: 16000 })
    .toBe("SUCCESS · ON");
  await set("motion", 0);
  await expect
    .poll(async () => (await state("lamp")).command, { timeout: 22000 })
    .toBe("SUCCESS · OFF");
  const prior = (await get("/api/v1/alerts/summary")).unread;
  for (let i = 0; i < 2; i++) {
    await action({ action: "pause" });
    await expect.poll(async () => (await state("fan")).status).toBe("Paused");
    if (i === 0) await page.waitForTimeout(11000);
    expect((await get("/api/v1/alerts/summary")).unread).toBe(prior);
    await action({ action: "resume" });
    await expect
      .poll(async () => (await state("fan")).status, { timeout: 15000 })
      .toBe("Online");
    await action({ action: "reset" });
  }
  const history = await get(
    "/api/v1/analytics/dashboard?" +
      new URLSearchParams({
        start: new Date(Date.now() - 3600000).toISOString(),
        end: new Date().toISOString(),
        sensor: "temperature",
        scenario: "classroom",
      }),
  );
  expect(history.devices).toHaveLength(1);
  expect(history.devices[0].onlineSec).toBeGreaterThan(1);
  expect(history.devices[0].pausedSec).toBeGreaterThanOrEqual(10);
  expect(history.devices[0].downSec).toBe(0);
  await page.goto("/analytics");
  await expect(page.getByText("Historical sensor comparison")).toBeVisible({
    timeout: 12000,
  });
  await page.locator('[name="sensor"]').selectOption("temperature");
  await page.locator('[name="scenario"]').selectOption("classroom");
  await page.getByLabel("Reporting period").selectOption("1");
  await button("Apply").click();
  await expect(page.getByText("Historical sensor comparison")).toBeVisible();
  await page.getByLabel("Report type").selectOption("readings");
  await button("Preview").click();
  await expect(
    page.getByRole("columnheader", { name: "messageId" }),
  ).toBeVisible();
  for (const format of ["CSV", "PDF"]) {
    const download = page.waitForEvent("download", { timeout: 30000 });
    await button("Download " + format).click();
    const file = await download;
    expect(await file.failure()).toBeNull();
    await file.saveAs(test.info().outputPath(file.suggestedFilename()));
  }
  await button("Reset").click();
  for (const width of [1280, 768, 375, 320]) {
    await page.setViewportSize({ width, height: 820 });
    await expect(page.getByText("Historical sensor comparison")).toBeVisible();
    await fit();
  }
  await page.goto("/topology");
  await button("Zoom in").click();
  await button("Zoom out").click();
  await page.getByLabel("Locate node").selectOption("db");
  await page.getByRole("group", { name: "Network map" }).press("ArrowDown");
  await button("Reset view").click();
  await fit();
  await page.goto("/activity");
  await page.getByLabel("Search activity").fill("Simulation");
  await expect(page.getByText("Simulation paused").first()).toBeVisible();
  await fit();
  await page.goto("/account");
  await page.locator('[name="zone"]').selectOption("Asia/Karachi");
  await page.locator('[name="notify"]').uncheck();
  await Promise.all([
    page.waitForEvent("load"),
    button("Save preferences").click(),
  ]);
  await expect
    .poll(async () => (await get("/api/v1/preferences")).timeZone)
    .toBe("Asia/Karachi");
  await page.reload();
  await expect(page.locator('[name="notify"]')).not.toBeChecked();
  await fit();
  expect(errors).toEqual([]);
});
test("admin manages a separate account and audits activation without exposing passwords", async ({
  page,
}) => {
  const headers = { "X-Nexus-Request": "1" };
  const email = randomUUID() + "@example.org";
  expect(
    (
      await page.request.post("/api/v1/auth/register", {
        headers,
        data: { email, displayName: "Test member", password: randomUUID() },
      })
    ).status(),
  ).toBe(201);
  expect(
    (
      await page.request.post("/api/v1/auth/login", {
        headers,
        data: {
          email: process.env.DEMO_ADMIN_EMAIL,
          password: process.env.DEMO_ADMIN_PASSWORD,
        },
      })
    ).status(),
  ).toBe(200);
  await page.goto("/admin");
  await page.getByLabel("Search users").fill(email);
  page.on("dialog", (dialog) => dialog.accept());
  for (const name of ["Make admin", "Make user", "Deactivate", "Activate"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByText(/Access updated/)).toBeVisible();
  }
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByText("Admin activated account").first()).toBeVisible();
});
