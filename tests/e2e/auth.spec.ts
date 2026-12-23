import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("localhost supports sign-in, authenticated live updates and logout", async ({
  page,
}) => {
  const origin = "http://localhost:" + process.env.WEB_PORT;
  await page.goto(origin + "/dashboard");
  await page.getByLabel("Email address").fill(process.env.DEMO_USER_EMAIL!);
  await page.getByLabel("Password").fill(process.env.DEMO_USER_PASSWORD!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(origin + "/dashboard");
  await expect(
    page.getByRole("status").filter({ hasText: "Live" }),
  ).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(origin + "/login");
});
test("protects the account, validates registration and rejects incorrect login", async ({
  page,
}) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole("link", { name: "Create account" }).click();
  await page.getByLabel("Display name").fill("Local tester");
  await page.getByLabel("Email address").fill("tester@example.org");
  await page.locator("[name=password]").fill(randomUUID());
  await page.getByLabel("Confirm password").fill(randomUUID());
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert")).toHaveText("Passwords do not match.");
  await page.getByRole("link", { name: "Sign in" }).click();
  await page.getByLabel("Email address").fill("unknown@example.org");
  await page.getByLabel("Password").fill(randomUUID());
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText(
    "Email or password is incorrect.",
  );
});
for (const role of ["USER", "ADMIN"]) {
  test(
    role + " sign-in persists across reload and logout protects the account",
    async ({ page, context }) => {
      const email = process.env["DEMO_" + role + "_EMAIL"];
      const password = process.env["DEMO_" + role + "_PASSWORD"];
      if (!email || !password)
        throw Error("Run npm run auth:setup and npm run db:seed first.");
      await page.goto("/login");
      await page.getByLabel("Email address").fill(email);
      await page.getByLabel("Password").fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(page).toHaveURL(/\/account$/);
      await page.reload();
      await expect(
        page.getByText(role === "ADMIN" ? "Administrator" : "Standard user", {
          exact: true,
        }),
      ).toBeVisible();
      await expect(page.getByText("[DEV] Temperature probe")).toBeVisible();
      if (role === "ADMIN")
        await expect(page.getByText(/devices in total/)).toBeVisible();
      const session = (await context.cookies()).find(
        (c) => c.name === "nexus_session",
      );
      expect(session?.httpOnly).toBe(true);
      expect(session?.sameSite).toBe("Strict");
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await expect(page).toHaveURL(/\/login$/);
      await page.goto("/account");
      await expect(page).toHaveURL(/\/login$/);
    },
  );
}
