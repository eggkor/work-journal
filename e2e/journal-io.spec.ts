import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { at, journalFile, readIntervals, seedJournal } from "./helpers";

const fileInput = "input[type=file]";

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date("2026-06-15T12:00:00") });
});

test("exports the journal as a JSON file", async ({ page }) => {
  // handleExport revokes the object URL immediately after clicking the link;
  // neutralise it so the download reliably completes for inspection.
  await page.addInitScript(() => {
    URL.revokeObjectURL = () => {};
  });
  await seedJournal(page, [
    { id: "a", start: at("2026-06-15T09:00:00"), end: at("2026-06-15T10:00:00"), updatedAt: 1 },
    { id: "b", start: at("2026-06-16T09:00:00"), end: at("2026-06-16T10:00:00"), updatedAt: 1 },
  ]);
  await page.goto("/");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export" }).click(),
  ]);
  const content = JSON.parse(readFileSync(await download.path(), "utf8"));

  expect(content.app).toBe("workjournal");
  expect(content.schema).toBe(1);
  expect(content.intervals).toHaveLength(2);
});

test("imports a file and merges it", async ({ page }) => {
  await page.goto("/"); // empty journal

  await page.locator(fileInput).setInputFiles(
    journalFile([
      { id: "imp-1", start: at("2026-06-16T09:00:00"), end: at("2026-06-16T10:00:00"), updatedAt: 1 },
      { id: "imp-2", start: at("2026-06-17T09:00:00"), end: at("2026-06-17T10:00:00"), updatedAt: 1 },
    ]),
  );

  const dialog = page.getByRole("dialog", { name: "Confirm import" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("2");
  await dialog.getByRole("button", { name: "Merge" }).click();

  await expect(page.locator("button.interval-block")).toHaveCount(2);
});

test("replace discards the local journal", async ({ page }) => {
  await seedJournal(page, [
    { id: "local", start: at("2026-06-15T09:00:00"), end: at("2026-06-15T10:00:00"), updatedAt: 1 },
  ]);
  await page.goto("/");
  await expect(page.locator("button.interval-block")).toHaveCount(1);

  await page.locator(fileInput).setInputFiles(
    journalFile([
      { id: "from-file", start: at("2026-06-16T09:00:00"), end: at("2026-06-16T10:00:00"), updatedAt: 1 },
    ]),
  );
  await page.getByRole("dialog").getByRole("button", { name: "Replace" }).click();

  const intervals = await readIntervals(page);
  expect(intervals).toHaveLength(1);
  expect(intervals[0].id).toBe("from-file");
});

test("rejects a malformed file with an error and no dialog", async ({ page }) => {
  await page.goto("/");

  const bad = JSON.stringify({
    app: "workjournal",
    schema: 1,
    exportedAt: 0,
    intervals: [{ start: 100, end: 50 }], // ends before it starts
  });
  await page.locator(fileInput).setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from(bad),
  });

  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
