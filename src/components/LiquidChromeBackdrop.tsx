import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  createLiquidLobeSpecs,
  evaluateLiquidLobeState,
  getLiquidBackdropPreset,
  getLiquidDiagonalBasis,
  type LiquidSceneKey,
} from './crystalSpiralMath';

interface LiquidChromeBackdropProps {
  sceneKey: LiquidSceneKey;
}

const LIQUID_BACKDROP_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

/**
 * Seamless Infinite-Loop Smoked-Obsidian Semi-Chromatic Liquid Shader.
 *
 * - Strictly unidirectional, ultra-slow laminar flow with C^1-continuous traveling waves
 *   and zero-at-endpoints offscreen swells (mathematically ZERO tirones / wrap jumps).
 * - Reduced, clean chrome glare: polished dark liquid onyx & satin-mercury reflections
 *   with understated semi-chromatic pearl/slate sheen harmonizing seamlessly into #050507.
 * - Dynamically positioned & rotated per screen via smoothly damped uniforms.
 */
const LIQUID_BACKDROP_FRAG = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform vec2 uResolution;
  uniform float uTime;
  uniform vec2 uPointer;
  uniform vec2 uDiagDir;
  uniform vec2 uDiagPerp;
  uniform vec2 uOffset;
  uniform float uScale;
  uniform float uChromaScale;
  uniform float uBottomFade;
  uniform vec3 uLobesLocal[4]; // x: along, y: across, z: depth
  uniform vec2 uLobesMeta[4];  // x: effectiveRadius (0 at wrap!), y: elongation

  float smin(float a, float b, float k) {
    float h = clamp(0.5 + 0.5 * (b - a) / max(0.0001, k), 0.0, 1.0);
    return mix(b, a, h) - k * h * (1.0 - h);
  }

  float sdLocalFluidSwell(float diagCoord, float perpCoord, float z, vec3 localPos, float r, float elong) {
    vec3 q = vec3(diagCoord - localPos.x, perpCoord - localPos.y, z - localPos.z);
    vec3 warped = vec3(q.x / elong, q.y * 1.12, q.z * 1.62);
    return (length(warped) - r) * 0.58;
  }

  float mapLiquid(vec3 p) {
    vec2 pLocal = (p.xy - uOffset) / max(0.5, uScale);
    float diagCoord = dot(pLocal, uDiagDir);
    float perpCoord = dot(pLocal, uDiagPerp);

    // Pure infinite continuous traveling-wave phase (zero mod/fract -> zero tirones!)
    float tSlow = uTime * 0.115;
    float flowPhase = diagCoord * 1.32 - tSlow;

    // Graceful laminar pouring S-meander
    float sCurve =
      sin(flowPhase) * 0.21 +
      sin(diagCoord * 0.64 - tSlow * 0.58 + 1.1) * 0.13;

    // Smooth undulating liquid sheet depth
    float zSheet =
      cos(flowPhase * 0.82 + 0.35) * 0.095 +
      sin(perpCoord * 1.85 + diagCoord * 0.75 - tSlow * 0.85) * 0.048;

    // Whisper-subtle pointer proximity pull on hero screen only
    vec2 pointerWorld = vec2(uPointer.x * 1.65, -uPointer.y * 0.95);
    float ptrDist = length(p.xy - pointerWorld);
    float ptrPull = exp(-ptrDist * ptrDist * 1.7) * 0.055 * uBottomFade;

    // Primary pouring obsidian-liquid stream
    float widthWave =
      0.215 +
      0.058 * sin(diagCoord * 1.52 - tSlow * 1.12) +
      0.022 * cos(diagCoord * 2.45 - tSlow * 1.48) +
      ptrPull;
    vec2 sheetDelta = vec2(
      (perpCoord - sCurve) * 0.78,
      (p.z - zSheet) * 1.88
    );
    float dMain = length(sheetDelta) - widthWave;

    // Secondary slender silk-liquid current gliding in smooth cohesion
    float braidCurve = sCurve + 0.20 + sin(flowPhase * 0.96 + 1.95) * 0.21;
    float braidZ = zSheet - 0.05 + cos(flowPhase * 0.85 + 1.45) * 0.075;
    float braidWidth = 0.092 + 0.028 * sin(diagCoord * 1.95 - tSlow * 1.25 + 0.7);
    float dBraid = length(vec2((perpCoord - braidCurve) * 0.92, (p.z - braidZ) * 1.78)) - braidWidth;

    // Third delicate liquid edge filament
    float wispCurve = sCurve - 0.19 - sin(flowPhase * 0.84 + 3.85) * 0.19;
    float wispZ = zSheet + 0.045 + sin(flowPhase * 0.72 + 2.35) * 0.06;
    float wispWidth = 0.078 + 0.022 * cos(diagCoord * 2.15 - tSlow * 1.32);
    float dWisp = length(vec2((perpCoord - wispCurve) * 0.95, (p.z - wispZ) * 1.82)) - wispWidth;

    float d = smin(dMain, dBraid, 0.29);
    d = smin(d, dWisp, 0.26);

    // Seamless zero-at-endpoints elongated swells (smoothly fade in/out far offscreen -> ZERO jump)
    for (int i = 0; i < 4; i++) {
      float rEff = uLobesMeta[i].x;
      if (rEff > 0.004) {
        float dl = sdLocalFluidSwell(diagCoord, perpCoord, p.z, uLobesLocal[i], rEff, uLobesMeta[i].y);
        d = smin(d, dl, min(0.32, rEff * 1.95));
      }
    }

    // Wide, uninterrupted longitudinal liquid currents (strictly stretched along flow, zero dimples/bubbles)
    float warp = sin(diagCoord * 1.08 - tSlow * 0.90) * 1.25 + cos(diagCoord * 0.58 - tSlow * 0.52) * 0.68;
    float fold1 = sin(perpCoord * 2.5 + warp - tSlow * 0.42) * 0.022;
    float fold2 = sin(perpCoord * 1.45 - warp * 0.42 - tSlow * 0.32) * 0.014;
    d += fold1 + fold2;

    return d * uScale;
  }

  vec3 calcNormal(vec3 p) {
    const float e = 0.0022;
    vec2 h = vec2(e, -e);
    return normalize(
      h.xyy * mapLiquid(p + h.xyy) +
      h.yyx * mapLiquid(p + h.yyx) +
      h.yxy * mapLiquid(p + h.yxy) +
      h.xxx * mapLiquid(p + h.xxx)
    );
  }

  // Understated, refined semi-chromatic slate/pearl palette (less saturated, cleaner on black)
  vec3 evalSubtleSemiChroma(float t) {
    vec3 a = vec3(0.52, 0.54, 0.60);
    vec3 b = vec3(0.20, 0.18, 0.24);
    vec3 c = vec3(1.0, 1.0, 1.0);
    vec3 d = vec3(0.08, 0.22, 0.40);
    return a + b * cos(6.28318 * (c * t + d));
  }

  // Clean Low-Glare Smoked-Obsidian Liquid Reflection Map
  // Soft satin-mercury luminance (reduced bright white chrome glare, zero O-ring bubbles)
  vec3 sampleCleanObsidianStudio(vec3 rDir, float fresnel, float flowShift) {
    vec3 d = normalize(rDir);

    // Pitch-black obsidian studio negative fill
    vec3 env = vec3(0.008, 0.009, 0.013);

    float diagBand = d.y * 0.78 + d.x * 0.46 + sin(d.z * 1.9) * 0.05;
    float counterBand = d.y * 0.58 - d.x * 0.70;
    vec3 pearlCol = evalSubtleSemiChroma(fresnel * 0.72 + counterBand * 0.28 + flowShift);

    // 1. Refined satin-silver upper reflection sheet (toned down for a clean, low-glare look)
    float skySheet = smoothstep(0.38, 0.80, diagBand);
    env += mix(vec3(0.86, 0.89, 0.96), pearlCol * 1.15, 0.34) * skySheet * (1.08 * uChromaScale);

    // 2. Smooth semi-chromatic satin glaze across the dark liquid mid-body
    float midSheet = smoothstep(-0.14, 0.14, diagBand) * (1.0 - smoothstep(0.22, 0.44, diagBand));
    env += mix(vec3(0.46, 0.50, 0.58), pearlCol * 0.92, 0.62) * midSheet * (0.76 * uChromaScale);

    // 3. Subtle counter-axis metallic sheen accentuating longitudinal liquid motion
    float sideSheet = smoothstep(0.28, 0.64, counterBand);
    env += mix(vec3(0.58, 0.62, 0.72), pearlCol * 0.98, 0.52) * sideSheet * (0.58 * uChromaScale);

    // 4. Deep obsidian under-reflection keeping lower folds melted cleanly into black
    float underFill = smoothstep(-0.26, -0.78, diagBand);
    env += mix(vec3(0.035, 0.042, 0.064), pearlCol * 0.18, 0.55) * underFill;

    return env;
  }

  void main() {
    vec2 uv = (gl_FragCoord.xy - 0.5 * uResolution) / max(1.0, uResolution.y);
    vec3 bgCol = vec3(0.0196, 0.0196, 0.0275); // Pure #050507 obsidian black

    vec3 ro = vec3(uPointer.x * 0.07 * uBottomFade, -uPointer.y * 0.05 * uBottomFade, 3.65);
    vec3 rd = normalize(vec3(uv * 1.42, -1.65));

    // Fast analytical corridor check on the z=0 focal plane
    float planeT = -ro.z / rd.z;
    vec2 approxHit = ro.xy + rd.xy * planeT;
    vec2 approxLocal = (approxHit - uOffset) / max(0.5, uScale);
    if (abs(dot(approxLocal, uDiagPerp)) > 1.28) {
      gl_FragColor = vec4(bgCol, 1.0);
      return;
    }

    float t = 2.15;
    float tMax = 5.05;
    bool hit = false;
    float minDist = 10.0;

    for (int i = 0; i < 60; i++) {
      vec3 p = ro + rd * t;
      float d = mapLiquid(p);
      minDist = min(minDist, d);
      if (d < 0.0018) {
        hit = true;
        break;
      }
      t += d * 0.80;
      if (t > tMax) break;
    }

    if (!hit) {
      float aaFeather = exp(-minDist * 52.0) * 0.012 * uChromaScale;
      vec3 subtleTint = evalSubtleSemiChroma(dot(approxLocal, uDiagDir) * 0.24 - uTime * 0.010);
      vec3 missCol = bgCol + subtleTint * aaFeather;
      float ctaMask = mix(1.0, smoothstep(0.11, 0.30, vUv.y), uBottomFade);
      missCol = mix(bgCol, missCol, ctaMask);
      gl_FragColor = vec4(missCol, 1.0);
      return;
    }

    vec3 p = ro + rd * t;
    vec3 N = calcNormal(p);
    vec3 V = -rd;
    float ndv = clamp(dot(N, V), 0.0, 1.0);

    // Restrained liquid-onyx Fresnel & recessed satin rim
    float fresnel = 0.08 + 0.82 * pow(1.0 - ndv, 3.0);
    float innerRim = pow(1.0 - ndv, 3.6) * smoothstep(0.05, 0.28, ndv);
    vec3 R = reflect(-V, N);

    vec2 hitLocal = (p.xy - uOffset) / max(0.5, uScale);
    float diagFlowCoord = dot(hitLocal, uDiagDir) * 0.18 - uTime * 0.012;
    vec3 envRefl = sampleCleanObsidianStudio(R, fresnel, diagFlowCoord);
    vec3 semiChroma = evalSubtleSemiChroma(pow(1.0 - ndv, 1.15) * 0.72 + diagFlowCoord + N.x * 0.16);

    // Deep smoked-obsidian liquid core
    vec3 darkCore = vec3(0.012, 0.013, 0.018);
    vec3 col = mix(darkCore, envRefl, 0.52 + 0.44 * fresnel);

    // Understated semi-chromatic pearl satin glaze (reduced glare, cleaner tone)
    col = mix(col, col * (0.78 + semiChroma * 0.44), 0.42);
    col += mix(vec3(0.68, 0.72, 0.82), semiChroma, 0.55) * innerRim * (0.48 * uChromaScale);

    // Clean, softer liquid speculars (zero harsh hot-white chrome burn)
    vec3 L1 = normalize(vec3(-0.36 + uPointer.x * 0.10 * uBottomFade, 0.84 - uPointer.y * 0.08 * uBottomFade, 0.66));
    vec3 L2 = normalize(vec3(0.74, 0.24, 0.60));
    float specSatin = pow(max(dot(N, normalize(L1 + V)), 0.0), 96.0);
    float specBroad = pow(max(dot(N, normalize(L1 + V)), 0.0), 26.0);
    float specSide = pow(max(dot(N, normalize(L2 + V)), 0.0), 64.0);

    col += vec3(0.84, 0.87, 0.94) * specSatin * (0.46 * uChromaScale);
    col += mix(vec3(0.60, 0.65, 0.74), semiChroma, 0.48) * specBroad * (0.14 * uChromaScale);
    col += mix(vec3(0.72, 0.76, 0.84), semiChroma, 0.48) * specSide * (0.30 * uChromaScale);

    // Silky anti-aliased obsidian silhouette fade into #050507
    float edgeSoftness = smoothstep(0.02, 0.28, ndv);
    col = mix(bgCol, col, edgeSoftness);

    // Clean filmic tone curve
    col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
    col = pow(clamp(col, 0.0, 1.0), vec3(0.98));

    // Bottom readability clearance active strictly on the Start Screen
    float ctaMask = mix(1.0, smoothstep(0.11, 0.30, vUv.y), uBottomFade);
    col = mix(bgCol, col, ctaMask);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const LiquidChromeBackdrop: React.FC<LiquidChromeBackdropProps> = ({ sceneKey }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneKeyRef = useRef<LiquidSceneKey>(sceneKey);
  const [webglFallback, setWebglFallback] = useState(false);

  sceneKeyRef.current = sceneKey;
  const activePreset = getLiquidBackdropPreset(sceneKey);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isSoftwareGl = detectSoftwareWebGL();

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: false,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const basePixelRatio = isSoftwareGl ? 1.0 : Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(basePixelRatio);
    renderer.setSize(width, height);
    renderer.setClearColor(0x050507, 1);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const initialPreset = getLiquidBackdropPreset(sceneKeyRef.current);
    const initialBasis = getLiquidDiagonalBasis(initialPreset.angleRad);
    const lobeSpecs = createLiquidLobeSpecs();

    // Pre-allocated uniform arrays (zero per-frame allocations -> silky smooth FPS)
    const lobesLocal = lobeSpecs.map(() => new THREE.Vector3());
    const lobesMeta = lobeSpecs.map((s) => new THREE.Vector2(s.radius, s.elongation));
    const resolutionUniform = new THREE.Vector2(width * basePixelRatio, height * basePixelRatio);
    const pointerUniform = new THREE.Vector2(0, 0);
    const diagDirUniform = new THREE.Vector2(initialBasis.dir.x, initialBasis.dir.y);
    const diagPerpUniform = new THREE.Vector2(initialBasis.perp.x, initialBasis.perp.y);
    const offsetUniform = new THREE.Vector2(initialPreset.offsetX, initialPreset.offsetY);

    // Smoothly damped state matching current screen preset
    let curAngle = initialPreset.angleRad;
    let curOffsetX = initialPreset.offsetX;
    let curOffsetY = initialPreset.offsetY;
    let curScale = initialPreset.scale;
    let curChromaScale = initialPreset.chromaScale;
    let curBottomFade = initialPreset.bottomFade;

    const liquidMaterial = new THREE.ShaderMaterial({
      vertexShader: LIQUID_BACKDROP_VERT,
      fragmentShader: LIQUID_BACKDROP_FRAG,
      uniforms: {
        uResolution: { value: resolutionUniform },
        uTime: { value: 0 },
        uPointer: { value: pointerUniform },
        uDiagDir: { value: diagDirUniform },
        uDiagPerp: { value: diagPerpUniform },
        uOffset: { value: offsetUniform },
        uScale: { value: curScale },
        uChromaScale: { value: curChromaScale },
        uBottomFade: { value: curBottomFade },
        uLobesLocal: { value: lobesLocal },
        uLobesMeta: { value: lobesMeta },
      },
      depthWrite: false,
      depthTest: false,
    });

    const quadGeo = new THREE.PlaneGeometry(2, 2);
    const quadMesh = new THREE.Mesh(quadGeo, liquidMaterial);
    scene.add(quadMesh);

    const targetPointer = new THREE.Vector2(0, 0);
    const onPointerMove = (e: PointerEvent) => {
      targetPointer.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      targetPointer.y = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      if (!renderer || !container) return;
      const nw = Math.max(1, container.clientWidth);
      const nh = Math.max(1, container.clientHeight);
      renderer.setSize(nw, nh);
      resolutionUniform.set(nw * basePixelRatio, nh * basePixelRatio);
    };
    window.addEventListener('resize', onResize);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFallback(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const initialTimeOffset = (() => {
      try {
        const raw = new URLSearchParams(window.location.search).get('t');
        const parsed = raw !== null ? Number(raw) : 0;
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
      } catch {
        return 0;
      }
    })();

    let disposed = false;
    let rafId = 0;
    let timerId = 0;
    let elapsed = initialTimeOffset;
    let lastTs = performance.now();

    const updateScene = (timeSec: number, dt: number) => {
      const target = getLiquidBackdropPreset(sceneKeyRef.current);

      // Frame-rate independent exponential damping for silky transitions between screens
      const damp = dt > 0 ? 1 - Math.exp(-3.2 * dt) : 1;
      const ptrDamp = dt > 0 ? 1 - Math.exp(-3.8 * dt) : 1;

      pointerUniform.x += (targetPointer.x - pointerUniform.x) * ptrDamp;
      pointerUniform.y += (targetPointer.y - pointerUniform.y) * ptrDamp;

      curAngle += (target.angleRad - curAngle) * damp;
      curOffsetX += (target.offsetX - curOffsetX) * damp;
      curOffsetY += (target.offsetY - curOffsetY) * damp;
      curScale += (target.scale - curScale) * damp;
      curChromaScale += (target.chromaScale - curChromaScale) * damp;
      curBottomFade += (target.bottomFade - curBottomFade) * damp;

      const cosA = Math.cos(curAngle);
      const sinA = Math.sin(curAngle);
      diagDirUniform.set(cosA, sinA);
      diagPerpUniform.set(-sinA, cosA);
      offsetUniform.set(curOffsetX, curOffsetY);

      liquidMaterial.uniforms.uTime.value = timeSec;
      liquidMaterial.uniforms.uScale.value = curScale;
      liquidMaterial.uniforms.uChromaScale.value = curChromaScale;
      liquidMaterial.uniforms.uBottomFade.value = curBottomFade;

      // Update seamless zero-at-endpoints swells (zero allocations)
      for (let i = 0; i < lobeSpecs.length; i++) {
        const st = evaluateLiquidLobeState(lobeSpecs[i], timeSec);
        lobesLocal[i].set(st.position.x, st.position.y, st.position.z);
        lobesMeta[i].set(st.effectiveRadius, lobeSpecs[i].elongation);
      }
    };

    const afterDraw = (cb: () => void) => {
      if (!renderer || disposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          timerId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          timerId = window.setTimeout(cb, 85);
        }
      };
      timerId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed || !renderer) return;
      const now = performance.now();
      // Clamp dt tightly so tab-switches never cause a sudden animation lurch
      const dt = Math.min(0.033, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      if (!prefersReducedMotion) {
        elapsed += dt;
      }
      updateScene(elapsed, dt);
      renderer.render(scene, camera);

      if (!prefersReducedMotion) {
        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          rafId = window.requestAnimationFrame(tick);
        }
      }
    };

    updateScene(elapsed, 0);
    renderer.render(scene, camera);
    if (!prefersReducedMotion) {
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    }

    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (timerId) window.clearTimeout(timerId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      if (renderer) {
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      }
      quadGeo.dispose();
      liquidMaterial.dispose();
      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      }
    };
  }, []);

  const isBlurred = activePreset.blurPx > 0;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#050507]"
    >
      {/* Dedicated WebGL canvas mount — smoothly blurred & slightly scaled on workspace screens */}
      <div
        ref={containerRef}
        className="absolute inset-0 h-full w-full transition-[filter,transform] duration-700 ease-out will-change-transform"
        style={{
          filter: isBlurred ? `blur(${activePreset.blurPx}px)` : 'none',
          transform: isBlurred ? 'scale(1.12)' : 'scale(1)',
        }}
      />

      {/* Graceful fallback if WebGL is unavailable */}
      {webglFallback && (
        <div
          className="absolute inset-0 transition-[filter,opacity] duration-700"
          style={{
            filter: isBlurred ? `blur(${activePreset.blurPx}px)` : 'none',
            background:
              'linear-gradient(135deg, #050507 20%, #191b24 46%, #454a58 53%, #14161e 68%, #050507 90%)',
          }}
        />
      )}

      {/* Measured dark obsidian veil on workspace screens so foreground data stays effortless to read */}
      <div
        className="absolute inset-0 bg-[#050507] transition-opacity duration-700 ease-out"
        style={{ opacity: activePreset.dimOpacity }}
      />
    </div>
  );
};
