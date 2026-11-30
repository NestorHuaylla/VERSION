/**
 * Pure deterministic math for the seamless infinite-loop 3D semi-chromatic
 * obsidian liquid backdrop, shared across the Start Screen and all workspace screens
 * with distinct spatial compositions and ambient blur levels.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export type LiquidSceneKey =
  | 'start'
  | 'orders-stock'
  | 'suppliers'
  | 'purchases'
  | 'plant-fefo'
  | 'quality-dispatch';

export interface LiquidBackdropPreset {
  key: LiquidSceneKey;
  /** Flow angle in radians (0 = left->right, negative = downward diagonal) */
  angleRad: number;
  /** World-space XY shift so every screen places the liquid in a distinct area */
  offsetX: number;
  offsetY: number;
  /** Uniform zoom scale for the liquid composition */
  scale: number;
  /** Canvas Gaussian blur in CSS pixels (0 on start screen, blurred behind UI screens) */
  blurPx: number;
  /** Dark obsidian scrim opacity over the liquid (0 on start, ~0.55 on workspace screens) */
  dimOpacity: number;
  /** Reduced, clean chrome reflection strength (lower = softer, less glare) */
  chromaScale: number;
  /** Whether to fade the lower CTA strip cleanly into black (1 = start hero, 0 = full canvas) */
  bottomFade: number;
}

export interface LiquidLobeSpec {
  id: number;
  /** Initial phase along the extended diagonal [0, 1) */
  initialPhase: number;
  /** Unidirectional laminar flow speed (strictly > 0, smooth infinite cycle) */
  speed: number;
  /** Peak fluid swell radius at mid-stream */
  radius: number;
  /** Elongation along the diagonal flow vector */
  elongation: number;
  /** Gentle lateral offset from the main liquid spine */
  lateralOffset: number;
  /** Depth offset along Z for volumetric liquid thickness */
  depthOffset: number;
}

export interface LiquidLobeState {
  position: Vec3;
  /** Smooth envelope-modulated radius (strictly 0 at progress=0 and progress=1 -> ZERO jump/tirón!) */
  effectiveRadius: number;
  progress: number;
}

/**
 * Extended off-screen travel span so every swell enters and exits well outside
 * the visible camera frustum with zero-radius endpoints.
 */
export const LIQUID_TRAVEL_SPAN = Object.freeze({
  minAlong: -3.6,
  maxAlong: 3.6,
});

/**
 * Legacy-compatible default hero diagonal endpoints (top-left -> bottom-right).
 */
export const LIQUID_DIAGONAL = Object.freeze({
  start: { x: -2.15, y: 1.38 },
  end: { x: 2.15, y: -1.02 },
});

/**
 * Distinct spatial backdrop presets for the Start Screen and every submodule screen.
 * Workspace screens place the liquid in different corners/orientations with soft blur
 * and obsidian dimming so it enriches depth without distracting from data.
 */
const LIQUID_SCENE_PRESETS: Record<LiquidSceneKey, LiquidBackdropPreset> = {
  start: {
    key: 'start',
    angleRad: -0.506, // ~ -29 deg: classic top-left -> bottom-right diagonal sweep
    offsetX: 0.0,
    offsetY: 0.22,
    scale: 1.0,
    blurPx: 0,
    dimOpacity: 0.0,
    chromaScale: 0.62,
    bottomFade: 1.0,
  },
  'orders-stock': {
    key: 'orders-stock',
    angleRad: -0.38, // gentle upper-right downward sweep
    offsetX: 0.45,
    offsetY: 0.34,
    scale: 1.16,
    blurPx: 22,
    dimOpacity: 0.28,
    chromaScale: 0.64,
    bottomFade: 0.0,
  },
  suppliers: {
    key: 'suppliers',
    angleRad: 0.42, // calm rising diagonal sweeping along the bottom-left flank
    offsetX: -0.42,
    offsetY: -0.26,
    scale: 1.18,
    blurPx: 22,
    dimOpacity: 0.30,
    chromaScale: 0.64,
    bottomFade: 0.0,
  },
  purchases: {
    key: 'purchases',
    angleRad: -0.20, // wide subtle upper-left arch across top canvas
    offsetX: -0.24,
    offsetY: 0.40,
    scale: 1.2,
    blurPx: 24,
    dimOpacity: 0.30,
    chromaScale: 0.62,
    bottomFade: 0.0,
  },
  'plant-fefo': {
    key: 'plant-fefo',
    angleRad: -0.78, // steeper right-side diagonal current descending toward lower-center
    offsetX: 0.36,
    offsetY: -0.14,
    scale: 1.18,
    blurPx: 22,
    dimOpacity: 0.30,
    chromaScale: 0.64,
    bottomFade: 0.0,
  },
  'quality-dispatch': {
    key: 'quality-dispatch',
    angleRad: 0.28, // smooth lower-right horizon glide
    offsetX: 0.40,
    offsetY: -0.34,
    scale: 1.22,
    blurPx: 24,
    dimOpacity: 0.30,
    chromaScale: 0.62,
    bottomFade: 0.0,
  },
};

export function getLiquidBackdropPreset(sceneKey: LiquidSceneKey): LiquidBackdropPreset {
  return LIQUID_SCENE_PRESETS[sceneKey];
}

