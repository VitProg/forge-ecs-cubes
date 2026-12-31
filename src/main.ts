import './styles/app.css';
import '@pixi/3d';
import type { World } from '@forge-ecs/core';
import type { DevtoolsConnection } from '@forge-ecs/devtools';

import { createAppShell } from './ui/createAppShell';
import { PixiCubeRenderer } from './render/PixiCubeRenderer';
import { CubeSimulation } from './simulation/cube-simulation';

const DEFAULT_COUNT = 1000;
const DEFAULT_SEED = 23;
const UI_UPDATE_INTERVAL_SECONDS = 0.16;

const root = document.querySelector<HTMLElement>('#app');
if (!root) {
  throw new Error('The app root element is missing.');
}

const embedded = new URLSearchParams(window.location.search).get('embed') === '1';
const shell = createAppShell(root, { embedded });
const simulation = new CubeSimulation(DEFAULT_COUNT, DEFAULT_SEED);
let isTornDown = false;
let activeDevtoolsWorld: World | undefined;
let devtoolsConnection: DevtoolsConnection | undefined;

const attachDevtoolsToWorld = async (world: World): Promise<void> => {
  try {
    const { attachDevtools } = await import('@forge-ecs/devtools');
    if (isTornDown || activeDevtoolsWorld !== world || simulation.actualWorld !== world) return;
    devtoolsConnection = attachDevtools(world, {
      label: 'Cubes',
      observeCore: true,
    });
  } catch (error) {
    console.error('Could not attach ForgeECS DevTools to the Cubes world.', error);
  }
};

const stopObservingWorld =
  import.meta.env.DEV && !import.meta.env.SSR
    ? simulation.observeWorldLifecycle({
        beforeDispose(world) {
          if (activeDevtoolsWorld === world) {
            activeDevtoolsWorld = undefined;
            devtoolsConnection?.dispose();
            devtoolsConnection = undefined;
          }
        },
        ready(world) {
          activeDevtoolsWorld = world;
          void attachDevtoolsToWorld(world);
        },
      })
    : undefined;
const renderer = new PixiCubeRenderer();
const fpsLabel = root.querySelector<HTMLElement>('#fps-value');
const ecsLabel = root.querySelector<HTMLElement>('#ecs-value');
const uploadLabel = root.querySelector<HTMLElement>('#upload-value');
const renderLabel = root.querySelector<HTMLElement>('#render-value');
const cubeCountLabel = root.querySelector<HTMLElement>('#cube-count');
const countValueLabel = root.querySelector<HTMLElement>('#count-value');
const countInput = root.querySelector<HTMLInputElement>('#count-input');
const speedInput = root.querySelector<HTMLInputElement>('#speed-input');
const speedValueLabel = root.querySelector<HTMLElement>('#speed-value');

if (
  !fpsLabel ||
  !ecsLabel ||
  !uploadLabel ||
  !renderLabel ||
  !cubeCountLabel ||
  !countValueLabel ||
  !countInput ||
  !speedInput ||
  !speedValueLabel
) {
  throw new Error('The performance controls are incomplete.');
}

let isRunning = true;
let speed = Number(speedInput.value);
let lastFrameTime = performance.now();
let fpsElapsedSeconds = 0;
let fpsFrameCount = 0;
let uiElapsedSeconds = 0;
let currentFps = 0;
let animationFrame = 0;

void renderer
  .initialize(shell.viewport)
  .then(({ backend }) => {
    shell.backendLabel.textContent =
      backend === 'Unknown' ? 'Renderer ready' : backend === 'WebGL2' ? 'WebGL2 fallback' : backend;
    shell.backendLabel.title =
      backend === 'WebGL2' ? 'WebGPU is unavailable, so PixiJS selected WebGL2.' : '';
    shell.viewport.dataset.backend = backend.toLowerCase();
    renderer.updateTransforms(simulation.renderData, simulation.count);

    const frame = (timestamp: number): void => {
      const dtSeconds = Math.max(0, (timestamp - lastFrameTime) / 1000);
      lastFrameTime = timestamp;
      const clampedDt = Math.min(dtSeconds, 0.05);
      let uploadCpuMs = 0;

      if (isRunning) {
        simulation.step(clampedDt, speed);
        uploadCpuMs = renderer.updateTransforms(simulation.renderData, simulation.count);
      }

      renderer.updateCamera();
      const renderCpuMs = renderer.renderFrame();
      fpsFrameCount += 1;
      fpsElapsedSeconds += dtSeconds;
      uiElapsedSeconds += dtSeconds;

      if (fpsElapsedSeconds >= 0.5) {
        currentFps = fpsFrameCount / fpsElapsedSeconds;
        fpsFrameCount = 0;
        fpsElapsedSeconds = 0;
      }

      if (uiElapsedSeconds >= UI_UPDATE_INTERVAL_SECONDS) {
        fpsLabel.textContent = `${currentFps.toFixed(0)} FPS`;
        ecsLabel.textContent = `${simulation.lastStepCpuMs.toFixed(2)} ms`;
        uploadLabel.textContent = `${uploadCpuMs.toFixed(2)} ms`;
        renderLabel.textContent = `${renderCpuMs.toFixed(2)} ms`;
        uiElapsedSeconds = 0;
      }

      animationFrame = requestAnimationFrame(frame);
    };

    animationFrame = requestAnimationFrame(frame);

    const updateCount = (nextCount: number): void => {
      simulation.resize(nextCount, DEFAULT_SEED);
      renderer.updateTransforms(simulation.renderData, simulation.count);
      cubeCountLabel.textContent = nextCount.toLocaleString('en-US');
      countValueLabel.textContent = nextCount.toLocaleString('en-US');
      countInput.value = String(nextCount);
      root.querySelectorAll<HTMLButtonElement>('.count-option').forEach((button) => {
        button.classList.toggle('active', Number(button.dataset.count) === nextCount);
      });
    };

    root.querySelectorAll<HTMLButtonElement>('.count-option').forEach((button) => {
      button.addEventListener('click', () => updateCount(Number(button.dataset.count)));
    });

    countInput.addEventListener('change', () => updateCount(Number(countInput.value)));
    speedInput.addEventListener('input', () => {
      speed = Number(speedInput.value);
      speedValueLabel.textContent = `${speed.toFixed(1)}×`;
    });

    shell.toggleButton.addEventListener('click', () => {
      isRunning = !isRunning;
      shell.toggleButton.dataset.running = String(isRunning);
      shell.toggleButton.innerHTML = isRunning
        ? '<span class="button-icon">Ⅱ</span> Pause'
        : '<span class="button-icon">▶</span> Resume';
      shell.stateLabel.setAttribute('aria-pressed', String(!isRunning));
    });

    shell.resetButton.addEventListener('click', () => {
      simulation.reset(simulation.count, DEFAULT_SEED);
      renderer.updateTransforms(simulation.renderData, simulation.count);
      renderer.resetCamera();
    });
  })
  .catch((error: unknown) => {
    shell.backendLabel.textContent = 'Renderer unavailable';
    shell.viewport.innerHTML = `<div class="render-error"><strong>3D renderer could not start.</strong><span>${error instanceof Error ? error.message : 'Unknown startup error'}</span></div>`;
    console.error(error);
  });

const teardown = (): void => {
  if (isTornDown) return;
  isTornDown = true;
  cancelAnimationFrame(animationFrame);
  stopObservingWorld?.();
  devtoolsConnection?.dispose();
  devtoolsConnection = undefined;
  simulation.dispose();
  renderer.destroy();
};

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', teardown, { once: true });
  import.meta.hot?.dispose(teardown);
}
