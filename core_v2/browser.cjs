const { chromium } = require("playwright-core");
const { spawn } = require("node:child_process");
const assert = require("node:assert/strict");
(async () => {
  const child = spawn(
    "python",
    ["-m", "core_v2.lab", ...process.argv.slice(2)],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  let browser;
  try {
    const url = await new Promise((resolve, reject) => {
      child.stdout.once("data", (data) => resolve(String(data).trim()));
      child.once("exit", () => reject(Error("service exited")));
    });
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
      headless: true,
    });
    const page = await browser.newPage();
    const current = process.env.TC_CURRENT === "1";
    const profile = current ? "0" : "1";
    const endpoint = "/api/admin/core-v2/metrics?window=all&history=" + profile;
    assert.equal(
      (await page.request.get(new URL(endpoint, url).href)).status(),
      403,
    );
    await page.goto(url);
    const data = await page.evaluate(
      async (path) => (await fetch(path)).json(),
      endpoint,
    );
    assert.ok(data.details.length);
    assert.equal(data.metrics.unique.value, data.details.length);
    for (const view of ["Administración", "Ejecutivo"]) {
      const panel = page.locator('[data-core="' + view + '"]');
      if (current) {
        const resp = page.waitForResponse((r) =>
          r.url().endsWith("window=all&history=0"),
        );
        await panel.locator("input").uncheck();
        await resp;
        await panel
          .locator("[data-metric=unique]")
          .filter({ hasText: /[0-9]/ })
          .waitFor();
      }
      for (const key of [
        "unique",
        "current_evidence",
        "enabled_apply",
        "recheck_due",
        "technical_hold",
        "ready_sources",
        "today",
        "portal_valid",
        "review_shortlist",
        "technical_expiry",
        "import_ready",
        "seeds_pending",
        "recent24",
        "recent48",
        "yesterday",
        "failed",
        "unproven",
        "received",
        "visible",
        "pending",
        "clicks",
        "notifications",
        "stage_processed",
        "active_subscribers",
      ]) {
        const el = panel.locator('[data-metric="' + key + '"]');
        assert.equal(
          await el.textContent(),
          data.metrics[key].value == null
            ? "Sin datos"
            : new Intl.NumberFormat("es-CL").format(data.metrics[key].value),
        );
      }
      for (const win of ["24h", "48h", "7d", "30d", "all"]) {
        const resp = page.waitForResponse((r) =>
          r.url().includes("window=" + win + "&history=" + profile),
        );
        await panel.locator("select").first().selectOption(win);
        assert.equal((await (await resp).json()).window, win);
        await panel.locator("[data-metric=unique]").waitFor();
      }
      if (current) {
        console.log(
          view,
          "current cohort",
          data.details.length,
          "5 windows OK",
        );
        continue;
      }
      const live = page.waitForResponse((r) =>
        r.url().includes("window=all&history=0"),
      );
      await panel.locator("input").uncheck();
      assert.equal((await (await live).json()).history, false);
      await panel
        .locator("[data-metric=unique]")
        .filter({ hasText: /^Sin datos$/ })
        .waitFor({ timeout: 5000 });
      await panel.locator("[data-metric=unique]").waitFor();
      assert.equal(
        await panel.locator("[data-metric=unique]").textContent(),
        "Sin datos",
      );
      console.log(
        view,
        "OK",
        data.details.length,
        "cohort, 5 windows, archived data isolated",
      );
    }
  } finally {
    if (browser) await browser.close();
    child.kill();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
