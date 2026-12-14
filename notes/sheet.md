# The sheet and its tools

This is the guide a model gets at the start of every session. It's also the
reference for people reading the logs.

## The sheet

- One sheet of paper per session. Coordinates are pixels from the top-left
  corner: `(0, 0)` is top-left, `(W, H)` is bottom-right. `W` and `H` are in
  scope in every `draw`.
- Angles are in **degrees**, measured anticlockwise from the x-axis.
- Nothing can be erased. Every `draw` adds to the sheet.
- Each `draw` runs once, top to bottom, as plain JavaScript in p5.js global
  mode with `brush` in scope. p5 functions (`random`, `noise`, `lerp`, `map`,
  `push`, `pop`, `translate`, `rotate`, `color`, …) are available. `random`
  and `noise` are seeded, so a session can be replayed exactly.
- Paint dries between draws: watercolor fills in the same `draw` bleed into
  each other, fills in different `draw`s layer like glazes.
- Your code doesn't carry over: variables and functions defined in one `draw`
  are gone in the next. Define a helper in the same `draw` that uses it.
- Brush state (current brush, fill, hatch, field) carries over between draws
  — set what you need at the top of each `draw` to be sure.
- Code must be synchronous: no `await`, no image brushes, no loading files.
- A `draw` that throws stops at the error. Marks made before the error stay.

## Tools in hand

Built-in brushes (call `brush.scaleBrushes(n)` once, early, to size them for
the sheet — around `3` for a 1200px sheet; confirm by looking):

| brush | what it's like |
|---|---|
| `2H`, `HB`, `2B` | graphite pencils, hard to soft |
| `cpencil` | colored pencil |
| `charcoal` | charcoal stick, broken and grainy |
| `pastel`, `crayon` | dry, waxy; best with `brush.mass()` |
| `pen` | ink pen with pressure |
| `rotring` | technical pen, even line |
| `marker` | felt marker, flat and saturated |
| `spray` | scattered dots |

Vector fields bend strokes: `hand`, `curved`, `zigzag`, `waves`, `seabed`,
`spiral`, `columns`.

## Style (set before drawing)

```js
brush.set("2B", "#2b2622", 1.2);     // brush, color, weight
brush.pick("charcoal");              // change brush, keep color/weight
brush.stroke("#1f4b99");             // change color
brush.strokeWeight(0.8);
brush.noStroke();

brush.fill("#d27a4a", 90);           // watercolor fill for closed shapes, opacity 0–255
brush.fillBleed(0.3, "out", null, 0.5); // strength 0–1, "out"|"in", angle|null, softness 0–1
brush.fillTexture(0.5, 0.4);         // granulation 0–1, edge ring 0–1
brush.noFill();
brush.wash("#f7e4a0", 200);          // flat color, no bleed
brush.noWash();

brush.hatch(6, 45, { rand: 0.1, continuous: false, gradient: 0.3 }); // spacing, angle
brush.hatchStyle("rotring", "#222", 0.8); // brush used for hatching
brush.noHatch();

brush.mass("pastel", "#4b6cb7", { strength: 0.8, precision: 0.5, gradient: 0.3 });
brush.mass("HB", "#2a2a2a", { style: "scribble", length: 60, follow: 0.3 });
brush.noMass();

brush.field("waves");                // strokes follow the field
brush.wiggle(3);                     // a hand-drawn wobble
brush.noField();

brush.clip([x1, y1, x2, y2]);        // strokes and hatches only
brush.noClip();
```

## Marks

Lines and paths take the stroke only:

```js
brush.line(x1, y1, x2, y2);
brush.flowLine(x, y, length, direction);       // follows the active field
brush.spline([[x, y], [x, y, pressure], ...], curvature); // curvature 0–1
brush.arc(x, y, radius, startAngle, endAngle);

brush.beginStroke("curve", x, y);              // a gesture: angle, length, pressure
brush.move(30, 150, 0.6);
brush.move(75, 40, 1.1);
brush.endStroke(-45, 0.8);
```

Shapes take stroke, fill, hatch and mass:

```js
brush.rect(x, y, w, h);                 // or (cx, cy, w, h, "center")
brush.circle(x, y, radius, irregularity); // irregularity 0–1, or true
brush.polygon([[x, y], [x, y], ...]);   // not bent by fields
brush.beginShape(curvature);            // curvature 0–1
brush.vertex(x, y, pressure);
brush.endShape(true);                   // true closes the shape
```

## Your own brushes

```js
brush.add("dry-reed", {
  type: "default",       // "default" | "spray" | "marker" | "custom"
  weight: 2,             // canvas px
  scatter: 0.6,          // sideways wobble
  sharpness: 0.3,        // 0–1, edge softness ("default" only)
  grain: 8,              // texture density; required for "spray"
  opacity: 140,          // 0–255
  spacing: 0.4,          // gap between stamps
  pressure: [1.4, 0.4],  // [start, end] or [start, mid, end] or t => value
  rotate: "natural",     // "none" | "natural" | "random"
});
brush.add("chisel", { type: "marker", weight: 6, opacity: 160, spacing: 0.3,
  pressure: [1, 1], nib: { angle: 30, thickness: 0.2 } });
brush.add("star", { type: "custom", weight: 5, opacity: 40, spacing: 0.6,
  pressure: [0.5, 1.5, 0.5], rotate: "random", markerTip: false,
  tip: (m) => { m.rect(-2, -2, 4, 4); } }); // draw dark shapes within ±50 of (0,0)
brush.set("dry-reed", "#3a2d22", 1);
```

`brush.scaleBrushes()` only scales the brushes that exist when it's called.

## Notes from use

- `fill` is always watercolor, even with a charcoal stroke. For tone in a dry
  medium, use `hatch` or `mass` with that brush instead.
- `fill` without `noStroke()` also draws the outline in the current brush.
- Watercolor `fill` is slow on very large shapes; layer several modest ones.
- Low opacity (40–90) and several layers read better than one opaque fill.
- Hatching and massing use the stroke brush unless `hatchStyle` / `mass` say
  otherwise.
