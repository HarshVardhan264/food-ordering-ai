import { describe, expect, it } from 'vitest';
import { estimateEta } from './eta';

describe('simulated ETA', () => {
  it('uses maximum preparation time when restaurant and address coincide', () => {
    expect(estimateEta({restaurant:{lat:12.9,lon:77.6},address:{lat:12.9,lon:77.6},prepMinutes:[10,25,18]})).toBe(25);
  });
  it('calculates and rounds distance-based travel for known coordinates', () => {
    // One degree of latitude at the equator is about 111.2 km.
    expect(estimateEta({restaurant:{lat:0,lon:0},address:{lat:1,lon:0},prepMinutes:[10],roadFactor:1,speedKmh:60})).toBe(122);
  });
  it('rejects invalid coordinates and configuration', () => {
    expect(()=>estimateEta({restaurant:{lat:91,lon:0},address:{lat:0,lon:0},prepMinutes:[10]})).toThrow('Invalid ETA input');
    expect(()=>estimateEta({restaurant:{lat:0,lon:0},address:{lat:0,lon:0},prepMinutes:[10],speedKmh:0})).toThrow('Invalid ETA input');
  });
});
