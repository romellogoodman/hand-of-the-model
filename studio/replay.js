// Replays a session from its log: the same draws, in order, from the same seed,
// on a fresh sheet. Going backwards rebuilds the sheet up to that point.

const id = new URLSearchParams(location.search).get("id");
const $ = (s) => document.getElementById(s);

const text = await (await fetch(`/works/${encodeURIComponent(id)}/session.jsonl`)).text();
const log = text.trim().split("\n").map((line) => JSON.parse(line));
const session = log.find((e) => e.type === "session");
const end = log.find((e) => e.type === "end");

const SHOWN = new Set(["thought", "say", "note", "draw", "look", "error", "fallback", "end"]);
const steps = log.filter((e) => SHOWN.has(e.type));

// ---- header and about ----
document.title = `${end?.title ?? id} · hand-of-the-model`;
$("title").textContent = end
  ? `${end.title} — ${end.signature.author}, session ${id}`
  : `Session ${id} (unfinished)`;

const about = $("about");
const brief = document.createElement("p");
brief.className = "brief";
brief.textContent = session.brief.text;
const facts = document.createElement("p");
facts.textContent = [
  `${session.sheet.width} × ${session.sheet.height}`,
  `seed ${session.sheet.seed}`,
  end ? `${end.marks} marks · ${end.draws} draws · ${end.looks} looks` : null,
  end ? `ended: ${end.reason}` : null,
].filter(Boolean).join(" · ");
const h = document.createElement("h2");
h.textContent = "Brief";
about.append(h, brief, facts);

// ---- the record ----
const LABELS = {
  thought: "thinking", say: "said", note: "note", draw: "draw",
  look: "looked", error: "error", fallback: "fallback", end: "end",
};
const items = steps.map((e, i) => {
  const li = document.createElement("li");
  li.className = `event ${e.type}${e.type === "draw" && !e.ok ? " error" : ""}`;
  const kind = document.createElement("div");
  kind.className = "kind";
  let label = LABELS[e.type];
  const marks = (n) => `${n} mark${n === 1 ? "" : "s"}`;
  if (e.type === "draw") label += e.ok ? ` · ${marks(e.marks)}` : e.voided ? " · voided" : " · error";
  if (e.type === "look") label += ` · ${marks(e.marks)} on the sheet`;
  if (e.type === "end") label += ` · ${e.reason}`;
  kind.textContent = label;
  li.append(kind);

  const body =
    e.type === "thought" || e.type === "say" || e.type === "note" ? e.text
    : e.type === "error" ? e.error
    : e.type === "fallback" ? `${e.from} declined; ${e.to} continued`
    : e.type === "end" ? `${e.title}\n\n${e.statement}`
    : e.type === "draw" && !e.ok ? e.error.split("\n")[0]
    : null;
  if (body) {
    const p = document.createElement("p");
    p.className = "text";
    p.textContent = body;
    li.append(p);
  }
  if (e.type === "draw") {
    const pre = document.createElement("pre");
    pre.textContent = e.code;
    li.append(pre);
  }
  li.addEventListener("click", () => seek(i + 1));
  return li;
});
$("events").append(...items);

// ---- the sheet ----
const frame = $("frame");
let iframe = null;
let sheetAt = 0; // number of steps whose draws are on the current sheet

async function freshSheet() {
  iframe?.remove();
  iframe = document.createElement("iframe");
  iframe.width = session.sheet.width;
  iframe.height = session.sheet.height;
  iframe.title = "The sheet";
  frame.append(iframe);
  fit();
  await new Promise((resolve) => {
    iframe.addEventListener("load", resolve, { once: true });
    iframe.src = "/harness/sheet/index.html";
  });
  await iframe.contentWindow.sheet.init(session.sheet);
  sheetAt = 0;
}

function fit() {
  if (!iframe) return;
  const pad = 40;
  const s = Math.min(
    (frame.clientWidth - pad) / session.sheet.width,
    (frame.clientHeight - pad) / session.sheet.height,
    1,
  );
  iframe.style.transform = `scale(${s})`;
  iframe.style.left = `${(frame.clientWidth - session.sheet.width * s) / 2}px`;
  iframe.style.top = `${(frame.clientHeight - session.sheet.height * s) / 2}px`;
}
addEventListener("resize", fit);

async function applyUpTo(target) {
  if (target < sheetAt) await freshSheet();
  for (let i = sheetAt; i < target; i++) {
    const e = steps[i];
    // A voided draw was thrown away during the session; it left no marks.
    if (e.type === "draw" && !e.voided) await iframe.contentWindow.sheet.run(e.code);
  }
  sheetAt = target;
}

// ---- position and controls ----
let pos = 0;
let queue = Promise.resolve();
const scrub = $("scrub");
scrub.max = steps.length;

function render() {
  items.forEach((li, i) => {
    li.classList.toggle("done", i < pos);
    li.classList.toggle("current", i === pos - 1);
  });
  items[pos - 1]?.scrollIntoView({ block: "nearest" });
  scrub.value = pos;
  $("pos").textContent = `${pos} / ${steps.length}`;
  $("back").disabled = pos === 0;
  $("next").disabled = pos === steps.length;
  frame.classList.toggle("looking", steps[pos - 1]?.type === "look");
}

function seek(target) {
  target = Math.max(0, Math.min(steps.length, target));
  queue = queue.then(async () => {
    await applyUpTo(target);
    pos = target;
    render();
  });
  return queue;
}

let playing = false;
async function play() {
  playing = true;
  $("play").textContent = "Pause";
  if (pos === steps.length) await seek(0);
  while (playing && pos < steps.length) {
    await seek(pos + 1);
    await new Promise((r) => setTimeout(r, Number($("speed").value)));
  }
  pause();
}
function pause() {
  playing = false;
  $("play").textContent = "Play";
}

$("play").addEventListener("click", () => (playing ? pause() : play()));
$("next").addEventListener("click", () => { pause(); seek(pos + 1); });
$("back").addEventListener("click", () => { pause(); seek(pos - 1); });
scrub.addEventListener("change", () => { pause(); seek(Number(scrub.value)); });
addEventListener("keydown", (e) => {
  if (e.target.closest("input, select, textarea")) return;
  if (e.key === " ") { e.preventDefault(); playing ? pause() : play(); }
  if (e.key === "ArrowRight") { pause(); seek(pos + 1); }
  if (e.key === "ArrowLeft") { pause(); seek(pos - 1); }
});

await freshSheet();
render();
