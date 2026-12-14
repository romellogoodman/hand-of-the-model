// Drives a sheet (harness/sheet/) in headless Chrome.
//
// The sheet is the only state that matters, and it can always be rebuilt:
// reload the page and run the same draws from the same seed. That's how the
// driver recovers from a draw that hangs, and how the studio replays a session.

import { chromium } from "playwright";
import { startServer } from "../studio/server.js";

const DRAW_TIMEOUT_MS = 60_000;

export class Sheet {
  static async open({ width, height, seed, paper, drawTimeoutMs = DRAW_TIMEOUT_MS }) {
    const sheet = new Sheet();
    sheet.config = { width, height, seed, paper };
    sheet.drawTimeoutMs = drawTimeoutMs;
    sheet.drawn = []; // code of every draw that finished, in order
    sheet.server = await startServer();
    sheet.browser = await chromium.launch({
      // Software WebGL, so a sheet renders the same on any machine.
      args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    });
    await sheet.#load();
    return sheet;
  }

  async #load() {
    this.page = await this.browser.newPage({
      viewport: { width: this.config.width, height: this.config.height },
    });
    await this.page.goto(`${this.server.url}/harness/sheet/index.html`);
    await this.page.evaluate((c) => window.sheet.init(c), this.config);
  }

  // Run one draw. Resolves to { ok, error?, marks, ms }.
  async draw(code) {
    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ timedOut: true }), this.drawTimeoutMs);
    });
    const result = await Promise.race([
      this.page.evaluate((c) => window.sheet.run(c), code),
      timeout,
    ]);
    clearTimeout(timer);

    if (result.timedOut) {
      // The page is stuck in the model's code. Throw it away and rebuild the
      // sheet from every draw before this one; this draw leaves no marks.
      await this.page.close().catch(() => {});
      await this.#load();
      for (const prior of this.drawn) {
        await this.page.evaluate((c) => window.sheet.run(c), prior);
      }
      return {
        ok: false,
        error: `Stopped after ${this.drawTimeoutMs / 1000}s. This draw left no marks.`,
        marks: 0,
        ms: this.drawTimeoutMs,
        voided: true,
      };
    }

    this.drawn.push(code);
    return result;
  }

  // The sheet as an image. maxSide 0 means full size.
  async snapshot({ maxSide = 0, type = "image/png" } = {}) {
    const url = await this.page.evaluate(
      ([m, t]) => window.sheet.snapshot(m, t),
      [maxSide, type],
    );
    return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
  }

  async status() {
    return this.page.evaluate(() => window.sheet.status());
  }

  async close() {
    await this.browser?.close();
    this.server?.close();
  }
}
