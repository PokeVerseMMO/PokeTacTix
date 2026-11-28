// Run against a server with TEST_START_UNITS=pikachu,geodude and PREP_SECONDS=120.
import assert from "node:assert/strict";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "/opt/npm-tools/node_modules/playwright/index.mjs");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium",
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const base = process.env.URL || "http://localhost:8097/";
const wait = (page, condition, arg) => page.waitForFunction(condition, arg, { timeout: 15000 });

try {
  for (const commander of ["Blue", "Misty", "Sabrina"]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((id) => { localStorage.cmd = id; }, commander);
    await page.goto(base);
    await page.locator(".cmd").first().waitFor({ state: "attached" });
    await page.click("#solo");
    await wait(page, (id) => window.__ui?.state?.you.commander === id && __ui.state.you.units.length > 0, commander);

    const medallion = page.locator("#cmdSkill");
    const status = page.locator("[data-command-status]");
    const aim = page.locator("[data-command-aim]");
    const confirm = page.getByRole("button", { name: "Confirm target" });
    const picker = page.getByLabel("Board target");
    await medallion.click();
    assert((await page.locator("[data-command-description]").textContent()).length > 40);

    if (commander === "Sabrina") {
      assert.equal(await status.textContent(), "Round 2 unlock");
      assert(await aim.isDisabled());
    } else {
      assert.equal(await status.textContent(), "Ready");
      await aim.click();
      assert(await confirm.isDisabled());

      if (commander === "Blue") {
        const cell = await page.evaluate(() => __ui.cell({ col: 3, row: 2 }, 0));
        await page.mouse.click(cell.x, cell.y);
        assert.equal(await picker.inputValue(), "3,2");
        assert.deepEqual(await page.evaluate(() => __ui.state.you.cmd.trap), undefined);
        await page.keyboard.press("Escape");
        assert(await confirm.isHidden());
        assert.equal(await status.textContent(), "Ready");
        await medallion.click();
        await aim.click();
        await picker.selectOption("3,2");
        await confirm.click();
        await wait(page, () => __ui.state.you.cmd.trap?.col === 3 && __ui.state.you.cmd.trap.row === 2);
        assert.equal(await status.textContent(), "Trap placed");
        assert(await page.evaluate(() => __scene.marks.has("trap")));
      } else {
        const uid = await page.evaluate(() => __ui.state.you.units[0].uid);
        await picker.selectOption(String(uid));
        assert.equal(await page.evaluate(() => __ui.state.you.cmd.water), undefined);
        await confirm.click();
        await wait(page, (id) => __ui.state.you.cmd.water === id, uid);
        assert.equal(await status.textContent(), "Shield assigned");
        assert(await page.evaluate(() => __scene.marks.has("water")));
      }
    }
    assert.deepEqual(errors, []);
    if (process.env.CMD_SHOTS) await page.screenshot({ path: `${process.env.CMD_SHOTS}/cmd-${commander.toLowerCase()}.png` });
    console.log(`ok: ${commander} inspection and skill state`);
    await page.close();
  }
} finally {
  await browser.close();
}
