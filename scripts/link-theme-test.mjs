// Whatever colours an owner picks, text and buttons on a link can be read.
import assert from "node:assert/strict";
import { colours, contrast, readable } from "../public/link-theme-v3.js";

assert.deepEqual(colours({ accentColor: "#2f6bff", backgroundColor: "#eaf0f9" }), { scheme: "", values: {} }, "a link without a choice keeps the house colours");
assert.deepEqual(colours({}), { scheme: "", values: {} });
assert.deepEqual(colours({ accentColor: "red;}", backgroundColor: "url(x)" }), { scheme: "", values: {} });

const pages = ["#ffffff", "#000000", "#10243a", "#ffe9c9", "#777777", "#0f0"];
for (const accent of ["#ffb000", "#ffffff", "#000000", "#777", "#e11d48"]) {
  for (const page of pages) {
    const { scheme, values } = colours({ accentColor: accent, backgroundColor: page });
    const paper = values["--color-bg"];
    assert.ok(contrast(scheme === "light" ? "#191816" : "#f3f1ed", paper) >= 9, `text on ${page}`);
    const [light, dark] = values["--color-accent"].match(/#[\da-f]{6}/gi);
    const used = scheme === "light" ? light : dark;
    assert.ok(contrast(used, paper) >= 4.5, `${accent} on ${page}`);
    const [onLight, onDark] = values["--color-accent-text"].match(/#[\da-f]{6}/gi);
    assert.ok(contrast(scheme === "light" ? onLight : onDark, used) >= 4.5, `words on a button of ${used}`);
  }
}
const both = colours({ accentColor: "#ffb000" });
assert.equal(both.scheme, "", "only a colour for buttons: the guest's own light or dark stays");
assert.equal(colours({ backgroundColor: "#10243a" }).values["--color-bg"], "#10243a", "a page that can be read is not touched");
assert.equal(readable("#135861", "#f8f6f2", "#191816"), "#135861", "a colour that can be read is not touched");
console.log("link-theme-test: ok");
