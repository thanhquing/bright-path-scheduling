import { expect, test } from "@playwright/test";

const DAY = "/?date=2026-03-06";

test.describe("move a lesson", () => {
  test("moves a lesson after the cut-off and flags the change", async ({ page }) => {
    await page.goto(DAY);

    // Vu Ha My has two lessons on Friday (L018 09:00 R1, L025 17:30 R1); move L018.
    const card = page
      .getByRole("listitem")
      .filter({ has: page.getByText("L018", { exact: true }) });
    // On a fresh database it is at 09:00 in R1; a re-run finds it wherever it was left.
    const r1 = page.getByRole("region", { name: "R1", exact: true });
    const pristine =
      (await r1
        .getByRole("listitem")
        .filter({ hasText: "Vu Ha My" })
        .filter({ hasText: "09:00" })
        .count()) > 0;

    await card.getByRole("button", { name: /^Move Vu Ha My/ }).click();
    const form = card.getByRole("form", { name: "Move lesson" });
    const refusal = form.getByRole("alert").filter({ hasText: "Can't move this lesson:" });
    const success = page.getByRole("status").filter({ hasText: /^Moved Vu Ha My/ });

    // First choice is 14:30 in R3; if that is taken (a previous run), try other afternoon slots.
    const slots = [
      { room: "R3", start: "14:30" },
      ...["R3", "R4"].flatMap((room) =>
        ["14:00", "14:15", "14:45", "15:00", "15:15", "15:30"].map((start) => ({ room, start })),
      ),
    ];
    let moved = false;
    for (const { room, start } of slots) {
      await form.getByLabel("Start time").fill(start);
      await form.getByLabel("Room").selectOption({ label: room });
      await form.getByLabel("Reason").fill("family asked");
      await form.getByRole("button", { name: "Move lesson" }).click();

      await expect(success.or(refusal)).toBeVisible();
      if (await success.isVisible()) {
        moved = true;
        break;
      }
    }

    expect(moved, "no free afternoon slot found").toBe(true);
    const changed = page
      .getByRole("listitem")
      .filter({ has: page.getByText("L018", { exact: true }) });
    await expect(changed).toContainText("Changed after cut-off");
    if (pristine) await expect(changed).toContainText("was 09:00 R1");
    await expect(changed).toContainText("family asked");
  });

  test("refuses a move into a room that is taken and names the room", async ({ page }) => {
    await page.goto(DAY);

    const card = page.getByRole("listitem").filter({ hasText: "Vu Ha My" }).first();
    await card.getByRole("button", { name: /^Move Vu Ha My/ }).click();
    const form = card.getByRole("form", { name: "Move lesson" });
    await form.getByLabel("Start time").fill("16:00");
    await form.getByLabel("Room").selectOption({ label: "R1" });
    await form.getByLabel("Reason").fill("try a busy room");
    await form.getByRole("button", { name: "Move lesson" }).click();

    const refusal = form.getByRole("alert").filter({ hasText: "Can't move this lesson:" });
    await expect(refusal).toContainText("R1 is taken");
    await form.getByRole("button", { name: "Cancel" }).click();
    await expect(form).toBeHidden();
  });
});
