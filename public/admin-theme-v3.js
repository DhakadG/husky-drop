// Runs before the first paint. The choice is saved with the settings; this copy avoids a white flash.
(() => {
  const os = matchMedia("(prefers-color-scheme: dark)");
  const paint = () => {
    let on = false;
    try {
      on = localStorage.getItem("a3-dark") === "1";
    } catch (error) {
      console.warn("No storage, so the admin stays light.", error);
    }
    document.documentElement.dataset.theme = on && os.matches ? "dark" : "light";
  };
  os.addEventListener("change", paint);
  addEventListener("a3-theme", paint);
  paint();
})();