export function listLiquidBackdropPresets(): LiquidBackdropPreset[] {
  return Object.values(LIQUID_SCENE_PRESETS);
}

/**
 * Returns the normalized 2D flow direction and perpendicular unit vector
 * for a given angle (defaults to the Start Screen diagonal top-left -> bottom-right).
 */
export function getLiquidDiagonalBasis(angleRad?: number): { dir: Vec2; perp: Vec2 } {
  if (typeof angleRad === 'number' && Number.isFinite(angleRad)) {
    const dir = { x: Math.cos(angleRad), y: Math.sin(angleRad) };
    const perp = { x: -dir.y, y: dir.x };
    return { dir, perp };
  }
  const dx = LIQUID_DIAGONAL.end.x - LIQUID_DIAGONAL.start.x;
  const dy = LIQUID_DIAGONAL.end.y - LIQUID_DIAGONAL.start.y;
  const len = Math.hypot(dx, dy) || 1;
  const dir = { x: dx / len, y: dy / len };
  const perp = { x: -dir.y, y: dir.x };
  return { dir, perp };
}

/**
 * Defines 4 ultra-elongated, slow, evenly-spaced hydrodynamic swells sharing the
 * exact same uniform cycle speed so the infinite loop is 100% seamless with ZERO stutters.
 */
export function createLiquidLobeSpecs(): LiquidLobeSpec[] {
  return [
    { id: 0, initialPhase: 0.0, speed: 0.014, radius: 0.21, elongation: 3.4, lateralOffset: 0.04, depthOffset: 0.025 },
    { id: 1, initialPhase: 0.25, speed: 0.014, radius: 0.20, elongation: 3.2, lateralOffset: -0.05, depthOffset: -0.02 },
    { id: 2, initialPhase: 0.5, speed: 0.014, radius: 0.22, elongation: 3.5, lateralOffset: 0.035, depthOffset: 0.03 },
    { id: 3, initialPhase: 0.75, speed: 0.014, radius: 0.20, elongation: 3.3, lateralOffset: -0.04, depthOffset: -0.02 },
  ];
}

/**
 * Smooth C^2 window function equal to 0 at progress=0 and progress=1, peaking smoothly at 1.0
 * in the middle of the viewport. Guarantees ZERO visual pop/tirón when a swell wraps around.
 */
export function evaluateSwellEnvelope(progress: number): number {
  const clamped = Math.max(0, Math.min(1, progress));
  const s = Math.sin(clamped * Math.PI);
  return s * s; // sin^2(pi * p): C^1 value=0 AND derivative=0 at both endpoints!
}

/**
 * Evaluates a hydrodynamic liquid swell in local stream coordinates (along, across, depth)
 * plus its zero-at-endpoints effective radius for mathematically seamless infinite looping.
 */
export function evaluateLiquidLobeState(spec: LiquidLobeSpec, timeSec: number): LiquidLobeState {
  const safeT = Math.max(0, timeSec);
  const progress = ((spec.initialPhase + safeT * spec.speed) % 1 + 1) % 1;

  const along =
    LIQUID_TRAVEL_SPAN.minAlong +
    (LIQUID_TRAVEL_SPAN.maxAlong - LIQUID_TRAVEL_SPAN.minAlong) * progress;
  const across =
    Math.sin(progress * Math.PI * 2.0 + spec.id * 1.5708) * 0.075 + spec.lateralOffset;
  const depth =
    spec.depthOffset + Math.cos(progress * Math.PI * 2.0 + spec.id * 1.5708) * 0.035;

  const envelope = evaluateSwellEnvelope(progress);

  return {
    position: { x: along, y: across, z: depth },
    effectiveRadius: spec.radius * envelope,
    progress,
  };
}

/**
 * Evaluates world-space 3D position along the default hero diagonal (used by unit tests
 * verifying strictly unidirectional top-left -> bottom-right motion).
 */
export function evaluateLiquidLobePosition(spec: LiquidLobeSpec, timeSec: number): Vec3 {
  const { position } = evaluateLiquidLobeState(spec, timeSec);
  const { dir, perp } = getLiquidDiagonalBasis();
  return {
    x: dir.x * position.x + perp.x * position.y,
    y: dir.y * position.x + perp.y * position.y,
    z: position.z,
  };
}

/**
 * Evaluates a restrained, low-glare semi-chromatic obsidian-chrome tint ("medio cromático")
 * tuned to harmonize quietly with pure black (#050507).
 */
export function evaluateSemiChromaticTint(angleFactor: number, timeSec: number): RGB {
  const phase = angleFactor * 0.95 + timeSec * 0.016;
  const iridR = 0.50 + 0.24 * Math.cos(6.28318 * (phase + 0.04));
  const iridG = 0.52 + 0.22 * Math.cos(6.28318 * (phase + 0.20));
  const iridB = 0.58 + 0.24 * Math.cos(6.28318 * (phase + 0.36));

  const obsidianNeutral = 0.62;
  const chromaMix = 0.32;
  return {
    r: obsidianNeutral * (1 - chromaMix) + iridR * chromaMix,
    g: obsidianNeutral * (1 - chromaMix) + iridG * chromaMix,
    b: obsidianNeutral * (1 - chromaMix) + iridB * chromaMix,
  };
}
