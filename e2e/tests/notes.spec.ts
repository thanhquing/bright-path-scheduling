import { expect, test } from "@playwright/test";

test.describe("notes", () => {
  test("creates a note, sees it in the list, then deletes it", async ({ page }) => {
    // Unique title so the spec is safe to run against a database that already has data.
    const title = `E2E note ${Date.now()}`;

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Your notes" })).toBeVisible();

    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Body (optional)").fill("Created by Playwright");
    await page.getByRole("button", { name: "Add note" }).click();

    const item = page.getByRole("listitem").filter({ hasText: title });
    await expect(item).toBeVisible();
    await expect(item).toContainText("Created by Playwright");

    await page.getByRole("button", { name: `Delete note: ${title}` }).click();
    await expect(page.getByText(title)).toHaveCount(0);
  });

  test("shows a validation error for an empty title", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("button", { name: "Add note" }).click();

    await expect(page.getByText("Title is required")).toBeVisible();
  });
});
