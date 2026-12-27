import { test } from "node:test";
import assert from "node:assert/strict";
import { isRedrawn, onlyImageLink, pastedNames } from "./paste.ts";

const got = (text: Record<string, string>, files: { type: string }[] = []) => onlyImageLink({ files, text: (t) => text[t] ?? "" });

test("only the link of an image is said, not any text and not an image that came with its link", () => {
  assert.ok(got({ "text/plain": " https://example.org/a/harbour.JPG?w=400 " }));
  assert.ok(got({ "text/uri-list": "# a comment\r\nhttps://example.org/x.png" }));
  assert.ok(got({ "text/html": '<meta charset="utf-8"><!--StartFragment--><img src="https://example.org/x"><!--EndFragment-->' }));
  assert.ok(!got({ "text/plain": "https://example.org/about" }));
  assert.ok(!got({ "text/plain": "the harbour, see https://example.org/x.png" }));
  assert.ok(!got({ "text/html": '<p>Notes <img src="x.png"> and more</p>' }));
  assert.ok(!got({ "text/uri-list": "https://example.org/x.png" }, [{ type: "image/png" }]));
});

test("pasted images get the next free numbers", () => {
  assert.deepEqual(pastedNames([], 2), ["Pasted image 1", "Pasted image 2"]);
  assert.deepEqual(pastedNames(["Pasted image 4", "Harbour", "Pasted image"], 1), ["Pasted image 5"]);
});

test("what the server cannot store as it is", () => {
  assert.deepEqual(["image/gif", "image/avif", "image/png", "image/jpeg", "image/heic"].map(isRedrawn), [true, true, false, false, false]);
});
