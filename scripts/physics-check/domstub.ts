/**
 * Just enough DOM to run canvas painters under Node: `document.createElement('canvas')`
 * whose 2D context accepts every call and property and draws nothing.
 * Used by physics-check/run.ts and rf-check/run.ts.
 */
export function installDomStub(): void {
  const gradient = () => ({ addColorStop: () => {} });
  /** calls that must hand something back; the rest return undefined */
  const known: Record<PropertyKey, unknown> = {
    createRadialGradient: gradient,
    createLinearGradient: gradient,
    measureText: () => ({ width: 10 }),
  };
  const context = new Proxy(known, { get: (target, prop) => target[prop] ?? (() => {}), set: () => true });
  (globalThis as any).document = { createElement: () => ({ width: 600, height: 400, getContext: () => context }) };
}
