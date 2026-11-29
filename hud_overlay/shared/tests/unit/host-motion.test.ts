import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('releases the launcher transform and spring state when motion is disabled after the last packet', async () => {
  const container = { style: { transform: '' } };
  let paint!: FrameRequestCallback;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { paint = callback; return 1; });
  vi.stubGlobal('window', {});
  vi.stubGlobal('document', {
    querySelector: (selector: string) => selector === '[data-physics]' ? container : null,
    querySelectorAll: () => [], getElementById: () => null,
  });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  const physics = await import('../../physics.js');
  physics.initPhysics();
  physics.updatePhysicsTargets({ accelX: 0, accelY: 12, accelZ: 10 });
  paint(0);
  paint(16);
  expect(container.style.transform).toMatch(/translateX\(-[\d.]+px\)/);

  physics.setPhysicsEnabled(false);
  expect(container.style.transform).toBe('');
  paint(32);
  expect(container.style.transform).toBe('');
  physics.setPhysicsEnabled(true);
  paint(48);
  paint(64);
  const offsets = Array.from(container.style.transform.matchAll(/(-?[\d.]+)(?:px|deg)/g), match => Number(match[1]));
  expect(offsets).toEqual([0, 0, 0, 0]);
});
