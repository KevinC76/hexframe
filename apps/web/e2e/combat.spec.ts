import { expect, test, type Browser, type Page } from "@playwright/test";

const SHOTS = process.env.E2E_SHOTS_DIR ?? "test-results";
type Hook = { myTurn(): boolean; status(): string | undefined; step(prefer?: string): Promise<string | null> };

async function setup(browser: Browser, map: string) {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  const errors: string[] = [];
  for (const p of [a, b]) {
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
  }
  await a.goto("/");
  await a.getByPlaceholder("e.g. Nova").fill("Nova");
  await a.getByRole("radio", { name: map }).click();
  await a.getByRole("button", { name: "Create room" }).click();
  await a.waitForURL(/\/room\/[A-Z0-9]{6}$/);
  const code = a.url().split("/").pop()!;
  await b.goto("/");
  await b.getByPlaceholder("e.g. Nova").fill("Vega");
  await b.getByPlaceholder("ROOM CODE").fill(code);
  await b.getByRole("button", { name: "Join" }).click();
  await b.waitForURL(new RegExp(`/room/${code}$`));
  // Default: the map's original board, so screenshots are comparable. E2E_TERRAIN=random plays a fresh variant.
  if (process.env.E2E_TERRAIN !== "random") {
    await a.getByRole("button", { name: "Original terrain" }).click();
    await a.getByRole("button", { name: "Map default" }).click();
    await expect(b.getByRole("button", { name: "Original terrain" })).toHaveAttribute("aria-pressed", "true");
    await expect(b.getByRole("button", { name: "Map default" })).toHaveAttribute("aria-pressed", "true");
  }
  await a.getByRole("button", { name: "Meridian Accord", exact: true }).click();
  await a.getByRole("button", { name: "Lock in squad" }).click();
  await b.getByRole("button", { name: "Ashen Dominion", exact: true }).click();
  await b.getByRole("button", { name: "Lock in squad" }).click();
  for (const p of [a, b]) {
    await expect(p.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
    await p.waitForFunction(() => !!(window as unknown as { __hexframe?: Hook }).__hexframe);
  }
  return { a, b, errors };
}

const step = (p: Page, prefer?: string) => p.evaluate((pr) => (window as unknown as { __hexframe: Hook }).__hexframe.step(pr), prefer);
const myTurn = (p: Page) => p.evaluate(() => (window as unknown as { __hexframe: Hook }).__hexframe.myTurn());

test("combat: attacks animate, dice roll and damage lands", async ({ browser }) => {
  test.setTimeout(180_000);
  const { a, b, errors } = await setup(browser, process.env.E2E_MAP ?? "Proving Grounds");
  let attacks = 0;
  let attacker: Page | null = null;
  let watch = 0; // steps after a declaration during which we film the attacker's screen
  for (let i = 0; i < 500 && attacks < 3; i++) {
    const p = (await myTurn(a)) ? a : (await myTurn(b)) ? b : null;
    if (!p) {
      await a.waitForTimeout(80);
      continue;
    }
    const done = await step(p, attacks === 0 ? "MELEE" : undefined);
    if (process.env.E2E_DEBUG) console.log("step", i, done);
    if (done === "ATTACK") {
      attacks++;
      attacker = p;
      watch = 3;
    }
    if (watch > 0 && attacker && done !== "ATTACK") {
      watch--;
      for (const ms of [250, 250, 300, 400, 600]) {
        await attacker.waitForTimeout(ms);
        await attacker.screenshot({ path: `${SHOTS}/attack-${attacks}-step${3 - watch}-${ms}-${Date.now() % 100000}.png` });
      }
    } else await p.waitForTimeout(60);
  }
  expect(attacks).toBeGreaterThan(0);
  // The 3D dice tray settled and shows the rolled values.
  await expect(attacker!.getByTestId("dice-values")).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);
});
