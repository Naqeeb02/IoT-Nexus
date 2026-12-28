import { chromium, expect, request } from "@playwright/test";
import { fork } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import process from "node:process";
const link = process.env.TANK_LINK;
if (!link?.startsWith("https://www.tinkercad.com/things/j26pjWaZqnu"))
  throw Error("Set TANK_LINK to the shared tank.");
const ext = resolve("tinkercad-extension");
const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: true,
  viewport: { width: 1500, height: 1000 },
  args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
});
const proc = fork("tests/lab/server.ts", ["--tank"], {
  execArgv: ["--import", "tsx"],
});
try {
  const origin = await Promise.race([
    once(proc, "message").then(([v]) => String(v)),
    once(proc, "exit").then(() => {
      throw Error("Fixture start failed");
    }),
  ]);
  const page = await ctx.newPage(),
    api = origin + "/api/v1/";
  const post = (path: string, data: object) =>
    page.request.post(api + path, {
      headers: { "X-Nexus-Request": "1" },
      data,
    });
  expect(
    (
      await post("auth/register", {
        email: randomUUID() + "@example.org",
        displayName: "Tank tester",
        password: randomUUID(),
      })
    ).status(),
  ).toBe(201);
  await page.goto(origin + "/simulation");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Smart Water Management").click();
  await button("Start simulation").click();
  await expect(button("Tinkercad")).toBeEnabled({ timeout: 16000 });
  await button("Tinkercad").click();
  const field = page.getByLabel(/Pairing code/);
  await expect(field).toBeVisible();
  const code = await field.inputValue();
  const circuit = await ctx.newPage();
  await circuit.goto(link, { waitUntil: "domcontentloaded", timeout: 45000 });
  await circuit.getByText("Simulate", { exact: true }).first().click();
  await circuit.waitForTimeout(10000);
  const worker = ctx
    .serviceWorkers()
    .find((w) => w.url().endsWith("/worker.js"));
  if (!worker) throw Error("Extension worker missing");
  const popup = await ctx.newPage();
  await popup.goto(new URL("popup.html", worker.url()).href);
  const connect = popup.getByRole("button", { name: "Connect this tab" });
  await popup.locator("#code").fill("short");
  await connect.click();
  await expect(popup.getByRole("status")).toContainText("48 characters");
  await popup.locator("#code").fill(code);
  await connect.click();
  await expect(popup.getByRole("status")).toContainText("original shared tank");
  await circuit.bringToFront();
  await connect.dispatchEvent("click");
  await expect(popup.getByRole("status")).toContainText(
    "Waiting for Tinkercad",
  );
  await popup.close();
  let f;
  for (const frame of circuit.frames())
    if (await frame.getByText("Start Simulation", { exact: true }).count())
      f = frame;
  if (!f) throw Error("Shared circuit unavailable");
  await f.getByText("Start Simulation", { exact: true }).first().click();
  const view = async () =>
    (await (await page.request.get(api + "lab/water")).json()).data;
  const check = async (condition: string, pump: string) => {
    await expect
      .poll(
        async () => {
          const state = await view();
          return [state.tank?.condition, state.tank?.pump];
        },
        { timeout: 18000 },
      )
      .toEqual([condition, pump]);
    await expect(page.getByTestId("pump-art")).toHaveAttribute(
      "data-on",
      String(pump === "ON"),
      { timeout: 10000 },
    );
    await expect(
      page.getByText("Connected", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByTestId("tank-fill")).toBeVisible();
    console.log((await view()).tank);
  };
  await check("LOW", "ON");
  expect((await post("lab/water/target", { level: 101 })).status()).toBe(400);
  expect((await post("lab/water/target", { level: 55 })).status()).toBe(409);
  await expect(page.getByTestId("console")).toContainText("Tinkercad");
  const first = await view();
  const sampleStart = new Date().toISOString();
  const id = first.devices.find((d: { type: string }) => d.type === "pump").id;
  expect(
    (await post("devices/" + id + "/commands", { state: "OFF" })).status(),
  ).toBe(409);
  await circuit.mouse.click(571, 350);
  await circuit.waitForTimeout(900);
  let x = 516;
  for (const [target, condition, pump] of [
    [508, "FULL", "OFF"],
    [483, "MEDIUM", "OFF"],
    [456, "LOW", "ON"],
  ] as const) {
    await circuit.mouse.move(x, 379);
    await circuit.mouse.down();
    await circuit.mouse.move(target, 379, { steps: 25 });
    await circuit.mouse.up();
    x = target;
    await check(condition, pump);
    if (condition !== "MEDIUM")
      await expect
        .poll(async () => (await view()).alerts)
        .toContain(
          condition === "LOW" ? "Tinkercad low water" : "Tinkercad tank full",
        );
  }
  const slider = page.getByRole("slider", { name: "Tinkercad water target" });
  await expect(slider).toBeEnabled({ timeout: 12000 });
  // Use a separate cookie jar while the first user's tank is controllable.
  const other = await request.newContext();
  try {
    const attempt = (path: string, data: object) =>
      other.post(api + path, {
        headers: { "X-Nexus-Request": "1" },
        data,
      });
    expect((await attempt("lab/water/target", { level: 40 })).status()).toBe(
      401,
    );
    expect(
      (
        await attempt("auth/register", {
          email: randomUUID() + "@example.org",
          displayName: "Other tester",
          password: randomUUID(),
        })
      ).status(),
    ).toBe(201);
    expect((await attempt("lab/water/target", { level: 40 })).status()).toBe(
      409,
    );
  } finally {
    await other.dispose();
  }
  for (const [level, condition, pump] of [
    [50, "MEDIUM", "ON"],
    [95, "FULL", "OFF"],
    [50, "MEDIUM", "OFF"],
    [10, "LOW", "ON"],
  ] as const) {
    await slider.focus();
    await slider.press("Home");
    for (let i = 0; i < Math.floor(level / 10); i++)
      await slider.press("PageUp");
    for (let i = 0; i < level % 10; i++) await slider.press("ArrowRight");
    await expect(
      page.getByText(
        new RegExp("Arduino confirmed .* for " + level + "% target"),
      ),
    ).toBeVisible({ timeout: 12000 });
    await check(condition, pump);
    expect(
      Math.abs((await view()).tank.distance - (100 - 0.9 * level)),
    ).toBeLessThanOrEqual(1.5);
  }
  await slider.scrollIntoViewIfNeeded();
  const bounds = await slider.boundingBox();
  if (!bounds) throw Error("Water slider is hidden");
  await page.mouse.click(
    bounds.x + bounds.width - 2,
    bounds.y + bounds.height / 2,
  );
  await expect(
    page.getByText(/Arduino confirmed .* for 100% target/),
  ).toBeVisible({ timeout: 12000 });
  await check("FULL", "OFF");
  const history = async () => {
    const res = await page.request.get(api + "analytics/csv", {
      params: {
        report: "readings",
        start: sampleStart,
        end: new Date().toISOString(),
      },
    });
    expect(res.status()).toBe(200);
    return res.text();
  };
  const rows = await history();
  expect(rows).toContain('"Tinkercad"');
  expect(rows).not.toContain('"Internal"');
  await circuit.reload({ waitUntil: "domcontentloaded" });
  await expect(
    page.getByText("Disconnected", { exact: true }).first(),
  ).toBeVisible({ timeout: 20000 });
  await circuit.getByText("Simulate", { exact: true }).first().click();
  await circuit.waitForTimeout(10000);
  for (const frame of circuit.frames())
    if (await frame.getByText("Start Simulation", { exact: true }).count())
      await frame
        .getByText("Start Simulation", { exact: true })
        .first()
        .click();
  await check("LOW", "ON");
  await circuit.close();
  await expect(
    page.getByText("Disconnected", { exact: true }).first(),
  ).toBeVisible({ timeout: 20000 });
  await button("Internal Simulator").click();
  await expect.poll(async () => (await view()).external).toBe(false);
  expect((await post("lab/water/target", { level: 50 })).status()).toBe(409);
  await expect(page.getByTestId("device-water")).toContainText("Online", {
    timeout: 20000,
  });
  await expect.poll(history, { timeout: 12000 }).toContain('"Internal"');
  expect(await history()).toContain('"Tinkercad"');
  console.log("Live workflow passed");
} finally {
  if (proc.connected) proc.disconnect();
  await ctx.close();
}
