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
  if (process.env.E2E_MAP) await a.getByRole("radio", { name: process.env.E2E_MAP }).click();
  await a.getByRole("button", { name: "Create room" }).click();
  await a.waitForURL(/\/room\/[A-Z0-9]{6}$/);
  const code = a.url().split("/").pop()!;

  await b.goto("/");
  await b.getByPlaceholder("e.g. Nova").fill("Vega");
  await b.getByPlaceholder("ROOM CODE").fill(code);
  await b.getByRole("button", { name: "Join" }).click();
  await b.waitForURL(new RegExp(`/room/${code}$`));

  await expect(a.getByText(code)).toBeVisible();
  await a.screenshot({ path: `${SHOTS}/1-lobby.png` });

  await a.getByRole("button", { name: "Meridian Accord", exact: true }).click();
  await a.getByRole("button", { name: "Lock in squad" }).click();
  await b.getByRole("button", { name: "Ashen Dominion", exact: true }).click();
  await b.getByRole("button", { name: "Lock in squad" }).click();

  for (const p of [a, b]) {
    await expect(p.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
    await expect(p.getByText(/Timeline — Phase 1/)).toBeVisible();
  }
  await a.waitForTimeout(2500); // let the scene render
  await a.screenshot({ path: `${SHOTS}/2-match-red.png` });
  await b.screenshot({ path: `${SHOTS}/3-match-blue.png` });

  // The active player energizes via the HUD.
  const active = (await a.getByText("Your move").isVisible()) ? a : b;
  await active.getByRole("button", { name: /Energize/ }).click();
  await expect(active.getByText(/Energizes/)).toBeVisible();
  await active.waitForTimeout(800);
  await active.screenshot({ path: `${SHOTS}/4-after-energize.png` });

  // Refresh: the seat is restored from localStorage.
  await b.reload();
  await expect(b.locator("canvas").first()).toBeVisible({ timeout: 20_000 });

  expect(errA, errA.join("\n")).toEqual([]);
  expect(errB, errB.join("\n")).toEqual([]);
});
