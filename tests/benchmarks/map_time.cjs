/* Measure the filtered map's first usable link after entering its URL. */
const {spawn} = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {CDPPage, findChromium, getFreePort, waitForUrl} = require("../browser_verification.cjs");

async function main() {
  const host = process.argv[2];
  const port = await getFreePort();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "framediff-map-time-"));
  const browser = spawn(findChromium(), [
    "--headless", "--no-sandbox", "--disable-dev-shm-usage", `--user-data-dir=${profile}`,
    `--remote-debugging-port=${port}`, "about:blank",
  ], {stdio: "ignore"});
  try {
    const debugging = `http://127.0.0.1:${port}`;
    await waitForUrl(debugging + "/json/version");
    const page = await CDPPage.open(debugging, host + "/#/map?rev=main&flow=flow-0");
    const cold = await page.until(`document.querySelector(".history-group svg a") && performance.now()`);
    const warm = [];
    for (let iteration = 0; iteration < 10; iteration++) {
      const result = await page.eval(`new Promise(resolve => {
        const started = performance.now();
        const flow = "flow-${(iteration + 1) % 10}";
        const observer = new MutationObserver(() => {
          const summary = document.querySelector(".history-group summary");
          if (summary?.textContent.startsWith(flow + " ·") && document.querySelector(".history-group svg a")) {
            observer.disconnect();
            requestAnimationFrame(() => resolve(performance.now() - started));
          }
        });
        observer.observe(document.body, {childList: true, subtree: true});
        location.hash = "/map?rev=main&flow=" + flow;
      })`);
      warm.push(result);
    }
    warm.sort((a, b) => a - b);
    console.log(JSON.stringify({browser: await page.eval("navigator.userAgent"), first_ms: cold,
      warm_p50_ms: warm[4], warm_p95_ms: warm[9], warm_samples: warm.length}));
    page.ws.close();
  } finally {
    browser.kill();
    await new Promise(resolve => browser.once("exit", resolve));
    fs.rmSync(profile, {recursive: true, force: true});
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
