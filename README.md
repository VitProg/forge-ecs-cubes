# Lots of Cubes

A small ForgeECS example that updates cube transforms on the CPU and sends them to PixiJS 3D in a `BatchedMesh3D` batch. It was inspired by the fennecs Lots of Cubes example and is implemented independently.

## Live demo

- Primary demo: <https://forge-ecs.vikbite.eu/demos/cubes/>
- GitHub Pages mirror: <https://vitprog.github.io/forge-ecs-cubes/>
- Source repository: <https://github.com/VitProg/forge-ecs-cubes>

## Run locally

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Open the local address printed by Vite. Drag the scene to orbit and use the controls to pause, reset, change rotation speed, object spacing, size and shape, and choose 1,000, 10,000, 100,000, or 500,000 objects.

## Timings

- **Frame rate** is the rolling requestAnimationFrame rate observed by the browser.
- **Simulation CPU** is the duration reported by the ForgeECS query step, including the packed render snapshot writes.
- **Transform upload CPU** is the time to convert the packed position/Euler data into the batch matrix buffer and mark it for upload.
- **Render call CPU** measures the synchronous `app.render()` call, including CPU-side renderer submission. It does not measure GPU execution time.

## Rendering

PixiJS 3D is an open-beta dependency. The app requests WebGPU and relies on PixiJS's WebGL2 fallback when WebGPU is unavailable. The live backend label reports which renderer actually started. The GPU batch starts with 10,000 slots and grows on demand up to 500,000. Lowering the visible count reuses the allocated buffers.

## Dependencies

The ForgeECS core is installed from its published npm package. PixiJS 3D and PixiJS versions are pinned in `package.json` and `pnpm-lock.yaml`. `pnpm-workspace.yaml` retains pnpm's 24-hour minimum release age and narrowly exempts the exact freshly verified npm versions used by this demo.

## ForgeECS DevTools

The public demo enables ForgeECS DevTools, including the Pixi **Scene** inspector.
Choose **Cubes · Pixi 3D instances** to browse the batch and its individual cube
slots, inspect their rendered transforms, pick a cube on the canvas, or navigate
between an instance and its ECS entity. Resetting or resizing the simulation
replaces the world and invalidates the previous inspection targets.

The inspector reads the existing matrix buffer on demand. It does not replace
the rendering loop or own the batch, geometry or materials.

## Checks

```sh
corepack pnpm typecheck
corepack pnpm test
corepack pnpm lint
corepack pnpm build
```

## VPS container

The standalone static image serves the Vite build on port `8080`. It is designed to join the existing external Docker network named `web` under the alias `forge-ecs-cubes`. The reverse-proxy route is managed separately and is not included here.

```sh
docker build -t forge-ecs-cubes:latest .
docker run -d --name forge-ecs-cubes --restart unless-stopped --network web --network-alias forge-ecs-cubes forge-ecs-cubes:latest
```

The Vite build uses relative asset URLs so it works both on the GitHub Pages project path and behind the `/demos/cubes/` prefix.

## License

This demo is MIT licensed. Its brand mark is copied from the MIT-licensed ForgeECS project.

## Native website integration

The standalone application and the documentation website share one scene lifecycle.
Build the browser module with:

```sh
corepack pnpm build:native
```

Serve all of `dist-native/` together (including `chunks/`). Load `scene.css`,
then dynamically import `scene.js` in the browser and call:

```ts
const scene = mountDemo(hostElement, { embedded: true });
await scene.ready;
// Call on route exit, even if ready is still pending:
scene.dispose();
```

Disposal releases the world, DevTools connection, event listeners, animation loop
and renderer. The host element belongs to the caller; only the scene's child is removed.
The embedded layout hides the standalone header and footer. Styles are scoped to
`.forge-cubes-demo` so they do not restyle the surrounding website.

The shape selector uses shared low-detail cube, sphere and torus-knot primitives. Switching shape preserves the simulation, spacing, size and selection identity.
