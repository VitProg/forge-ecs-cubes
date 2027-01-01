import { describe, expect, it } from 'vitest';
import { MAX_CUBE_COUNT } from '../config';
import { CUBE_RENDER_STRIDE, CubeSimulation } from './cube-simulation';

describe('maximum interactive scene', () => {
  it('updates the last cube at 500,000 and resizes back to the default', () => {
    const simulation = new CubeSimulation(MAX_CUBE_COUNT, 23);
    expect(simulation.count).toBe(500_000);
    expect(simulation.renderData.length).toBe(MAX_CUBE_COUNT * CUBE_RENDER_STRIDE);
    const last = (MAX_CUBE_COUNT - 1) * CUBE_RENDER_STRIDE;
    const rotation = simulation.renderData[last + 3];
    simulation.step(1 / 60, 1);
    expect(simulation.renderData[last + 3]).not.toBe(rotation);
    expect(simulation.renderData.subarray(last).every(Number.isFinite)).toBe(true);
    simulation.resize(1000);
    expect(simulation.renderData.length).toBe(1000 * CUBE_RENDER_STRIDE);
    simulation.dispose();
  }, 15_000);
});
