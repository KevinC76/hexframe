import { expect, test, type Page } from "@playwright/test";

const SHOTS = process.env.E2E_SHOTS_DIR ?? "test-results";

function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  return errors;
}

test("two players create, join, draft and start a 3D match", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  const errA = trackErrors(a);
  const errB = trackErrors(b);

  await a.goto("/");
  await a.getByPlaceholder("e.g. Nova").fill("Nova");
  await a.getByRole("radio", { name: process.env.E2E_MAP ?? "Lumen Lake" }).click();
  await a.getByRole("button", { name: "Create room" }).click();
  await a.waitForURL(/\/room\/[A-Z0-9]{6}$/);
  const code = a.url().split("/").pop()!;

  await b.goto("/");
  await b.getByPlaceholder("e.g. Nova").fill("Vega");
  await b.getByPlaceholder("ROOM CODE").fill(code);
  await b.getByRole("button", { name: "Join" }).click();
  await b.waitForURL(new RegExp(`/room/${code}$`));

  await expect(a.getByText(code)).toBeVisible();
  // The joining player sees the creator's map choice.
  await expect(b.getByText(/Battlefield: Lumen Lake|Battlefield: /)).toBeVisible();
  await expect(b.getByRole("radio", { checked: true })).toHaveAccessibleName(process.env.E2E_MAP ?? "Lumen Lake");
  // Match settings: the creator picks size, mode and layout; the joiner sees them read-only.
  const SIZE = process.env.E2E_SIZE ?? "5";
  const MODE = process.env.E2E_MODE ?? "Salvage Run";
  await a.getByRole("button", { name: `${SIZE}v${SIZE}` }).click();
  await a.getByRole("button", { name: new RegExp(MODE) }).click();
  await a.getByRole("button", { name: /Random/ }).click();
  await expect(b.getByText(new RegExp(`Match: ${SIZE}v${SIZE} · ${MODE}`))).toBeVisible();
  await expect(b.getByRole("button", { name: `${SIZE}v${SIZE}` })).toBeDisabled();
  await a.screenshot({ path: `${SHOTS}/1-lobby.png` });

  // Hangar: inspecting a unit shows its 3D model and details; it can then be added to the squad.
  const hangar = a.getByTestId("hangar");
  await hangar.getByRole("button", { name: /^Seraph Array/ }).click();
  await expect(hangar.getByTestId("unit-preview").locator("canvas")).toBeVisible();
  await expect(hangar.getByRole("heading", { name: "Seraph Array" })).toBeVisible();
  await a.getByTestId("add-unit").click();
  await expect(a.getByTestId("squad-slots")).toContainText("Seraph Array");
  await a.waitForTimeout(800);
  await hangar.screenshot({ path: `${SHOTS}/1b-hangar.png` });

  await a.getByRole("button", { name: "Meridian Accord", exact: true }).click();
  // Deck builder: clear, then auto-fill back to a full legal deck.
  const deckBox = a.getByTestId("deck-builder");
  await deckBox.getByRole("button", { name: "Clear" }).click();
  await expect(a.getByTestId("deck-count")).toHaveText("0/9");
  await deckBox.getByRole("button", { name: "Auto-fill" }).click();
  await expect(a.getByTestId("deck-count")).toHaveText("9/9");
  await deckBox.screenshot({ path: `${SHOTS}/1c-deck.png` });
  await a.getByRole("button", { name: "Lock in squad" }).click();
  await b.getByRole("button", { name: "Ashen Dominion", exact: true }).click();
  await b.getByRole("button", { name: "Lock in squad" }).click();

  await expect(a.getByText(`Squad (${SIZE}/${SIZE})`)).toHaveCount(0); // a locked squad hides the builder
  for (const p of [a, b]) {
    await expect(p.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
    await expect(p.getByTestId("mode-badge")).toContainText(`${SIZE}v${SIZE} · ${MODE}`);
    await expect(p.getByTestId("timeline")).toBeVisible();
  }
  await a.waitForTimeout(2500); // let the scene render
  await a.screenshot({ path: `${SHOTS}/2-match-red.png` });
  await b.screenshot({ path: `${SHOTS}/3-match-blue.png` });

  const active = (await a.getByText("Your move").isVisible()) ? a : b;

  // Simplified movement: Advance hexes are highlighted without choosing a mode; one click moves.
  await expect(active.getByTestId("action-dock")).toContainText("teal = Advance");
  const moved = await active.evaluate(() => (window as unknown as { __hexframe: { clickFirstMove(): boolean } }).__hexframe.clickFirstMove());
  expect(moved).toBe(true);
  await expect(active.getByText(/advances/)).toBeVisible();

  // Cards: the hand is a fan; clicking a card opens its detail view.
  const firstCard = active.getByTestId("hand").getByRole("button").first();
  await firstCard.click();
  await expect(active.getByRole("button", { name: /Play card|Choose target|Choose hex/ })).toBeVisible();
  await active.screenshot({ path: `${SHOTS}/3b-card-detail.png` });
  await active.getByRole("button", { name: "Close" }).click();

  // The remaining primary action from the dock.
  await active.getByRole("button", { name: /Energize/ }).click();
  await expect(active.getByText(/Energizes/)).toBeVisible();
  await active.waitForTimeout(800);
  await active.screenshot({ path: `${SHOTS}/4-after-energize.png` });

  // Refresh: the seat is restored from localStorage.
  await b.reload();
  await expect(b.locator("canvas").first()).toBeVisible({ timeout: 20_000 });

  // Minimal HUD: the timeline expands/collapses, the battle log minimises to one line.
  const tl = a.getByTestId("timeline");
  const tlToggle = tl.getByRole("button", { name: /Timeline/ });
  const wasOpen = (await tlToggle.getAttribute("aria-expanded")) === "true";
  await tlToggle.click();
  await expect(tlToggle).toHaveAttribute("aria-expanded", wasOpen ? "false" : "true");
  await a.screenshot({ path: `${SHOTS}/5-timeline-toggled.png` });
  await tlToggle.click();
  const logToggle = a.getByTestId("battle-log").getByRole("button", { name: /Battle log/ });
  await logToggle.click();
  await expect(logToggle).toHaveAttribute("aria-expanded", "false");
  await a.screenshot({ path: `${SHOTS}/6-log-minimised.png` });
  await logToggle.click();

  // Surrender asks for confirmation; cancelling keeps the match going.
  await a.getByRole("button", { name: /Surrender/ }).click();
  await expect(a.getByRole("dialog")).toContainText("Surrender this match?");
  await a.screenshot({ path: `${SHOTS}/7-surrender-confirm.png` });
  await a.getByRole("button", { name: "Keep fighting" }).click();
  await expect(a.getByRole("dialog")).toHaveCount(0);
  await a.getByRole("button", { name: /Surrender/ }).click();
  await a.getByRole("button", { name: "Yes, surrender" }).click();
  for (const p of [a, b]) {
    await expect(p.getByText("BLUE wins", { exact: true }).first()).toBeVisible();
    await expect(p.getByText("RED surrendered.")).toBeVisible();
  }
  await b.screenshot({ path: `${SHOTS}/8-opponent-surrendered.png` });

  expect(errA, errA.join("\n")).toEqual([]);
  expect(errB, errB.join("\n")).toEqual([]);
});
