import { expect, test } from "@playwright/test";

test.describe("schedule", () => {
  test("shows a day's lessons grouped by room", async ({ page }) => {
    await page.goto("/?date=2026-03-04");
    await expect(page.getByRole("heading", { name: "Wednesday 4 March 2026" })).toBeVisible();

    const r1 = page.getByRole("region", { name: "R1", exact: true });
    const examPair = r1.getByRole("listitem").filter({ hasText: "11:00–12:30" });
    await expect(examPair).toHaveCount(1);
    await expect(examPair).toContainText("Tran Bao Long");
    await expect(examPair).toContainText("Nguyen Thi Ha");
  });

  test("warns about an imported lesson that broke a rule", async ({ page }) => {
    await page.goto("/?date=2026-03-04");

    const r2 = page.getByRole("region", { name: "R2", exact: true });
    const flagged = r2
      .getByRole("listitem")
      .filter({ hasText: "09:00" })
      .filter({ hasText: "Le Minh Chau" });
    await expect(flagged).toContainText("⚠ Imported:");
    await expect(flagged).toContainText("Le Minh Chau already has a lesson");
  });

  test("opens on the pinned today and steps between days", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "Thursday 5 March 2026" })).toBeVisible();
    await expect(page.getByText("Now: Thu 5 Mar 2026, 17:00 (pinned)")).toBeVisible();

    await page.getByRole("link", { name: /Next day/ }).click();

    await expect(page).toHaveURL(/date=2026-03-06/);
    await expect(page.getByRole("heading", { name: "Friday 6 March 2026" })).toBeVisible();
    await expect(page.getByText("Final — changes now show to tutors")).toBeVisible();
  });
});
