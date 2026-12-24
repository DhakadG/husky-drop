// A classic script when it is needed, not on every visit. `there` says whether it already ran.
export const loadScript = (src, there) => there() ? Promise.resolve() : new Promise((done, failed) => {
  document.head.append(Object.assign(document.createElement("script"), { src, onload: done, onerror: () => failed(new Error(`${src} did not load.`)) }));
});
