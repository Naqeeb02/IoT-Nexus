import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("member creates, reloads, edits and archives a virtual sensor", async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/devices");
  await page.getByLabel("Email address").fill(process.env.DEMO_USER_EMAIL!);
  await page.getByLabel("Password").fill(process.env.DEMO_USER_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  const key = "qa-" + randomUUID();
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "New device" }).click();
  await dialog.getByLabel("Device name").fill(key);
  await dialog.getByLabel("Device key").fill(key);
  await dialog.getByLabel("Location").fill("QA lab");
  await dialog.getByLabel("Group").fill("QA");
  await dialog.getByLabel("Device model").selectOption("humidity");
  await dialog.getByLabel("Minimum").fill("40");
  await dialog.getByLabel("Maximum").fill("20");
  await dialog.getByRole("button", { name: "Create device" }).click();
  await expect(dialog.getByRole("alert")).toContainText("increasing");
  await dialog.getByLabel("Maximum").fill("80");
  await dialog.getByRole("button", { name: "Create device" }).click();
  await expect(page.getByText("Unconnected")).toBeVisible();
  const url = page.url();
  await page.reload();
  await expect(page.getByText("40 – 80 %")).toBeVisible();
  await page.getByRole("button", { name: "Edit device" }).click();
  await dialog.getByLabel("Publish interval").fill("17");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("17 seconds")).toBeVisible();
  await page.goto("/simulation");
  await page.getByRole("button", { name: "Individual devices" }).click();
  await page.getByLabel("Virtual device").selectOption(url.split("/").pop()!);
  await page
    .getByRole("combobox", { name: "Mode", exact: true })
    .selectOption("Manual");
  await page.getByLabel("Override").fill("61");
  await page.getByRole("button", { name: "Apply settings" }).click();
  await expect(page.getByRole("status")).toContainText("Saved");
  await page.getByRole("button", { name: "start", exact: true }).click();
  await expect
    .poll(
      async () => {
        const response = await page.request.get(
          url.replace("/devices/", "/api/v1/devices/"),
        );
        return (await response.json()).data.state?.attributes?.value;
      },
      { timeout: 18000 },
    )
    .toBe(61);
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(page.getByText("61 %", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
  await page.goto(url);
  await page.getByRole("button", { name: "Delete device" }).click();
  await dialog.getByRole("button", { name: "Confirm deletion" }).click();
  await expect(page).toHaveURL(/\/devices$/);
  expect(
    (
      await page.request.get(url.replace("/devices/", "/api/v1/devices/"))
    ).status(),
  ).toBe(404);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
});
