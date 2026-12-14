// Runs a whole session against a real sheet, with a scripted stand-in for the
// API. Nothing is written to works/: the session goes to a temp folder.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runSession } from "../session.js";
import { readText } from "../png.js";

function scriptedClient(turns) {
  const requests = [];
  let i = 0;
  return {
    requests,
    beta: {
      messages: {
        stream(params) {
          requests.push(structuredClone(params));
          const content = turns[i++];
          const stop = content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn";
          return {
            abort() {},
            finalMessage: async () => ({
              model: "scripted",
              stop_reason: stop,
              content,
              usage: { input_tokens: 10, output_tokens: 5 },
            }),
          };
        },
      },
    },
  };
}

const use = (id, name, input = {}) => ({ type: "tool_use", id, name, input });

test("a session draws, looks, notes, recovers from an error and signs the work", async () => {
  const worksDir = await fs.mkdtemp(path.join(os.tmpdir(), "hotm-"));
  const client = scriptedClient([
    [{ type: "thinking", thinking: "Start with a horizon." }, use("a", "note", { text: "A low horizon, then sky." }), use("b", "status")],
    [use("c", "draw", { code: `brush.scaleBrushes(2); brush.set("2B", "#222", 1); brush.line(40, H * 0.7, W - 40, H * 0.68);` })],
    [use("d", "draw", { code: `brush.circle(100, 100, 30); brush.nope();` })],
    [use("e", "look"), use("f", "log")],
    [{ type: "text", text: "Title: Test Horizon\n\nOne line and one circle." }],
  ]);

  const work = await runSession({
    briefPath: path.resolve("briefs/first-light.md"),
    width: 400,
    height: 300,
    seed: 3,
    worksDir,
    client,
  });

  assert.equal(work.end, "finished");
  assert.equal(work.title, "Test Horizon");
  assert.equal(work.draws, 2);
  assert.equal(work.looks, 1);
  assert.equal(work.marks, 2); // the line, and the circle made before the error
  assert.deepEqual(work.models, ["scripted"]);

  // The failed draw is reported to the model as an error.
  const third = client.requests[3].messages.at(-1).content[0];
  assert.equal(third.is_error, true);
  assert.match(third.content, /nope is not a function/);

  // look returns an image; log returns the history.
  const [look, log] = client.requests[4].messages.at(-1).content;
  assert.equal(look.content[0].type, "image");
  assert.match(log.content, /note: A low horizon/);

  // The log is the full record, in order.
  const events = (await fs.readFile(path.join(work.dir, "session.jsonl"), "utf8"))
    .trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(
    events.map((e) => e.type),
    ["session", "thought", "note", "status", "draw", "draw", "look", "log", "say", "end"],
  );

  // The image is signed.
  const meta = readText(await fs.readFile(path.join(work.dir, "final.png")));
  assert.equal(meta.Author, "scripted");
  assert.equal(meta.Title, "Test Horizon");
  assert.match(meta.Source, new RegExp(work.id));

  const index = JSON.parse(await fs.readFile(path.join(worksDir, "index.json"), "utf8"));
  assert.equal(index[0].id, work.id);

  await fs.rm(worksDir, { recursive: true });
});
