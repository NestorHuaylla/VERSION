import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLiquidLobeSpecs,
  evaluateLiquidLobePosition,
  evaluateLiquidLobeState,
  evaluateSemiChromaticTint,
  evaluateSwellEnvelope,
  getLiquidBackdropPreset,
  getLiquidDiagonalBasis,
  listLiquidBackdropPresets,
} from './crystalSpiralMath';

test('getLiquidDiagonalBasis points strictly from top-left toward bottom-right', () => {
  const { dir, perp } = getLiquidDiagonalBasis();
  assert.ok(dir.x > 0, 'diagonal x component must move right');
  assert.ok(dir.y < 0, 'diagonal y component must move downward');
  assert.ok(Math.abs(Math.hypot(dir.x, dir.y) - 1) < 1e-6, 'dir must be unit length');
  assert.ok(Math.abs(dir.x * perp.x + dir.y * perp.y) < 1e-6, 'perp must be orthogonal to dir');
});

test('createLiquidLobeSpecs & evaluateLiquidLobePosition flow strictly in ONE direction without reversing', () => {
  const lobes = createLiquidLobeSpecs();
  const { dir } = getLiquidDiagonalBasis();
  assert.equal(lobes.length, 4, 'should provide 4 sleek elongated fluid swells (no bubble clusters)');

  for (const lobe of lobes) {
    assert.ok(lobe.speed > 0 && lobe.speed <= 0.02, 'lobe speed must be strictly positive and ultra-slow');
    assert.ok(lobe.elongation >= 3.0, 'swells must be highly elongated so they never look like round bubbles');
    const p0 = evaluateLiquidLobePosition(lobe, 1.0);
    const p1 = evaluateLiquidLobePosition(lobe, 2.5);
    const p2 = evaluateLiquidLobePosition(lobe, 4.0);

    const proj0 = p0.x * dir.x + p0.y * dir.y;
    const proj1 = p1.x * dir.x + p1.y * dir.y;
    const proj2 = p2.x * dir.x + p2.y * dir.y;

    assert.ok(proj1 > proj0, `lobe ${lobe.id} must advance along +dir from t=1.0 to t=2.5`);
    assert.ok(proj2 > proj1, `lobe ${lobe.id} must keep advancing in the SAME direction without reversing`);
  }
});

test('infinite loop wrap is C^1 continuous with zero effectiveRadius at endpoints (no tirones/pops)', () => {
  assert.ok(Math.abs(evaluateSwellEnvelope(0)) < 1e-9, 'envelope must be 0 at progress=0');
  assert.ok(Math.abs(evaluateSwellEnvelope(1)) < 1e-9, 'envelope must be 0 at progress=1');
  assert.ok(Math.abs(evaluateSwellEnvelope(0.5) - 1) < 1e-9, 'envelope must peak at 1 at mid-stream');

  const lobe = createLiquidLobeSpecs()[0];
  const period = 1 / lobe.speed;
  const justBeforeWrap = evaluateLiquidLobeState(lobe, period - 0.001);
  const justAfterWrap = evaluateLiquidLobeState(lobe, period + 0.001);

  assert.ok(justBeforeWrap.effectiveRadius < 1e-4, 'swell radius vanishes cleanly before wrap');
  assert.ok(justAfterWrap.effectiveRadius < 1e-4, 'swell radius starts smoothly from 0 after wrap');
});

test('all 6 screen presets have distinct positions and workspace presets apply ambient blur + dimming', () => {
  const presets = listLiquidBackdropPresets();
  assert.equal(presets.length, 6, 'must define presets for start + all 5 workspace submodules');

  const start = getLiquidBackdropPreset('start');
  assert.equal(start.blurPx, 0, 'start screen hero must stay crisp and unblurred');
  assert.equal(start.dimOpacity, 0, 'start screen hero must not dim the liquid');
  assert.ok(start.chromaScale <= 0.7, 'start screen chrome reflection must be reduced and clean');

  const seenCoords = new Set<string>();
  for (const preset of presets) {
    const sig = `${preset.offsetX.toFixed(2)},${preset.offsetY.toFixed(2)},${preset.angleRad.toFixed(2)}`;
    assert.ok(!seenCoords.has(sig), `preset ${preset.key} must have a unique spatial position`);
    seenCoords.add(sig);

    if (preset.key !== 'start') {
      assert.ok(preset.blurPx >= 20, `workspace preset ${preset.key} must be blurred to avoid distraction`);
      assert.ok(preset.dimOpacity >= 0.25, `workspace preset ${preset.key} must dim backdrop for data legibility`);
    }
  }
});

test('evaluateSemiChromaticTint stays restrained and low-glare for dark obsidian harmony', () => {
  const c0 = evaluateSemiChromaticTint(0.2, 0.0);
  const c1 = evaluateSemiChromaticTint(0.8, 12.0);
  for (const c of [c0, c1]) {
    assert.ok(c.r >= 0.35 && c.r <= 0.85, 'red channel stays restrained semi-chromatic');
    assert.ok(c.g >= 0.35 && c.g <= 0.85, 'green channel stays restrained semi-chromatic');
    assert.ok(c.b >= 0.40 && c.b <= 0.90, 'blue channel stays restrained semi-chromatic');
  }
});
