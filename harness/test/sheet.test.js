import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { Sheet } from "../sheet-driver.js";

const hash = (buf) => crypto.createHash("sha1").update(buf).digest("hex");
const config = { width: 300, height: 200, seed: 11, paper: "#f3eee4" };
const draws = [
  `brush.scaleBrushes(1.5); brush.set("charcoal", "#222", 1); brush.field("waves"); brush.rect(20, 20, 200, 120);`,
  `brush.noField(); brush.noStroke(); brush.fill("#36c", 120); brush.circle(200, 120, 50);`,
];

test("the same draws from the same seed make the same sheet", async () => {
  const images = [];
  for (let i = 0; i < 2; i++) {
    const sheet = await Sheet.open(config);
    for (const code of draws) assert.equal((await sheet.draw(code)).ok, true);
    images.push(hash(await sheet.snapshot()));
    await sheet.close();
  }
  assert.equal(images[0], images[1]);
});

test("a draw that hangs is voided and the sheet is rebuilt", async () => {
  const sheet = await Sheet.open({ ...config, drawTimeoutMs: 3000 });
  await sheet.draw(draws[0]);
  const before = hash(await sheet.snapshot());
  const stuck = await sheet.draw(`while (true) {}`);
  assert.equal(stuck.ok, false);
  assert.equal(stuck.voided, true);
  assert.equal(hash(await sheet.snapshot()), before);
  assert.equal((await sheet.draw(draws[1])).ok, true);
  await sheet.close();
});
