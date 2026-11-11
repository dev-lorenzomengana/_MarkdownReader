// Esegui con: node src/find.test.ts
import assert from "node:assert/strict";
import { findSpans } from "./find.ts";

assert.deepEqual(findSpans(["foo ", "bar"], "foo bar"), [[0, 0, 1, 3]], "attraversa i nodi");
assert.deepEqual(findSpans(["Ab", "", "ab"], "AB"), [[0, 0, 0, 2], [2, 0, 2, 2]], "case-insensitive, nodi vuoti saltati");
assert.deepEqual(findSpans(["a", "b", "c"], "abc"), [[0, 0, 2, 1]], "più di due nodi");
assert.deepEqual(findSpans(["xx"], ""), []);

console.log("find ok");
