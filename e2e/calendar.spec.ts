import { expect, test } from "@playwright/test";

import { at, readIntervals, seedJournal } from "./helpers";

// 2026-06-15 is a Monday, so a session that day sits in the default week view.
const session = {
  id: "s1",
  start: at("2026-06-15T09:00:00"),
  end: at("2026-06-15T11:00:00"),
  tag: "design",
  updatedAt: at("2026-06-15T11:00:00"),
};

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-06-15T12:00:00") });
});

test("navigates between weeks", async ({ page }) => {
  await seedJournal(page, [session]);
  await page.goto("/");

  const block = page.locator("button.interval-block");
  await expect(block).toHaveCount(1);

  await page.getByRole("button", { name: "Previous week" }).click();
  await expect(block).toHaveCount(0);

  await page.getByRole("button", { name: "Today" }).click();
  await expect(block).toHaveCount(1);
});

test("retags a session from the calendar", async ({ page }) => {
  await seedJournal(page, [session]);
  await page.goto("/");

  await page.locator("button.interval-block").click();
  const editor = page.locator(".tag-editor");
  await editor.getByLabel("Tag for this session").fill("review");
  await editor.getByRole("button", { name: "Save" }).click();

  await expect(page.locator(".interval-block .interval-tag")).toHaveText("review");
  await expect(page.locator(".tag-legend")).toContainText("review");
});

test("edits a session's end time", async ({ page }) => {
  await seedJournal(page, [session]);
  await page.goto("/");

  await page.locator("button.interval-block").click();
  const editor = page.locator(".tag-editor");
  await editor.getByLabel("End time").fill("2026-06-15T13:00");
  await editor.getByRole("button", { name: "Save" }).click();

  // The whole interval moved from 2h to 4h. Assert the (auto-waiting) total
  // first, then poll localStorage so the persist effect has flushed.
  await expect(page.getByText("Worked hours today:")).toContainText("4.00h");
  await expect
    .poll(async () => (await readIntervals(page))[0].end)
    .toBe(at("2026-06-15T13:00"));
});
