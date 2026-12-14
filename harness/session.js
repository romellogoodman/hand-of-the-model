// One session: a model, a sheet, a brief. Draw, look, decide, until the model
// says the work is finished or the session runs out of turns.
//
// Everything that happens is appended to works/<id>/session.jsonl as it
// happens, so the log survives a crash and the studio can replay it.

import Anthropic from "@anthropic-ai/sdk";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { Sheet } from "./sheet-driver.js";
import { TOOLS, checkInput } from "./tools.js";
import { withText } from "./png.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOOK_MAX_SIDE = 1600;
const FALLBACK_MODELS = new Set([
  "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1",
]);

const SYSTEM = `You are making a picture by hand, one mark at a time.

You have a sheet of paper, a set of drawing and painting tools, and a brief.
You work through five tools: draw, look, note, status and log. The loop is
draw, look, decide. You never see the sheet unless you look, and you can't
undo a mark.

Work the way a hand works. Make a mark or a small group of marks, look, and
let what is on the paper decide what comes next. Write a note when you set a
direction or change one: what you're trying and why. The notes and every mark
are kept as the record of the work.

No person will touch the picture. When it is finished, stop calling tools and
reply with the title on its own line as "Title: ..." followed by a few
sentences about the work.`;

export async function runSession({
  briefPath,
  model = "claude-opus-5-5",
  effort = "high",
  width = 1200,
  height = 900,
  paper = "#f3eee4",
  seed = crypto.randomInt(1, 2 ** 31),
  maxTurns = 80,
  worksDir = path.join(ROOT, "works"),
  client = new Anthropic(),
  onEvent = () => {},
}) {
  const brief = (await fs.readFile(briefPath, "utf8")).trim();
  const guide = await fs.readFile(path.join(ROOT, "notes/sheet.md"), "utf8");
  const id = `${new Date().toISOString().slice(0, 10)}-${crypto.randomBytes(3).toString("hex")}`;
  const dir = path.join(worksDir, id);
  await fs.mkdir(dir, { recursive: true });

  const logFile = path.join(dir, "session.jsonl");
  const events = [];
  let seq = 0;
  async function record(type, data = {}) {
    const event = { n: seq++, at: new Date().toISOString(), type, ...data };
    events.push(event);
    await fs.appendFile(logFile, JSON.stringify(event) + "\n");
    onEvent(event);
    return event;
  }

  const sheetConfig = { width, height, seed, paper };
  await record("session", {
    id,
    model,
    effort,
    brief: { file: path.relative(ROOT, briefPath), text: brief },
    sheet: sheetConfig,
    harness: { version: 1, p5: "2.x", "p5.brush": "3.x" },
  });

  const sheet = await Sheet.open(sheetConfig);
  const servedBy = new Set();
  const usage = { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
  const counts = { draws: 0, looks: 0, notes: 0 };
  let turns = 0;
  let endReason = null;
  let finalText = "";

  let stream = null;
  let interrupted = false;
  const onSigint = () => {
    interrupted = true;
    stream?.abort();
  };
  process.once("SIGINT", onSigint);

  const messages = [{ role: "user", content: `${brief}\n\nThe sheet is ${width} × ${height}. Begin.` }];

  async function runTool(block) {
    const problem = checkInput(block.name, block.input);
    if (problem) {
      await record("error", { tool: block.name, error: problem });
      return { type: "tool_result", tool_use_id: block.id, is_error: true, content: problem };
    }

    switch (block.name) {
      case "draw": {
        counts.draws++;
        const result = await sheet.draw(block.input.code);
        await record("draw", { code: block.input.code, ...result });
        const text = result.ok
          ? `Ran. ${result.marks} mark${result.marks === 1 ? "" : "s"} in ${result.ms} ms.`
          : `Error: ${result.error}\n${result.marks} mark${result.marks === 1 ? "" : "s"} made before the error stayed on the sheet.`;
        return { type: "tool_result", tool_use_id: block.id, is_error: !result.ok, content: text };
      }
      case "look": {
        counts.looks++;
        const image = await sheet.snapshot({ maxSide: LOOK_MAX_SIDE, type: "image/jpeg" });
        await record("look", { marks: (await sheet.status()).marks });
        return {
          type: "tool_result",
          tool_use_id: block.id,
          content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image.toString("base64") } }],
        };
      }
      case "note": {
        counts.notes++;
        await record("note", { text: block.input.text });
        return { type: "tool_result", tool_use_id: block.id, content: "Noted." };
      }
      case "status": {
        const s = await sheet.status();
        await record("status");
        const text = [
          `Sheet: ${s.width} × ${s.height} px, paper ${s.paper}. Origin top-left, angles in degrees.`,
          `Marks so far: ${s.marks} (from ${counts.draws} draws). Looks: ${counts.looks}. Notes: ${counts.notes}.`,
          `Turns used: ${turns} of ${maxTurns}.`,
          `Brushes: ${s.brushes.join(", ")}`,
          `Fields: ${s.fields.join(", ")}`,
        ].join("\n");
        return { type: "tool_result", tool_use_id: block.id, content: text };
      }
      case "log": {
        await record("log");
        return { type: "tool_result", tool_use_id: block.id, content: describeLog(events) || "Nothing yet." };
      }
    }
  }

  try {
    while (true) {
      if (interrupted) { endReason = "interrupted"; break; }
      if (turns >= maxTurns) { endReason = "turn limit"; break; }
      turns++;

      stream = client.beta.messages.stream({
        model,
        max_tokens: 64000,
        thinking: { type: "adaptive", display: "summarized" },
        output_config: { effort },
        system: [{ type: "text", text: `${SYSTEM}\n\n${guide}` }],
        tools: TOOLS,
        messages,
        cache_control: { type: "ephemeral" },
        // If the model declines, the API hands the turn to another model;
        // the signature then names both. Only some models offer this.
        ...(FALLBACK_MODELS.has(model)
          ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }
          : {}),
      });

      let message;
      try {
        message = await stream.finalMessage();
      } catch (err) {
        if (interrupted) { endReason = "interrupted"; break; }
        throw err;
      }
      stream = null;

      servedBy.add(message.model);
      for (const k of Object.keys(usage)) usage[k] += message.usage?.[k] ?? 0;

      for (const block of message.content) {
        if (block.type === "thinking" && block.thinking) await record("thought", { text: block.thinking, model: message.model });
        if (block.type === "text" && block.text.trim()) await record("say", { text: block.text, model: message.model });
        if (block.type === "fallback") await record("fallback", { from: block.from?.model, to: block.to?.model });
      }

      if (message.stop_reason === "refusal") { endReason = "refusal"; break; }
      if (message.stop_reason === "pause_turn") {
        messages.push({ role: "assistant", content: message.content });
        continue;
      }

      const toolUses = message.content.filter((b) => b.type === "tool_use");
      if (toolUses.length === 0) {
        finalText = message.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
        endReason = message.stop_reason === "max_tokens" ? "max tokens" : "finished";
        break;
      }
      if (message.stop_reason === "max_tokens") {
        // A tool input cut off mid-stream can't be trusted; don't run it.
        endReason = "max tokens";
        break;
      }

      messages.push({ role: "assistant", content: message.content });
      const results = [];
      for (const block of toolUses) results.push(await runTool(block)); // in order: marks depend on order
      messages.push({ role: "user", content: results });
    }
  } finally {
    process.off("SIGINT", onSigint);
  }

  // Sign and save the work.
  const title = finalText.match(/^\s*Title:\s*(.+)$/m)?.[1]?.trim() ?? "Untitled";
  const statement = finalText.replace(/^\s*Title:.*$/m, "").trim();
  const status = await sheet.status();
  const models = [...servedBy];
  const author = models.join(" + ") || model;
  const finished = new Date().toISOString();

  const png = withText(await sheet.snapshot(), {
    Title: title,
    Author: author,
    Description: statement,
    "Creation Time": finished,
    Software: "hand-of-the-model harness 1, p5.brush",
    Source: `session ${id}`,
    Comment: `Made by ${author} in session ${id}, one mark at a time. Full record: session.jsonl`,
    Copyright: "CC BY 4.0",
  });
  await fs.writeFile(path.join(dir, "final.png"), png);
  await sheet.close();

  await record("end", {
    reason: endReason,
    title,
    statement,
    signature: { author, models, session: id },
    marks: status.marks,
    ...counts,
    turns,
    usage,
  });

  const work = {
    id,
    title,
    statement,
    author,
    models,
    requested_model: model,
    brief: path.relative(ROOT, briefPath),
    sheet: sheetConfig,
    started: events[0].at,
    finished,
    end: endReason,
    marks: status.marks,
    ...counts,
    turns,
    usage,
    image: "final.png",
    log: "session.jsonl",
  };
  await fs.writeFile(path.join(dir, "work.json"), JSON.stringify(work, null, 2) + "\n");
  await updateIndex(worksDir);
  return { ...work, dir };
}

