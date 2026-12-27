import assert from "node:assert/strict";
import { test } from "node:test";
import { readFountain } from "./fountain.ts";
import { scriptError } from "./script.ts";

const SAMPLE = `Title:
    _**The Quay**_
Credit: written by
Author: A. Writer
Draft date: 1 May 2026
Colour: blue

/* An old beginning. */

FADE IN:

# Act one

= Anna waits for the boat.

EXT. QUAY - DAWN #1A#

Rain. ANNA (30) stands at the *edge*. [[Check the tide.]]
She turns.

@McAnna
Where is it?
(quietly)
It said six.

BEN (O.S.) ^
Seven!

.MONTAGE

!SCREAMS EVERYWHERE

>THE END<

> Smash cut

===

~Sing it

CUT TO:

INNEN. HALLE – TAG

Leer.
`;
test("every kind of Fountain element is read, and what has no place is counted", () => {
  const r = readFountain(SAMPLE);
  assert.deepEqual(r.title, { title: "The Quay", credit: "written by", author: "A. Writer", draft: "1 May 2026" });
  assert.deepEqual(r.elements.map((e) => `${e.type}: ${e.text}`), [
    "note: Colour: blue", "note: An old beginning.", "transition: FADE IN:", "section: Act one", "synopsis: Anna waits for the boat.", "scene: EXT. QUAY - DAWN",
    "action: Rain. ANNA (30) stands at the edge.", "note: Check the tide.", "action: She turns.", "character: McAnna", "dialogue: Where is it?", "parenthetical: (quietly)", "dialogue: It said six.",
    "character: BEN (O.S.)", "dialogue: Seven!", "scene: MONTAGE", "action: SCREAMS EVERYWHERE", "action: THE END", "transition: Smash cut", "action: Sing it", "transition: CUT TO:", "scene: INNEN. HALLE – TAG", "action: Leer.",
  ]);
  assert.equal(r.elements.find((e) => e.type === "scene")!.number, "1A");
  assert.deepEqual(r.changed, { boneyard: 1, emphasis: 2, title: 1, dual: 1, centred: 1, pages: 1, lyrics: 1 });
  assert.equal(scriptError({ title: r.title, elements: r.elements }, []), null);
});

test("a plain text broken at a fixed width is put together again", () => {
  const r = readFountain("12   INT. HALL - DAY   12\n\nA long line of action that goes on until the edge\nof the page.\nShort.\nAnother.\n\n     ANNA\n     I have been waiting\n     for hours.\n");
  assert.deepEqual(r.elements.map((e) => `${e.type}: ${e.text}`), ["scene: INT. HALL - DAY", "action: A long line of action that goes on until the edge of the page.", "action: Short.", "action: Another.", "character: ANNA", "dialogue: I have been waiting for hours."]);
  assert.equal(r.elements[0].number, "12");
});

test("a pasted block has no title page; nothing at all is no element", () => {
  assert.deepEqual(readFountain("Note: buy milk\n\nMore", { pasted: true }).elements.map((e) => e.type), ["action", "action"]);
  assert.deepEqual(readFountain(" \n\n").elements, []);
  assert.deepEqual(readFountain("FADE IN:\n\nINT. A - DAY\n").elements.map((e) => e.type), ["transition", "scene"]);
});
