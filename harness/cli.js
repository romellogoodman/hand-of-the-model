// npm run session -- briefs/first-light.md [--model claude-opus-5-5] [--effort high]
//   [--width 1200] [--height 900] [--seed 42] [--paper "#f3eee4"] [--max-turns 80]

import { parseArgs } from "node:util";
import path from "node:path";
import { runSession } from "./session.js";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    model: { type: "string" },
    effort: { type: "string" },
    width: { type: "string" },
    height: { type: "string" },
    seed: { type: "string" },
    paper: { type: "string" },
    "max-turns": { type: "string" },
    quiet: { type: "boolean", default: false },
  },
});

if (positionals.length !== 1) {
  console.error("usage: npm run session -- <brief.md> [--model ID] [--effort low|medium|high|xhigh|max]");
  console.error("       [--width PX] [--height PX] [--seed N] [--paper COLOR] [--max-turns N]");
  process.exit(2);
}

const num = (v) => (v === undefined ? undefined : Number(v));

function show(e) {
  if (values.quiet) return;
  const clip = (s, n = 400) => (s.length > n ? s.slice(0, n) + "…" : s);
  switch (e.type) {
    case "session": console.log(`session ${e.id} · ${e.model} · ${e.sheet.width}×${e.sheet.height} · seed ${e.sheet.seed}`); break;
    case "thought": console.log(`\x1b[2m… ${clip(e.text)}\x1b[0m`); break;
    case "say": console.log(e.text); break;
    case "note": console.log(`\x1b[33mnote: ${e.text}\x1b[0m`); break;
    case "draw": console.log(e.ok ? `\x1b[36mdraw: ${e.marks} marks, ${e.ms} ms\x1b[0m` : `\x1b[31mdraw failed: ${e.error.split("\n")[0]}\x1b[0m`); break;
    case "look": console.log(`\x1b[35mlook (${e.marks} marks)\x1b[0m`); break;
    case "fallback": console.log(`fallback: ${e.from} → ${e.to}`); break;
    case "end": console.log(`\nend: ${e.reason} · "${e.title}" · ${e.marks} marks · ${e.draws} draws · ${e.looks} looks`); break;
  }
}

const work = await runSession({
  briefPath: path.resolve(positionals[0]),
  model: values.model,
  effort: values.effort,
  width: num(values.width),
  height: num(values.height),
  seed: num(values.seed),
  paper: values.paper,
  maxTurns: num(values["max-turns"]),
  onEvent: show,
});

console.log(`saved ${path.relative(process.cwd(), work.dir)}/final.png`);
