// Write text metadata into a PNG: one tEXt chunk per key, placed after IHDR.
// Standard keys: Title, Author, Description, Copyright, Creation Time,
// Software, Source, Comment.

import zlib from "node:zlib";

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

// tEXt is Latin-1. Characters outside it are replaced so the chunk stays valid.
function latin1(s) {
  return String(s).replace(/[^\x20-\x7e\xa0-\xff\n]/g, "?");
}

export function withText(png, fields) {
  if (!png.subarray(0, 8).equals(SIGNATURE)) throw new Error("not a PNG");
  const ihdrEnd = 8 + 8 + png.readUInt32BE(8) + 4;
  const chunks = Object.entries(fields)
    .filter(([, v]) => v != null && v !== "")
    .map(([k, v]) => chunk("tEXt", Buffer.from(`${latin1(k)}\0${latin1(v)}`, "latin1")));
  return Buffer.concat([png.subarray(0, ihdrEnd), ...chunks, png.subarray(ihdrEnd)]);
}

export function readText(png) {
  const out = {};
  let at = 8;
  while (at < png.length) {
    const len = png.readUInt32BE(at);
    const type = png.toString("latin1", at + 4, at + 8);
    if (type === "tEXt") {
      const data = png.toString("latin1", at + 8, at + 8 + len);
      const nul = data.indexOf("\0");
      out[data.slice(0, nul)] = data.slice(nul + 1);
    }
    if (type === "IEND") break;
    at += 12 + len;
  }
  return out;
}