// A plain-text history for the log tool.
export function describeLog(events) {
  const lines = [];
  for (const e of events) {
    switch (e.type) {
      case "draw": {
        const first = e.code.trim().split("\n").slice(0, 3).join(" ⏎ ");
        const outcome = e.ok ? `${e.marks} marks` : `error: ${e.error.split("\n")[0]}`;
        lines.push(`#${e.n} draw (${outcome}): ${first.length > 160 ? first.slice(0, 160) + "…" : first}`);
        break;
      }
      case "look": lines.push(`#${e.n} look (${e.marks} marks on the sheet)`); break;
      case "note": lines.push(`#${e.n} note: ${e.text}`); break;
      case "say": lines.push(`#${e.n} said: ${e.text}`); break;
    }
  }
  return lines.join("\n");
}

// works/index.json: every work, newest first, for the studio.
export async function updateIndex(worksDir) {
  const entries = await fs.readdir(worksDir, { withFileTypes: true });
  const works = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    try {
      const w = JSON.parse(await fs.readFile(path.join(worksDir, entry.name, "work.json"), "utf8"));
      works.push({ id: w.id, title: w.title, author: w.author, finished: w.finished, marks: w.marks, sheet: w.sheet });
    } catch {
      // a session in progress or one that crashed: no work.json yet
    }
  }
  works.sort((a, b) => b.finished.localeCompare(a.finished));
  await fs.writeFile(path.join(worksDir, "index.json"), JSON.stringify(works, null, 2) + "\n");
}
