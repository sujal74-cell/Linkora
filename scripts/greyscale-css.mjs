#!/usr/bin/env node
// Converts every colour literal in a stylesheet to its luminance-equivalent grey,
// preserving alpha, so legacy layers can never put hue on screen. Idempotent:
// greys stay grey. Only declaration blocks (innermost {...}) are touched, so id
// selectors such as #stars or #toTop are never mistaken for hex colours.
//
// Usage: node scripts/greyscale-css.mjs assets/css/styles.css
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/greyscale-css.mjs <file.css>');
  process.exit(1);
}

// Rec. 709 luma — the same weights CSS filter: grayscale() uses.
const luma = (r, g, b) => Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
const hex2 = n => n.toString(16).padStart(2, '0').toUpperCase();
let changed = 0;

function greyHex(match, digits) {
  const full = digits.length <= 4 ? [...digits].map(c => c + c).join('') : digits;
  const r = parseInt(full.slice(0, 2), 16), g = parseInt(full.slice(2, 4), 16), b = parseInt(full.slice(4, 6), 16);
  const alpha = full.length === 8 ? full.slice(6, 8).toUpperCase() : '';
  const y = hex2(luma(r, g, b));
  const out = '#' + y + y + y + alpha;
  if (out.toUpperCase() !== ('#' + full).toUpperCase()) changed += 1;
  return out;
}

function greyBlock(body) {
  return body
    .replace(/#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b/g, greyHex)
    .replace(/%23([0-9a-fA-F]{6})/g, (m, digits) => '%23' + greyHex(m, digits).slice(1))
    .replace(/rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[,/]\s*([\d.]+%?))?\s*\)/g, (m, r, g, b, a) => {
      const y = luma(+r, +g, +b);
      if (!(+r === y && +g === y && +b === y)) changed += 1;
      return a === undefined ? `rgb(${y},${y},${y})` : `rgba(${y},${y},${y},${a})`;
    });
}

const source = readFileSync(file, 'utf8');
const output = source.replace(/\{([^{}]*)\}/g, (m, body) => '{' + greyBlock(body) + '}');
writeFileSync(file, output);
console.log(`${file}: ${changed} colour literal(s) converted to grey`);
