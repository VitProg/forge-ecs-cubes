import { afterEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  initialize: vi.fn(),
  destroy: vi.fn(),
  dispose: vi.fn(),
  unsubscribe: vi.fn(),
  render: vi.fn(),
  transforms: vi.fn(),
}));
vi.mock('@pixi/3d', () => ({}));
vi.mock('./render/PixiCubeRenderer', () => ({
  PixiCubeRenderer: class {
    initialize = state.initialize;
    destroy = state.destroy;
    updateTransforms = state.transforms;
    updateCamera = vi.fn();
    renderFrame = state.render;
  },
}));
vi.mock('./simulation/cube-simulation', () => ({
  CubeSimulation: class {
    count = 1000;
    renderData = new Float32Array();
    dispose = state.dispose;
    observeWorldLifecycle = () => state.unsubscribe;
  },
}));
vi.mock('./ui/createAppShell', () => ({
  createAppShell: () => ({
    viewport: {},
    backendLabel: {},
    stateLabel: new EventTarget(),
    toggleButton: new EventTarget(),
    resetButton: new EventTarget(),
  }),
}));
import { mountDemo } from './mount';

function setup() {
  vi.clearAllMocks();
  const controls = new Map<string, EventTarget & { value: string }>();
  const root = {
    className: '',
    remove: vi.fn(),
    querySelector(selector: string) {
      if (!controls.has(selector))
        controls.set(selector, Object.assign(new EventTarget(), { value: '1' }));
      return controls.get(selector);
    },
    querySelectorAll: () => [],
  };
  vi.stubGlobal('document', { createElement: () => root });
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 42),
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  const host = { appendChild: vi.fn() } as unknown as HTMLElement;
  return { host, root };
}
afterEach(() => vi.unstubAllGlobals());

describe('mounted scene lifecycle', () => {
  it('disposes the world immediately and destroys a renderer that finishes later', async () => {
    const { host, root } = setup();
    let complete!: (value: { backend: string }) => void;
    state.initialize.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const demo = mountDemo(host);
    demo.dispose();
    demo.dispose();
    expect(state.dispose).toHaveBeenCalledTimes(1);
    expect(state.unsubscribe).toHaveBeenCalledTimes(1);
    expect(root.remove).toHaveBeenCalledTimes(1);
    expect(state.destroy).not.toHaveBeenCalled();
    complete({ backend: 'WebGL2' });
    await demo.ready;
    expect(state.destroy).toHaveBeenCalledTimes(1);
    expect(requestAnimationFrame).not.toHaveBeenCalled();
  });

  it('releases a renderer whose initialization rejects after unmount', async () => {
    const { host } = setup();
    let fail!: (error: Error) => void;
    state.initialize.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    );
    const demo = mountDemo(host);
    demo.dispose();
    fail(new Error('GPU unavailable'));
    await demo.ready;
    expect(state.destroy).toHaveBeenCalledTimes(1);
    expect(state.dispose).toHaveBeenCalledTimes(1);
  });
});
