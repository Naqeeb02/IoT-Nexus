import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("build, persist, edit, toggle and archive a rule on a phone", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/automation");
  await page.getByLabel("Email address").fill(process.env.DEMO_USER_EMAIL!);
  await page.getByLabel("Password").fill(process.env.DEMO_USER_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "New rule" })).toBeVisible();
  const headers = { "X-Nexus-Request": "1" };
  const name = "rule-" + randomUUID(),
    ids: string[] = [];
  async function add(type: string) {
    const sensor = type === "temperature";
    const res = await page.request.post("/api/v1/devices", {
      headers,
      data: {
        type,
        name: name + type,
        key: name + type,
        location: name,
        groupName: null,
        intervalSeconds: 2,
        enabled: false,
        desired: sensor ? null : "OFF",
        minimum: sensor ? 0 : null,
        maximum: sensor ? 50 : null,
      },
    });
    expect(res.status()).toBe(201);
    const id = (await res.json()).data.id;
    ids.push(id);
    return id;
  }
  try {
    const temp = await add("temperature"),
      fan = await add("fan");
    await page.reload();
    await page.getByRole("button", { name: /Temperature > 35/ }).click();
    await page.getByLabel("Rule name").fill(name);
    await page.getByLabel(/Sensor ·/).selectOption(temp);
    await expect(page.getByLabel(/Threshold/)).toHaveValue("35");
    await page.getByLabel(/Actuator 1/).selectOption(fan);
    await expect(page.getByLabel("Set state")).toHaveValue("ON");
    await page.getByRole("button", { name: "Add condition" }).click();
    await page.getByRole("button", { name: "Add action" }).click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(376);
    await page.getByRole("button", { name: "Remove action" }).last().click();
    await page.getByRole("button", { name: "Remove condition" }).last().click();
    await page.getByLabel("Schedule").selectOption("daily");
    await page.getByRole("button", { name: "Save rule" }).click();
    const card = page.getByRole("article").filter({ hasText: name });
    await expect(card).toContainText("Disabled");
    await page.reload();
    await card.getByRole("button", { name: "Edit" }).click();
    await page.getByLabel(/Threshold/).fill("51");
    await page.getByRole("button", { name: "Save rule" }).click();
    await expect(page.getByRole("alert")).toContainText("range");
    await page.getByLabel(/Threshold/).fill("37");
    await page.getByRole("button", { name: "Save rule" }).click();
    await expect(card).toContainText("> 37");
    await card.getByRole("button", { name: "Enable" }).click();
    await expect(card).toContainText("Enabled");
    await card.getByRole("button", { name: "Disable" }).click();
    await expect(card).toContainText("Disabled");
    await card.getByRole("button", { name: "Delete" }).click();
    await card.getByRole("button", { name: "Confirm deletion" }).click();
    await expect(
      page.getByRole("heading", { name: "Your rules" }),
    ).toBeVisible();
    await expect(card).toHaveCount(0);
  } finally {
    const rules = await page.request.get("/api/v1/rules");
    if (rules.ok())
      for (const r of (await rules.json()).data)
        if (r.definition.name === name)
          await page.request.delete("/api/v1/rules/" + r.id, { headers });
    for (const id of ids)
      await page.request.delete("/api/v1/devices/" + id, { headers });
  }
});
