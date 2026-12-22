// The storehouse in 3D. On the landing page it turns with the scroll while photos fly into its
// slot; on a receipt the guest's own photos go in, once; on an empty admin home it stands there
// and follows the pointer. It is an extra: the
// picture in the page stays when the device, the browser or the person does not want it.
const CALM = "(prefers-reduced-motion: reduce)";
const VIEW = { left: -212, right: 138, top: 227, bottom: -89 }; // the same frame as the drawing in landing-v3.html
const LANDSCAPES = [["#a9c6de", "#eef3f7", "#5d7387"], ["#dfe6dc", "#8aa886", "#4a6a4d"], ["#f4e3c4", "#d59f5c", "#93602f"], ["#f3c9a2", "#b9643f", "#5b2f2b"]];
const HILLS = [[[0, 56], [34, 22], [58, 46], [82, 18], [120, 52], [120, 80], [0, 80]], [[0, 68], [26, 48], [52, 62], [88, 40], [120, 62], [120, 80], [0, 80]]];

const wanted = () => !matchMedia(CALM).matches && !navigator.connection?.saveData && !(navigator.deviceMemory < 4);
const ease = (t) => t * t * (3 - 2 * t);

function print(draw) {
  const canvas = Object.assign(document.createElement("canvas"), { width: 256, height: 176 });
  const ink = canvas.getContext("2d");
  ink.fillStyle = "#fdfcf9";
  ink.fillRect(0, 0, 256, 176);
  ink.setTransform(2, 0, 0, 2, 8, 8);
  draw(ink);
  return canvas;
}

const landscapes = () => LANDSCAPES.map(([sky, far, near]) => print((ink) => {
  ink.fillStyle = sky;
  ink.fillRect(0, 0, 120, 80);
  for (const [points, color] of [[HILLS[0], far], [HILLS[1], near]]) {
    ink.fillStyle = color;
    ink.beginPath();
    for (const [x, y] of points) ink.lineTo(x, y);
    ink.fill();
  }
}));

// The middle of a photo, cut to the shape of a print.
const crop = (img) => print((ink) => {
  const k = Math.min(img.naturalWidth / 120, img.naturalHeight / 80);
  ink.drawImage(img, (img.naturalWidth - 120 * k) / 2, (img.naturalHeight - 80 * k) / 2, 120 * k, 80 * k, 0, 0, 120, 80);
});

function storehouse(THREE) {
  const paint = new THREE.MeshLambertMaterial({ color: "#487f87" });
  const house = new THREE.Group();
  const add = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    house.add(mesh);
    return mesh;
  };
  add(new THREE.BoxGeometry(148, 114, 148), paint, 0, 57, 0);
  const roof = new THREE.ConeGeometry(119, 73, 4, 1).toNonIndexed(); // four flat sides, not a round shade
  roof.computeVertexNormals();
  add(roof, paint, 0, 150.5, 0).rotation.y = Math.PI / 4;
  add(new THREE.PlaneGeometry(70, 11), new THREE.MeshBasicMaterial({ color: "#fdfcf9" }), 0, 53, 74.5);
  return house;
}

function flyers(THREE, house, prints) {
  const shape = new THREE.PlaneGeometry(74, 51);
  return prints.map((picture, i) => {
    const map = new THREE.CanvasTexture(picture);
    map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide }));
    house.add(mesh);
    return { mesh, lag: i / prints.length };
  });
}

// A photo comes from the upper left, turns flat in front of the slot and slides in.
function flyTo(mesh, t) {
  const way = ease(Math.min(1, t / 0.75));
  const slide = ease(Math.max(0, (t - 0.75) / 0.25));
  mesh.position.set(-40 * (1 - way), 53 + 150 * (1 - way) ** 1.4, 160 - 40 * way - 100 * slide);
  mesh.rotation.set(-0.25 - 1.32 * Math.max(0, (way - 0.7) / 0.3), 0.5 * (1 - way), 0.35 * Math.sin(5 * (1 - way)));
  mesh.scale.setScalar(1 - 0.25 * way);
  mesh.material.opacity = Math.min(1, t * 6);
  mesh.visible = t > 0 && t < 1;
}

