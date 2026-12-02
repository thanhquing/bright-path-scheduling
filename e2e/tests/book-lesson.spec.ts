import { expect, test } from "@playwright/test";

test.describe("book a lesson", () => {
  test("refuses a booking that double-books a student and says why", async ({ page }) => {
    await page.goto("/?date=2026-03-07");
    await page.getByRole("button", { name: "Book a lesson" }).click();

    const form = page.getByRole("form", { name: "Book a lesson" });
    await form.getByLabel("Tutor").selectOption({ label: "Pham Duc" });
    await form.getByLabel("Room").selectOption({ label: "R2" });
    await form.getByLabel("Student", { exact: true }).selectOption({ label: "Tran Bao Long" });
    await form.getByLabel("Start time").fill("10:00");
    await form.getByLabel("Duration").selectOption({ label: "60 min" });
    await form.getByRole("button", { name: "Book lesson" }).click();

    const refusal = form.getByRole("alert").filter({ hasText: "Can't book this lesson:" });
    await expect(refusal).toContainText("Tran Bao Long already has a lesson 09:00–10:30");
    // Nothing was booked: the form is still open for Mai to fix.
    await expect(form).toBeVisible();
  });

  test("books a lesson into a free slot and shows it in its room", async ({ page }) => {
    // The database persists between runs, so walk through the Sunday slots until one is free.
    await page.goto("/?date=2026-03-08");
    await page.getByRole("button", { name: "Book a lesson" }).click();

    const form = page.getByRole("form", { name: "Book a lesson" });
    const success = page.getByRole("status").filter({ hasText: /^Booked Le Minh Chau/ });
    const refusal = form.getByRole("alert").filter({ hasText: "Can't book this lesson:" });
    const rooms = ["R4", "R5", "R6"];

    await form.getByLabel("Tutor").selectOption({ label: "Pham Duc" });
    await form.getByLabel("Student", { exact: true }).selectOption({ label: "Le Minh Chau" });
    await form.getByLabel("Duration").selectOption({ label: "60 min" });

    let booked: { room: string; start: string } | undefined;
    for (let attempt = 0; attempt < 10 && !booked; attempt++) {
      const room = rooms[attempt % rooms.length] as string;
      const start = `${String(9 + attempt).padStart(2, "0")}:00`;
      await form.getByLabel("Room").selectOption({ label: room });
      await form.getByLabel("Start time").fill(start);
      await form.getByRole("button", { name: "Book lesson" }).click();

      await expect(success.or(refusal)).toBeVisible();
      if (await success.isVisible()) booked = { room, start };
    }

    expect(booked, "no free Sunday slot found in 10 tries").toBeDefined();
    const { room, start } = booked as { room: string; start: string };
    const end = `${String(Number(start.slice(0, 2)) + 1).padStart(2, "0")}:00`;
    await expect(success).toContainText(`${start}–${end} in ${room}`);
    await expect(form).toBeHidden();

    const roomRegion = page.getByRole("region", { name: room, exact: true });
    await expect(
      roomRegion.getByRole("listitem").filter({ hasText: `${start}–${end}` }),
    ).toContainText("Le Minh Chau");
  });
});
