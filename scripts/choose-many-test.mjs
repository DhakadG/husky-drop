// Shift and dragging choose everything between two things, and give back what they leave.
import assert from "node:assert/strict";
import { sweep } from "../public/choose-many-v3.js";

const items = new Map([..."abcdef"].map((k) => [k, k]));
const chosen = new Set(["d"]);
const has = (el) => chosen.has(el);
const go = (move, to) => {
  for (const [el, yes] of move(items, to, has)) yes ? chosen.add(el) : chosen.delete(el);
  return [...chosen].sort().join("");
};

const right = sweep("b", true);
assert.equal(go(right, "b"), "bd", "the first one");
assert.equal(go(right, "f"), "bcdef", "a fast move leaves no gaps");
assert.equal(go(right, "c"), "bcd", "back again: d was chosen before and stays");
assert.equal(go(right, "a"), "abd", "past the start to the other side");
assert.equal(go(sweep("d", false), "a"), "", "and off again");
assert.deepEqual(sweep("x", true)(items, "a", has), [], "a photo that is gone starts nothing");
console.log("choose-many-test: ok");
