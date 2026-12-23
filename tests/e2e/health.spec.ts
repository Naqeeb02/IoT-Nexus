import { test, expect } from "@playwright/test";

test("checks all live dependencies and refreshes", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Online", { exact: true })).toHaveCount(4, {
    timeout: 10000,
  });
  const result = page.waitForResponse("**/health");
  await page.getByRole("button", { name: "Check again" }).click();
  expect((await result).status()).toBe(200);
  await expect(page.getByText("Online", { exact: true })).toHaveCount(4);
});
test("does not infer dependency state when API is unreachable", async ({
  page,
}) => {
  await page.route("**/health", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByText("Unavailable")).toHaveCount(1);
  await expect(page.getByText("Unknown")).toHaveCount(3);
});
