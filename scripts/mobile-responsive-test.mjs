import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const htmlPaths = ["landing", "drop", "share", "privacy", "terms", "admin", "library", "state", "unsubscribe"].map((name) => `public/${name}-v3.html`);
const [css, shareJs, ...pages] = await Promise.all([
  read("public/style.css"),
  Promise.all(["share", "share-viewer", "share-viewer-state", "share-viewer-assets", "share-viewer-video", "share-viewer-panels", "share-viewer-info", "share-viewer-strip", "share-select", "share-preview"].map((n) => read(`public/${n}.js`))).then((parts) => parts.join("\n").replace(/\bvs\./g, "")),
  ...htmlPaths.map(read),
]);
const shareHtml = pages[htmlPaths.indexOf("public/share-v3.html")];

for (const [index, page] of pages.entries()) {
  assert.match(
    page,
    /<meta[^>]+name="viewport"[^>]+width=device-width/,
    `${htmlPaths[index]} must keep mobile viewport semantics`,
  );
  assert.doesNotMatch(
    page,
    /user-scalable\s*=\s*no/i,
    `${htmlPaths[index]} must keep browser zoom enabled`,
  );
}

assert.match(css, /--mobile-gutter:\s*12px/);
assert.match(
  css,
  /--mobile-safe-left:\s*max\(var\(--mobile-gutter\), env\(safe-area-inset-left\)\)/,
);
assert.match(
  css,
  /--mobile-safe-right:\s*max\(var\(--mobile-gutter\), env\(safe-area-inset-right\)\)/,
);
assert.match(css, /--mobile-safe-bottom:\s*max\(12px, env\(safe-area-inset-bottom\)\)/);
assert.match(css, /--mobile-control:\s*44px/);
assert.match(css, /--mobile-vh:\s*100dvh/);
assert.match(css, /@media \(max-width: 640px\)/);
assert.match(css, /@media \(max-height: 500px\) and \(orientation: landscape\)/);
assert.doesNotMatch(
  css,
  /(?:^|})\s*body\s*\{[^}]*touch-action:\s*none/im,
  "document scrolling must not be disabled globally",
);

assert.match(
  css,
  /\.drop-v3\s*\{[^}]*width:\s*100%[^}]*padding-inline-start:\s*var\(--mobile-safe-left\)/,
  "the uploader shell uses phone-safe full-width geometry",
);

assert.match(
  shareJs,
  /import\s+\{\s*createSmartHeaderState\s*\}\s+from\s+"\.\/share-smart-header\.js";/,
  "the share gallery imports its DOM-free smart-header state",
);
assert.equal(
  (shareJs.match(/\binstallSmartGalleryHeader\(\);/g) || []).length,
  1,
  "the smart gallery header is installed once after navigation",
);
assert.match(
  shareJs,
  /let smartGalleryHeaderInstalled\s*=\s*false;/,
  "the smart gallery header keeps a module-scope installation guard",
);
assert.match(
  shareJs,
  /function installSmartGalleryHeader\(\)\s*\{\s*if \(smartGalleryHeaderInstalled\) return;\s*const toolbar\s*=\s*document\.querySelector\(BAR\);\s*if \(!toolbar\) return;\s*smartGalleryHeaderInstalled\s*=\s*true;/,
  "the smart gallery header becomes installed only after its toolbar exists",
);
assert.match(
  shareJs,
  /window\.addEventListener\("scroll",\s*schedule,\s*\{\s*passive:\s*true\s*\}\)/,
  "the smart toolbar uses one passive window scroll listener",
);
assert.match(
  shareJs,
  /if\s*\(frame\)\s*return;[\s\S]*frame\s*=\s*requestAnimationFrame\(refresh\)/,
  "scroll work is coalesced into one animation frame",
);
assert.match(
  shareJs,
  /parseFloat\(getComputedStyle\(toolbar\)\.top\)[\s\S]*toolbar\.getBoundingClientRect\(\)\.top\s*<=\s*top\s*\+\s*1/,
  "sticky state is measured against the toolbar's computed top inset",
);
assert.match(
  shareJs,
  /document\.body\.classList\.contains\("gallery-tools-open"\)[\s\S]*toolbar\.contains\(document\.activeElement\)/,
  "open gallery tools and toolbar focus lock the smart header visible",
);
assert.match(
  shareJs,
  /toolbar\.classList\.toggle\("is-scroll-hidden",\s*hidden\)/,
  "the smart header toggles only its hidden-state class",
);

assert.match(shareHtml, /<label class="g3-row">(?:(?!<\/label>)[\s\S])*<select[^>]*id="sort"/, "the order of the photos has a label");

assert.match(
  css,
  /body\.share-page \.toolbar-tools\s*\{[^}]*grid-template-columns:\s*max-content minmax\(0, 1fr\)/,
  "the phone toolbar reserves intrinsic sort width and lets the layout action fill",
);
assert.match(
  css,
  /body\.share-page \.sort-control\s*\{[^}]*width:\s*max-content[^}]*max-width:\s*min\(48vw, 190px\)/,
  "the phone sort wrapper stays compact",
);
assert.match(
  css,
  /body\.share-page \.sort-control > svg\s*\{[^}]*pointer-events:\s*none/,
  "the decorative sort chevron cannot intercept the native select",
);
assert.match(
  css,
  /body\.share-page \.gallery-tools-toggle\s*\{[^}]*width:\s*100%[^}]*min-height:\s*44px/,
  "only the layout button stretches across its grid track",
);
assert.doesNotMatch(
  css,
  /@media \(max-width: 640px\) and \(max-height: 420px\)\s*\{[^}]*\.pswp \.pswp-asset-ladder/,
  "the asset-state indicator remains visible in short phone landscape",
);
assert.match(
  css,
  /@media \(max-width: 640px\)[\s\S]*?\.pswp \.pswp-asset-ladder\s*\{[^}]*width:\s*fit-content[^}]*max-width:\s*calc\(100vw - 140px\)/,
  "the compact asset ladder shrink-wraps its lamp and progress bar instead of leaving a dead gutter",
);
assert.match(
  css,
  /\.pswp \.pswp-asset-progress i\s*\{[\s\S]*?transform-origin:\s*left center[\s\S]*?transition:\s*transform/,
  "asset progress changes stay smooth without triggering repeated layout",
);
assert.match(
  css,
  /@media \(max-width: 640px\)[\s\S]*?\.pswp \.pswp-file-info,[\s\S]*?\{[^}]*height:\s*fit-content[^}]*max-height:\s*min\(70dvh, 620px\)/,
  "compact viewer panels shrink to their content while retaining a bounded scrolling ceiling",
);

console.log("mobile responsive contracts passed");
