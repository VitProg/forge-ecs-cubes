import { isObjectShape } from './render/object-geometry';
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

export interface CubesDemo {
  readonly ready: Promise<void>;
  dispose(): void;
}

/** Mounts one owned scene; disposal is safe even while renderer initialization is pending. */
export function mountDemo(host: HTMLElement, options: { embedded?: boolean } = {}): CubesDemo {
  const embedded = options.embedded ?? false;
  const root = document.createElement('div');
  root.className = 'forge-cubes-demo';
  host.appendChild(root);
  const shell = createAppShell(root, { embedded });
  const renderer = new PixiCubeRenderer();
  const listeners = new AbortController();
  let initializationComplete = false;
  const simulation = new CubeSimulation(DEFAULT_COUNT, DEFAULT_SEED);
  let isTornDown = false;
  let activeDevtoolsWorld: World | undefined;
  let devtoolsConnection: DevtoolsConnection | undefined;

  const attachDevtoolsToWorld = async (world: World): Promise<void> => {
    try {
      const { attachCubeDevtools } = await import('./debug/pixi-devtools');
      if (isTornDown || activeDevtoolsWorld !== world || simulation.actualWorld !== world) return;
      devtoolsConnection = attachCubeDevtools(world, renderer);
    } catch (error) {
      console.error('Could not attach ForgeECS DevTools to the Cubes world.', error);
    }
  };

  const stopObservingWorld = simulation.observeWorldLifecycle({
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
  });
  const fpsLabel = root.querySelector<HTMLElement>('#fps-value');
  const ecsLabel = root.querySelector<HTMLElement>('#ecs-value');
  const uploadLabel = root.querySelector<HTMLElement>('#upload-value');
  const renderLabel = root.querySelector<HTMLElement>('#render-value');
  const cubeCountLabel = root.querySelector<HTMLElement>('#cube-count');
  const countValueLabel = root.querySelector<HTMLElement>('#count-value');
  const shapeSelect = root.querySelector<HTMLSelectElement>('#shape-select');
  const countInput = root.querySelector<HTMLInputElement>('#count-input');
  const spacingInput = root.querySelector<HTMLInputElement>('#spacing-input');
  const sizeInput = root.querySelector<HTMLInputElement>('#size-input');
  const spacingValue = root.querySelector<HTMLElement>('#spacing-value');
  const sizeValue = root.querySelector<HTMLElement>('#size-value');
  const speedInput = root.querySelector<HTMLInputElement>('#speed-input');
  const speedValueLabel = root.querySelector<HTMLElement>('#speed-value');

  if (
    !fpsLabel ||
    !ecsLabel ||
    !uploadLabel ||
    !renderLabel ||
    !cubeCountLabel ||
    !countValueLabel ||
    !shapeSelect ||
    !countInput ||
    !spacingInput ||
    !sizeInput ||
    !spacingValue ||
    !sizeValue ||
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

  const ready = renderer
    .initialize(shell.viewport)
    .then(({ backend }) => {
      initializationComplete = true;
      if (isTornDown) {
        renderer.destroy();
        return;
      }
      shell.backendLabel.textContent =
        backend === 'Unknown'
          ? 'Renderer ready'
          : backend === 'WebGL2'
            ? 'WebGL2 fallback'
            : backend;
      shell.backendLabel.title =
        backend === 'WebGL2' ? 'WebGPU is unavailable, so PixiJS selected WebGL2.' : '';
      shell.viewport.dataset.backend = backend.toLowerCase();
      if (isObjectShape(shapeSelect.value)) renderer.setShape(shapeSelect.value);
      simulation.setSpacing(Number(spacingInput.value));
      renderer.setCubeSize(Number(sizeInput.value));
      spacingValue.textContent = Number(spacingInput.value).toFixed(2);
      sizeValue.textContent = Number(sizeInput.value).toFixed(2) + '×';
      renderer.updateTransforms(simulation.renderData, simulation.count);

      const frame = (timestamp: number): void => {
        if (isTornDown) return;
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
        button.addEventListener('click', () => updateCount(Number(button.dataset.count)), {
          signal: listeners.signal,
        });
      });

      shapeSelect.addEventListener(
        'change',
        () => {
          if (isObjectShape(shapeSelect.value)) renderer.setShape(shapeSelect.value);
        },
        { signal: listeners.signal },
      );
      countInput.addEventListener('change', () => updateCount(Number(countInput.value)), {
        signal: listeners.signal,
      });
      spacingInput.addEventListener(
        'input',
        () => {
          const spacing = Number(spacingInput.value);
          simulation.setSpacing(spacing);
          renderer.updateTransforms(simulation.renderData, simulation.count);
          spacingValue.textContent = spacing.toFixed(2);
        },
        { signal: listeners.signal },
      );
      sizeInput.addEventListener(
        'input',
        () => {
          const size = Number(sizeInput.value);
          renderer.setCubeSize(size);
          renderer.updateTransforms(simulation.renderData, simulation.count);
          sizeValue.textContent = size.toFixed(2) + '×';
        },
        { signal: listeners.signal },
      );
      speedInput.addEventListener(
        'input',
        () => {
          speed = Number(speedInput.value);
          speedValueLabel.textContent = `${speed.toFixed(1)}×`;
        },
        { signal: listeners.signal },
      );

      shell.toggleButton.addEventListener(
        'click',
        () => {
          isRunning = !isRunning;
          shell.toggleButton.dataset.running = String(isRunning);
          shell.toggleButton.innerHTML = isRunning
            ? '<span class="button-icon">Ⅱ</span> Pause'
            : '<span class="button-icon">▶</span> Resume';
          shell.stateLabel.setAttribute('aria-pressed', String(!isRunning));
        },
        { signal: listeners.signal },
      );

      shell.resetButton.addEventListener(
        'click',
        () => {
          simulation.reset(simulation.count, DEFAULT_SEED);
          renderer.updateTransforms(simulation.renderData, simulation.count);
          renderer.resetCamera();
        },
        { signal: listeners.signal },
      );
    })
    .catch((error: unknown) => {
      initializationComplete = true;
      renderer.destroy();
      const wasDisposed = isTornDown;
      teardown();
      if (!wasDisposed) throw error;
    });

  const teardown = (): void => {
    if (isTornDown) return;
    isTornDown = true;
    cancelAnimationFrame(animationFrame);
    listeners.abort();
    stopObservingWorld?.();
    devtoolsConnection?.dispose();
    devtoolsConnection = undefined;
    simulation.dispose();
    if (initializationComplete) renderer.destroy();
    root.remove();
  };
  return { ready, dispose: teardown };
}
