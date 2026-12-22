# Vendored code

Third-party files, served as they are. No build step runs for the site.

`three.min.js` is three.js 0.188.0 (MIT), cut down to what `kura-v3.js` uses. To rebuild it, in an
empty folder:

```
npm install three@0.188.0 esbuild@0.28.2
```

Put this in `in.js`:

```js
export { AmbientLight, BoxGeometry, CanvasTexture, Color, ConeGeometry, DirectionalLight, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, OrthographicCamera, PlaneGeometry, Scene, SRGBColorSpace, WebGLRenderer } from "three";
```

```
npx esbuild in.js --bundle --minify --format=esm --legal-comments=inline --outfile=three.min.js
```
