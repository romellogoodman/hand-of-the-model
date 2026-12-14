// The sheet: one p5 canvas with p5.brush, driven from outside.
//
// Both the harness (through a headless browser) and the studio (in an iframe)
// load this page and talk to it through window.sheet:
//
//   await sheet.init({ width, height, seed, paper })
//   await sheet.run(code)        -> { ok, error, marks, ms }
//   sheet.snapshot(maxSide, type) -> "data:image/png;base64,..."
//   sheet.status()               -> { width, height, seed, marks, brushes, fields }
//
// A sheet can't be wiped. To go back in time, reload the page and run the
// same draws again from the same seed.

(() => {
  // Calls that put marks on the paper. Each call counts as one mark.
  const MARKS = new Set([
    "line", "flowLine", "endStroke", "spline", "rect", "circle", "arc",
    "endShape", "polygon", "hatchArray", "massArray",
  ]);

  const real = window.brush;
  let marks = 0;

  // The `brush` the model's code sees: the real library, with marks counted.
  const counted = new Proxy(real, {
    get(target, key) {
      const value = target[key];
      if (typeof value === "function" && MARKS.has(key)) {
        return (...args) => {
          marks++;
          return value.apply(target, args);
        };
      }
      return value;
    },
  });

  let config = null;
  let pending = null;

  function runPending() {
    if (!pending) return;
    const job = pending;
    pending = null;
    const before = marks;
    const t0 = performance.now();
    try {
      // The model's code runs in p5 global mode, with `brush` and `sheet`
      // values in scope. Coordinates are pixels from the top-left corner.
      const fn = new Function("brush", "W", "H", job.code);
      push();
      translate(-width / 2, -height / 2);
      fn(counted, width, height);
      pop();
      job.result = { ok: true, marks: marks - before };
    } catch (err) {
      job.result = {
        ok: false,
        error: String(err && err.stack ? err.stack.split("\n").slice(0, 4).join("\n") : err),
        marks: marks - before,
      };
    }
    job.result.ms = Math.round(performance.now() - t0);
  }

  window.sheet = {
    init({ width = 1200, height = 900, seed = 1, paper = "#f3eee4" } = {}) {
      if (config) throw new Error("sheet already initialised");
      config = { width, height, seed, paper };
      return new Promise((resolve) => {
        window.setup = () => {
          pixelDensity(1);
          createCanvas(width, height, WEBGL);
          angleMode(DEGREES);
          randomSeed(seed);
          noiseSeed(seed);
          background(paper);
          noLoop();
          resolve(window.sheet.status());
        };
        window.draw = runPending;
        new p5();
      });
    },

    async run(code) {
      if (!config) throw new Error("sheet not initialised");
      const job = { code, result: null };
      pending = job;
      await redraw();
      if (!job.result) runPending(); // redraw was skipped; run directly
      return job.result;
    },

    snapshot(maxSide = 0, type = "image/png") {
      const src = document.querySelector("canvas");
      const scale = maxSide ? Math.min(1, maxSide / Math.max(src.width, src.height)) : 1;
      if (scale === 1 && type === "image/png") return src.toDataURL(type);
      const out = document.createElement("canvas");
      out.width = Math.round(src.width * scale);
      out.height = Math.round(src.height * scale);
      const ctx = out.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(src, 0, 0, out.width, out.height);
      return out.toDataURL(type, 0.9);
    },

    status() {
      return {
        ...config,
        marks,
        brushes: real.box(),
        fields: real.listFields(),
      };
    },
  };
})();
