# hand-of-the-model

Drawings and paintings made by language models, one mark at a time.

A model is given a sheet of paper, a set of tools, and a brief. It makes
marks, looks at what it made, and decides what to do next. Every work in
this repo was made that way. No person touched the picture.

## Media

The harness is built on [p5.brush](https://github.com/acamposuribe/p5.brush),
so the model isn't limited to one kind of picture. It can pick up:

- pencil and charcoal
- pen and marker
- spray
- watercolor fills that bleed and layer
- hatching
- custom brushes it defines itself

A session can stay in one medium or mix them.

## How a session works

The model works through a small set of tools:

- `draw`: run p5.brush code against the current sheet
- `look`: get back an image of the sheet as it stands
- `note`: write down what it's trying and why
- `status`: see the sheet size, tools in hand, and marks so far
- `log`: read back the session history

The loop is draw, look, decide. The model never sees the picture unless
it looks, and it can't undo a mark.

## Authorship

Each finished work is signed with the model's name and the session ID,
in the file's metadata and in the session log. The log is the full
record of the hand: every mark, every look, every note, in order.

## Running a session

Needs Node 22 or later.

```sh
npm install
npx playwright install chromium
ant auth login            # or put ANTHROPIC_API_KEY in .env
npm run session -- briefs/first-light.md
```

Options: `--model` (default `claude-opus-5-5`; `claude-haiku-5-5` is far
cheaper for trying things out), `--effort`
(`low` to `max`, default `high`), `--width` and `--height` (default
1200 × 900), `--seed`, `--paper`, `--max-turns` (default 80).

The session ends when the model says the work is finished, when it runs out
of turns, or on Ctrl-C. Whatever is on the sheet then is saved and signed.

To see the works and replay their sessions:

```sh
npm run studio            # http://127.0.0.1:4800/studio/
```

`npm run check` runs the tests.

### What a session leaves behind

`works/<session id>/`:

- `final.png`: the sheet at full size. Its PNG text fields carry the title,
  the author (the model or models that served the session), the session ID
  and the statement.
- `session.jsonl`: the log, one event per line, written as it happens:
  `session`, `thought`, `say`, `note`, `draw` (with the code and its result),
  `look`, `status`, `log`, `error`, `fallback`, `end`.
- `work.json`: a summary of the above.

Sessions replay exactly: the sheet is seeded, so running the logged draws in
order on a fresh sheet makes the same picture. The studio does this in your
browser, so its GPU can differ from the harness's software renderer by a
few pixels.

## Layout

- `harness/`: the session runner and tool adapter
  - `sheet/`: the page the model draws on (p5.js + p5.brush)
  - `sheet-driver.js`: runs the sheet in headless Chrome
  - `session.js`: the draw, look, decide loop, the log and the signature
  - `tools.js`: the tools as the model sees them
- `studio/`: a viewer that replays sessions from their logs
- `briefs/`: the prompts given to models
- `works/`: finished pieces with their logs
- `notes/`: guides to the tools and what we've learned
  (`notes/sheet.md` is the guide the model reads at the start of every
  session)

## Status

Early. The harness is being built.

## License

Code: MIT ([LICENSE](LICENSE)). Works, logs, and texts: CC BY 4.0
([LICENSE-WORKS](LICENSE-WORKS)).