function build(THREE, stage, prints) {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  const scene = new THREE.Scene();
  const left = prints.length ? VIEW.left : -VIEW.right; // no photos: the house stands in the middle
  const camera = new THREE.OrthographicCamera(left, VIEW.right, VIEW.top, VIEW.bottom, 1, 2000);
  camera.position.set(626, 466, 626);
  camera.lookAt(0, 0, 0);
  const sun = new THREE.DirectionalLight("#fff", 2.1);
  sun.position.set(1, 0.75, 0.15);
  scene.add(sun, new THREE.AmbientLight("#fff", 1.25));
  const house = storehouse(THREE);
  scene.add(house);
  const fit = () => {
    const { clientWidth: width, clientHeight: height } = renderer.domElement;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    const spare = ((VIEW.top - VIEW.bottom) * width) / height - (VIEW.right - left);
    camera.left = left - Math.max(0, spare) / 2;
    camera.right = VIEW.right + Math.max(0, spare) / 2;
    camera.updateProjectionMatrix();
  };
  renderer.domElement.setAttribute("aria-hidden", "true");
  stage.append(renderer.domElement);
  new ResizeObserver(fit).observe(renderer.domElement); // on the receipt it is larger than its stage
  fit();
  return { renderer, scene, camera, house, cards: flyers(THREE, house, prints) };
}

// Draws only while the stage is on screen and the tab is open.
function run(stage, { renderer, scene, camera, house, cards }, { scroll, once }) {
  let seen = false;
  let frame = 0;
  let turn = 0;
  let lean = 0;
  let begun = 0;
  if (!scroll) addEventListener("pointermove", (e) => { lean = (e.clientX / innerWidth - 0.5) * 0.7; }, { passive: true });
  const draw = (now) => {
    if (!stage.classList.contains("is-3d")) return;
    const aim = scroll ? -Math.min(1, scrollY / innerHeight) * 1.1 : lean;
    turn += (aim - turn) * 0.08;
    house.rotation.y = turn + Math.sin(now / 2600) * 0.05;
    begun ||= now;
    for (const { mesh, lag } of cards) flyTo(mesh, once ? (now - begun) / 2200 - lag * 1.2 : (now / 9000 + lag) % 1);
    renderer.render(scene, camera);
    frame = requestAnimationFrame(draw);
  };
  const sync = () => {
    cancelAnimationFrame(frame);
    if (seen && !document.hidden && !matchMedia(CALM).matches) frame = requestAnimationFrame(draw);
  };
  new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; sync(); }).observe(stage);
  document.addEventListener("visibilitychange", sync);
  matchMedia(CALM).addEventListener("change", () => { stage.classList.toggle("is-3d", !matchMedia(CALM).matches); sync(); });
  renderer.domElement.addEventListener("webglcontextlost", () => stage.classList.remove("is-3d"));
}

// scroll: turns with the page while drawn photos keep coming. photos: these pictures go in, once.
export function mountKura(stage, { scroll = false, photos = [] } = {}) {
  if (!stage || stage.dataset.kura || !wanted()) return;
  stage.dataset.kura = "1";
  const start = () => new IntersectionObserver((entries, watch) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    watch.disconnect();
    Promise.all([import("./vendor/three.min.js"), ...photos.map((img) => img.decode())]).then(([THREE]) => {
      run(stage, build(THREE, stage, scroll ? landscapes() : photos.map(crop)), { scroll, once: !scroll });
      stage.classList.add("is-3d");
    }).catch(() => {}); // no WebGL, no network or a photo that will not open: the picture stays
  }).observe(stage);
  if (document.readyState === "complete") start();
  else addEventListener("load", start, { once: true });
}
