import { describe, expect, it } from 'vitest';
import { CubeSimulation } from './cube-simulation';

describe('live cube spacing', () => {
  it('updates positions while preserving the world and rotations', () => {
    const simulation = new CubeSimulation(8, 23);
    simulation.step(1 / 60, 1);
    const world = simulation.actualWorld;
    const before = simulation.renderData.slice();
    simulation.setSpacing(2.7);
    expect(simulation.actualWorld).toBe(world);
    expect(simulation.renderData[0]! - before[0]!).toBeCloseTo(-0.675, 5);
    expect(simulation.renderData.slice(3, 7)).toEqual(before.slice(3, 7));
    simulation.reset();
    expect(simulation.renderData[0]).toBeCloseTo(-1.35, 5);
    simulation.dispose();
  });

  it('rejects invalid spacing without modifying the snapshot', () => {
    const simulation = new CubeSimulation(8);
    const before = simulation.renderData.slice();
    expect(() => simulation.setSpacing(0)).toThrow(RangeError);
    expect(() => simulation.setSpacing(Number.NaN)).toThrow(RangeError);
    expect(simulation.renderData).toEqual(before);
    simulation.dispose();
  });
});
