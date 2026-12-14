// The tools a model works with, as the Claude API sees them, and the checks
// on what the model sends. Nothing here touches the sheet: session.js does.

export const TOOLS = [
  {
    name: "draw",
    description:
      "Run p5.brush code against the sheet. The code runs once, top to bottom, and its marks are permanent. " +
      "You don't get a picture back: use look to see the result. Returns whether the code ran, any error, and how many marks it made.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: {
        code: {
          type: "string",
          description: "Synchronous JavaScript. `brush`, `W`, `H` and the p5 global functions are in scope.",
        },
      },
      required: ["code"],
      additionalProperties: false,
    },
  },
  {
    name: "look",
    description: "Get back an image of the sheet as it stands now. This is the only way to see your work.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "note",
    description:
      "Write down what you're trying and why. Notes go into the session log, which is the record of the work; they don't change the sheet.",
    eager_input_streaming: true,
    input_schema: {
      type: "object",
      properties: { text: { type: "string" } },
      required: ["text"],
      additionalProperties: false,
    },
  },
  {
    name: "status",
    description: "See the sheet size, the brushes and fields in hand, the marks so far, and how many turns are left.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "log",
    description: "Read back the session history: every draw, look and note so far, in order.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
];

// Streamed tool inputs aren't validated by the API, so check them here.
// Returns an error message, or null when the input is usable.
export function checkInput(name, input) {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return "Input must be an object.";
  }
  switch (name) {
    case "draw":
      if (typeof input.code !== "string" || !input.code.trim()) return "`code` must be a non-empty string.";
      return null;
    case "note":
      if (typeof input.text !== "string" || !input.text.trim()) return "`text` must be a non-empty string.";
      return null;
    case "look":
    case "status":
    case "log":
      return null;
    default:
      return `There's no tool called ${name}.`;
  }
}
