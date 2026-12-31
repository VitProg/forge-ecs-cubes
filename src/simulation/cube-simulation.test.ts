import { describe, expect, it } from 'vitest';
import { CubeSimulation } from './cube-simulation.js';

describe('CubeSimulation', () => {
  it('creates deterministic finite snapshots and restores them on reset', () => {
    const first = new CubeSimulation(1000, 42);
    const second = new CubeSimulation(1000, 42);
    const initialBuffer = first.renderData;
    const initial = initialBuffer.slice();

    expect(first.renderData).toEqual(second.renderData);
    first.step(1 / 60, 1);
    expect(first.renderData).not.toEqual(initial);
    first.reset();
    expect(first.renderData).toEqual(initial);
    expect(Array.from(first.renderData).every(Number.isFinite)).toBe(true);

    first.dispose();
    second.dispose();
  });

  it('does not advance while paused and caps long frame deltas', () => {
    const simulation = new CubeSimulation(27, 8);
    const initial = simulation.renderData.slice();

    simulation.step(0.04, 0);
    expect(simulation.renderData).toEqual(initial);
    expect(simulation.lastStepCpuMs).toBe(0);

    simulation.step(10, 1);
    const capped = simulation.renderData.slice();
    simulation.reset();
    simulation.step(0.05, 1);
    expect(simulation.renderData).toEqual(capped);
    simulation.dispose();
  });

  it('resizes repeatedly without stale snapshot state', () => {
    const simulation = new CubeSimulation(4, 3);

    simulation.resize(1000);
    expect(simulation.count).toBe(1000);
    expect(simulation.renderData).toHaveLength(7000);
    expect(Array.from(simulation.renderData).every(Number.isFinite)).toBe(true);

    simulation.resize(0);
    expect(simulation.count).toBe(0);
    expect(simulation.renderData).toHaveLength(0);
    simulation.step(1 / 60, 1);
    simulation.resize(1);
    expect(simulation.renderData).toHaveLength(7);
    simulation.dispose();
    expect(simulation.renderData).toHaveLength(0);
  });

  it('detaches observers before replacing the actual world and attaches the ready world', () => {
    const simulation = new CubeSimulation(2, 5);
    const initialWorld = simulation.actualWorld;
    const lifecycle: string[] = [];

    const stopObserving = simulation.observeWorldLifecycle({
      beforeDispose(world) {
        expect(world).toBe(simulation.actualWorld);
        lifecycle.push(world === initialWorld ? 'dispose-initial' : 'dispose-replacement');
      },
      ready(world) {
        expect(world).toBe(simulation.actualWorld);
        lifecycle.push(world === initialWorld ? 'ready-initial' : 'ready-replacement');
      },
    });

    simulation.reset();
    expect(simulation.actualWorld).not.toBe(initialWorld);
    expect(lifecycle).toEqual(['ready-initial', 'dispose-initial', 'ready-replacement']);

    stopObserving();
    simulation.dispose();
    expect(lifecycle).toHaveLength(3);
  });

  it('rejects invalid counts, seeds, deltas, and speeds', () => {
    expect(() => new CubeSimulation(-1)).toThrow(RangeError);
    expect(() => new CubeSimulation(1.5)).toThrow(RangeError);
    expect(() => new CubeSimulation(1, Number.NaN)).toThrow(RangeError);

    const simulation = new CubeSimulation(1);
    expect(() => simulation.step(-0.1, 1)).toThrow(RangeError);
    expect(() => simulation.step(Number.POSITIVE_INFINITY, 1)).toThrow(RangeError);
    expect(() => simulation.step(0.01, -1)).toThrow(RangeError);
    simulation.dispose();
  });
});
