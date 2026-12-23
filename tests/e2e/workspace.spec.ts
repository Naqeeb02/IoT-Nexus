import { test, expect, type Page } from "@playwright/test";

async function enter(page: Page, role = "USER") {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
  await page
    .getByLabel("Email address")
    .fill(process.env["DEMO_" + role + "_EMAIL"]!);
  await page
    .getByLabel("Password")
    .fill(process.env["DEMO_" + role + "_PASSWORD"]!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByRole("heading", { name: "Devices by type" }),
  ).toBeVisible();
}
async function fits(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
}
async function logout(page: Page) {
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
}
test("desktop navigation, owned inventory, filters, details and planned pages", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enter(page);
  const inventory = await page.request.get("/api/v1/devices?limit=100");
  expect(inventory.ok()).toBe(true);
  const records = await inventory.json();
  if (records.data.length < 100)
    await expect(
      page
        .getByRole("article")
        .filter({ hasText: "Total devices" })
        .locator("p"),
    ).toHaveText(String(records.data.length));
  await expect(page.getByRole("link", { name: "Admin panel" })).toHaveCount(0);
  const sidebar = page.getByRole("navigation", { name: "Workspace" });
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Expand sidebar" }),
  ).toBeVisible();
  await sidebar.getByRole("link", { name: "Device management" }).click();
  await page.getByLabel("Search devices").fill("xxxx-no-device-xxxx");
  await expect(page.getByText("No matching devices")).toBeVisible();
  await page.getByLabel("Search devices").fill("dev-probe");
  await page.getByLabel("Device type").selectOption("SENSOR");
  await page.getByText("[DEV] Temperature probe").click();
  await expect(
    page.getByRole("heading", { name: "Device details" }),
  ).toBeVisible();
  await expect(page.getByText("temperature", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await sidebar.getByRole("link", { name: "Simulation lab" }).click();
  await expect(
    page.getByRole("heading", { name: "Simulation lab", exact: true }),
  ).toBeVisible();
  await fits(page);
  await sidebar.getByRole("link", { name: "Automation rules" }).click();
  await expect(page.getByRole("button", { name: "New rule" })).toBeVisible();
  await fits(page);
  await sidebar.getByRole("link", { name: "Alerts", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Alerts", exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Search alerts")).toBeVisible();
  await fits(page);
  for (const name of [
    "Network topology",
    "Analytics & reports",
    "Activity logs",
  ]) {
    await sidebar.getByRole("link", { name }).click();
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Currently unavailable")).toHaveCount(0);
    await fits(page);
  }
  await page.goto("/admin");
  await expect(page.getByText("Administrator access required")).toBeVisible();
  await logout(page);
});
test("mobile navigation, keyboard dismissal, profile, administration and persistent themes", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await fits(page);
  await enter(page, "ADMIN");
  await fits(page);
  const menu = page.getByRole("button", { name: "Open menu" });
  await menu.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await menu.click();
  await page.getByRole("link", { name: "Admin panel" }).click();
  await expect(page.getByText("Accounts with credentials")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await fits(page);
  await menu.click();
  await page.getByRole("link", { name: "Device management" }).click();
  await expect(page.getByLabel("Search devices")).toBeVisible();
  await fits(page);
  await page.getByText("[DEV] Temperature probe").click();
  await expect(page.getByText("Sensor channels")).toBeVisible();
  await fits(page);
  await page.getByRole("link", { name: "My profile" }).click();
  await expect(page.getByText("Administrator", { exact: true })).toBeVisible();
  await page
    .getByRole("main")
    .getByRole("button", { name: "Switch to light mode" })
    .click();
  await page.reload();
  await expect(page.getByText("Administrator", { exact: true })).toBeVisible();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await fits(page);
  await logout(page);
});
test("tablet data failure, retry and session loss", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await enter(page);
  await fits(page);
  await page.route("**/api/v1/monitor", (route) => route.abort(), {
    times: 1,
  });
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByRole("alert")).toContainText("Could not reach");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(
    page.getByRole("link", { name: /Temperature probe/ }).first(),
  ).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(
    page.getByRole("status").filter({ hasText: "Live" }),
  ).toBeVisible();
  const revoked = await page.request.post("/api/v1/auth/logout", {
    headers: { "X-Nexus-Request": "1" },
  });
  expect(revoked.status()).toBe(204);
  await expect(page).toHaveURL(/\/login$/, { timeout: 12000 });
  await expect(page.getByText(/Session expired/)).toBeVisible();
});
test("small phone landing and authentication forms fit the viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await expect(page.getByText("Online", { exact: true })).toHaveCount(4);
  await fits(page);
  await page.getByRole("link", { name: "Create account" }).click();
  await expect(page.getByLabel("Display name")).toBeVisible();
  await fits(page);
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  await fits(page);
});
