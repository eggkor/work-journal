import { expect, test } from "@playwright/test";

// A fixed, paused clock so Start/Stop produce deterministic hour totals. The
// timer's 36s tick fires while we fast-forward.
test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-06-15T12:00:00") });
  await page.goto("/");
});

test("loads with an empty tracker", async ({ page }) => {
  await expect(page.getByRole("heading", { name: "Work Journal" })).toBeVisible();
  await expect(page.getByText("Worked hours today:")).toContainText("0.00h");
  await expect(page.getByRole("button", { name: "Start" })).toBeVisible();
});

test("Start then Stop records one block and adds to today's total", async ({ page }) => {
  await page.getByRole("button", { name: "Start" }).click();
  await page.clock.fastForward("30:00"); // 30 minutes
  await page.getByRole("button", { name: "Stop" }).click();

  await expect(page.locator("button.interval-block")).toHaveCount(1);
  await expect(page.getByText("Worked hours today:")).toContainText("0.50h");
});

test("a running session keeps counting across a reload", async ({ page }) => {
  await page.getByRole("button", { name: "Start" }).click();
  await page.clock.fastForward("15:00");
  await page.reload();

  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(page.getByText("Worked hours today:")).not.toContainText("0.00h");
});

test("a tagged session shows its tag and appears in the legend", async ({ page }) => {
  await page.getByLabel("Tag for this session").fill("research");
  await page.getByRole("button", { name: "Start" }).click();
  await page.clock.fastForward("20:00");
  await page.getByRole("button", { name: "Stop" }).click();

  await expect(page.locator(".interval-block .interval-tag")).toHaveText("research");
  await expect(page.locator(".tag-legend")).toContainText("research");
});
