/**
 * Render Layer — `WaterWebGLRenderer` (View 2: Dive-Follow Abyssal Camera)
 *
 * Visual Choreography:
 * 1. Full-size Ray-Traced 3D Translucent Brushed-Chrome Sphere stays rolling at screen center
 * 2. Unbounded Abyssal Darkening (`uDiveDarkness`): surrounding turquoise pool & sunlit caustics
 *    sink away into deep midnight ocean trench darkness as you press infinitely deeper
 * 3. Radially Inward Imploding Water-Pressure Waves: concentric high-pressure ripples rush
 *    from the outer dark edges inward toward the rolling sphere, accelerating with depth
 * 4. Surface Breach Burst (`uBreachBurst`): releasing shoots instantly out of the dark abyss
 *    back into bright sunlit caustics with an outward tsunami shockwave!
 */

import { POOL_TUNING } from '../config/tuning.js';

const QUAD_VS = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const DROP_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uState;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uStrength;
uniform float uAspect;
uniform int uIsRing;
out vec4 fragColor;

void main() {
  vec4 info = texture(uState, vUv);
  vec2 delta = (vUv - uCenter) * vec2(uAspect, 1.0);
  float dist = length(delta);

  if (uIsRing == 1) {
    float band = abs(dist - uRadius);
    float width = max(0.02, uRadius * 0.36);
    if (band < width) {
      float w = 0.5 + 0.5 * cos((band / width) * 3.14159265);
      info.r += w * uStrength;
    }
  } else if (dist < uRadius) {
    float drop = pow(max(0.0, 1.0 - dist / uRadius), 1.6);
    drop = 0.5 - cos(drop * 3.14159265) * 0.5;
    info.r += drop * uStrength;
  }

  info.r = clamp(info.r, -3.0, 3.0);
  fragColor = info;
}
`;

const UPDATE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uState;
uniform vec2 uTexel;
uniform float uDamping;
out vec4 fragColor;

void main() {
  vec4 info = texture(uState, vUv);

  float left  = texture(uState, vec2(max(uTexel.x * 0.5, vUv.x - uTexel.x), vUv.y)).r;
  float right = texture(uState, vec2(min(1.0 - uTexel.x * 0.5, vUv.x + uTexel.x), vUv.y)).r;
  float down  = texture(uState, vec2(vUv.x, max(uTexel.y * 0.5, vUv.y - uTexel.y))).r;
  float up    = texture(uState, vec2(vUv.x, min(1.0 - uTexel.y * 0.5, vUv.y + uTexel.y))).r;

  float avg = (left + right + down + up) * 0.25;
  info.g += (avg - info.r) * 1.85;
  info.g *= uDamping;
  info.r += info.g;
  info.r *= 0.9985;

  info.b = (right - left) * 0.5;
  info.a = (up - down) * 0.5;

  fragColor = info;
}
`;

const DISPLAY_FS = `#version 300 es
precision highp float;
in vec2 vUv;

uniform sampler2D uState;
uniform float uAspect;
uniform float uTime;
uniform float uRawOrbDepth;
uniform float uDiveDarkness;
uniform float uBreachBurst;
uniform float uOrbRadiusUv;
uniform float uReboundHeight;
uniform mat3  uOrbRotMatrix;

uniform float uInwardBaseSpeed;
uniform float uInwardAccel;
uniform float uRimRatio;
uniform float uRefraction;
uniform float uCausticsGain;
uniform float uFresnelGain;
uniform float uMetalReflect;
uniform float uMetalTransp;

out vec4 fragColor;

float causticPattern(vec2 p, float t) {
  vec2 uv = p * 5.2;
  float c = 0.0;
  vec2 i = uv;
  for (int n = 0; n < 3; n++) {
    float fn = float(n + 1);
    i = uv + vec2(
      cos(t * 0.72 * fn - i.x * 1.35) + sin(t * 0.58 * fn + i.y * 1.45),
      sin(t * 0.66 * fn - i.y * 1.28) + cos(t * 0.81 * fn + i.x * 1.32)
    ) * 0.65;
    c += 1.0 / max(0.18, length(vec2(uv.x / (sin(i.x + t * 0.5) + 1.6), uv.y / (cos(i.y + t * 0.45) + 1.6))));
  }
  c /= 3.0;
  return pow(clamp(c * 0.34, 0.0, 1.35), 2.8);
}

vec2 ambientSwellGradient(vec2 p, float t) {
  float gx =
    cos(p.x * 11.0 + p.y * 4.5 + t * 1.25) * 0.012 +
    cos(p.x * 23.0 - p.y * 17.0 - t * 1.85) * 0.006 +
    sin(p.x * 37.0 + p.y * 29.0 + t * 2.4) * 0.0035;
  float gy =
    sin(p.y * 10.5 - p.x * 5.2 + t * 1.15) * 0.012 +
    sin(p.y * 21.0 + p.x * 15.0 - t * 1.7) * 0.006 +
    cos(p.y * 35.0 - p.x * 27.0 + t * 2.2) * 0.0035;
  return vec2(gx, gy);
}

vec3 poolFloorTexture(vec2 p) {
  vec2 gridUv = p * vec2(12.0, 12.0);
  vec2 cell = fract(gridUv);
  float groutX = smoothstep(0.0, 0.045, cell.x) * smoothstep(1.0, 0.955, cell.x);
  float groutY = smoothstep(0.0, 0.045, cell.y) * smoothstep(1.0, 0.955, cell.y);
  float tileMask = groutX * groutY;

  vec2 tileId = floor(gridUv);
  float tileVar = fract(sin(dot(tileId, vec2(12.9898, 78.233))) * 43758.5453);

  vec3 stoneBase = mix(vec3(0.035, 0.122, 0.186), vec3(0.058, 0.178, 0.252), tileVar * 0.65 + 0.2);
  vec3 groutCol  = vec3(0.015, 0.060, 0.100);
  return mix(groutCol, stoneBase, 0.35 + 0.65 * tileMask);
}

// Chrome environment map that adapts seamlessly as the surrounding ocean dives into dark abyss!
vec3 sampleChromeEnv(vec3 reflDir, vec2 wavePerturb, float darkness, float breach) {
  vec3 d = normalize(reflDir + vec3(wavePerturb * 0.45, 0.0));
  float elev = d.y;

  vec3 surfaceZenith  = vec3(0.94, 0.98, 1.00) + vec3(0.25, 0.35, 0.4) * breach;
  vec3 surfaceHorizon = vec3(0.05, 0.13, 0.22);
  vec3 surfaceNadir   = vec3(0.14, 0.50, 0.68);

  // In the deep abyss, environment becomes dramatic high-contrast cold metallic rim-lit dark indigo
  vec3 abyssZenith  = vec3(0.42, 0.72, 0.92);
  vec3 abyssHorizon = vec3(0.01, 0.03, 0.07);
  vec3 abyssNadir   = vec3(0.03, 0.14, 0.26);

  vec3 zenith  = mix(surfaceZenith,  abyssZenith,  darkness * 0.82);
  vec3 horizon = mix(surfaceHorizon, abyssHorizon, darkness * 0.92);
  vec3 nadir   = mix(surfaceNadir,   abyssNadir,   darkness * 0.88);

  vec3 env = mix(horizon, zenith, smoothstep(-0.05, 0.72, elev));
  env = mix(nadir, env, smoothstep(-0.75, -0.02, elev));

  float strip = smoothstep(0.76, 0.95, dot(d, normalize(vec3(-0.48, 0.56, 0.67))));
  env += mix(vec3(0.96, 0.99, 1.0), vec3(0.55, 0.85, 1.0), darkness) * strip * 0.82;
  return env;
}

vec3 evalOceanColumn(vec2 metricPos, vec2 refractOffset, float waveFocus, float energyLog, float darkness, float breach) {
  // As you dive infinitely deep, the pool floor recedes farther away below you and fades into abyssal blackness
  float recedeScale = 1.0 + energyLog * 0.28;
  vec2 recededPos = metricPos * recedeScale;

  vec2 floorCoordR = recededPos + refractOffset * 0.92;
  vec2 floorCoordG = recededPos + refractOffset * 1.00;
  vec2 floorCoordB = recededPos + refractOffset * 1.09;

  vec3 floorCol;
  floorCol.r = poolFloorTexture(floorCoordR).r;
  floorCol.g = poolFloorTexture(floorCoordG).g;
  floorCol.b = poolFloorTexture(floorCoordB).b;

  // Sunlit caustics fade exponentially during deep dive, then flash brilliantly on surface breach!
  float causticExtinction = exp(-uRawOrbDepth * 0.92);
  float c1 = causticPattern(floorCoordG * 0.85, uTime * 0.85);
  float c2 = causticPattern(floorCoordB * 1.25 + vec2(1.7, -0.9), -uTime * 0.65);
  vec3 causticLight = vec3(0.25, 0.80, 0.98) * c1 + vec3(0.48, 0.94, 0.90) * c2 * 0.58;
  float centerDist = length(metricPos);

  float sunBoost = 1.0 + breach * 1.15;
  floorCol += causticLight * uCausticsGain * waveFocus * causticExtinction * sunBoost * clamp(1.12 - centerDist * 0.35, 0.25, 1.25);

  // Beer-Lambert column depth grows unboundedly with uRawOrbDepth -> true deep-sea darkening!
  float colDepth = 1.0 + centerDist * 0.5 + uRawOrbDepth * 1.35;
  vec3 transmittance = exp(-colDepth * vec3(0.72, 0.26, 0.15));

  vec3 shallowScatter = vec3(0.014, 0.084, 0.156) * (1.0 + breach * 0.55);
  vec3 abyssScatter   = vec3(0.002, 0.010, 0.025);
  vec3 scatterColor   = mix(shallowScatter, abyssScatter, darkness);

  return floorCol * transmittance + scatterColor * (1.0 - transmittance);
}

void main() {
  vec2 metricPos = (vUv - 0.5) * vec2(uAspect, 1.0);
  float r = length(metricPos);
  vec2 radialDir = r > 0.0001 ? (metricPos / r) : vec2(1.0, 0.0);
  vec2 swirlDir  = vec2(-radialDir.y, radialDir.x);

  vec4 sim = texture(uState, vUv);
  float waveH = sim.r;
  vec2 simGrad = sim.ba * 3.8;
  vec2 swellGrad = ambientSwellGradient(metricPos, uTime);

  float energyLog = log2(1.0 + uRawOrbDepth * 1.85);
  float sphereR = uOrbRadiusUv * (1.0 + min(0.22, uReboundHeight * 0.32));

  // 1. Local Displaced Water Meniscus around the full-sized rolling sphere
  //    + Radially INWARD Imploding High-Pressure Waves!
  float uLocal = r / max(0.04, sphereR * 1.65);
  float ampPit = 0.05 + 0.34 * min(2.2, energyLog);
  float ampRim = ampPit * uRimRatio * 1.55;
  float expInner = exp(-uLocal * uLocal);
  float expOuter = exp(-0.56 * uLocal * uLocal);
  float dHdu = ampPit * (2.0 * uLocal) * expInner + ampRim * (2.0 * uLocal - 1.12 * uLocal * uLocal * uLocal) * expOuter;
  float dHdr = dHdu / max(0.04, sphereR * 1.65);

  // Radially INWARD imploding pressure ripples: phase = k * r + omega * t  => dr/dt = -omega/k < 0!
  float implosionGrad = 0.0;
  float implosionCrestGlow = 0.0;
  if (uRawOrbDepth > 0.02) {
    float inwardSpeed = uInwardBaseSpeed + energyLog * uInwardAccel;
    float ringFreq = 24.0 + energyLog * 13.5;
    float angle = atan(metricPos.y, metricPos.x);

    float p1 = r * ringFreq + uTime * inwardSpeed;
    float p2 = r * (ringFreq * 1.62) + uTime * (inwardSpeed * 1.35) + angle * 2.0;
    float waveVal = sin(p1) * 0.68 + sin(p2) * 0.32;
    float waveDeriv = cos(p1) * 0.68 + cos(p2) * 0.32;

    float mask = smoothstep(sphereR * 0.85, sphereR * 1.42, r) * exp(-r * 0.55);
    float strength = min(0.95, energyLog * 0.36);
    implosionGrad = waveDeriv * mask * strength;
    implosionCrestGlow = pow(max(0.0, waveVal), 3.0) * mask * min(1.0, energyLog * 0.38);
  }

  vec2 pressureGrad =
    radialDir * (dHdr * 0.42 + implosionGrad * 0.58) +
    swirlDir * (min(0.28, energyLog * 0.09) * exp(-r * 2.4) * sin(atan(metricPos.y, metricPos.x) * 3.0 + uTime * 6.5));

  vec2 totalSurfaceGrad = simGrad * (1.0 - uDiveDarkness * 0.35) + swellGrad + pressureGrad;
  vec3 waterNormal = normalize(vec3(-totalSurfaceGrad.x * 2.45, -totalSurfaceGrad.y * 2.45, 1.0));
  vec3 viewDir = normalize(vec3(-metricPos * 0.35, 1.0));

  // 2. Ocean Column Shading (Surface Turquoise -> Deep Abyssal Black-Blue)
  vec2 refractOffset = waterNormal.xy * uRefraction;
  float waveFocus = clamp(1.0 + (waveH + length(simGrad) * 0.95) * 1.35, 0.35, 2.2);
  vec3 waterBodyColor = evalOceanColumn(
    metricPos,
    refractOffset,
    waveFocus,
    energyLog,
    uDiveDarkness,
    uBreachBurst
  );

  // Subtle cold bioluminescent sheen on the inward-collapsing water pressure rings in the dark abyss
  waterBodyColor += vec3(0.11, 0.46, 0.74) * implosionCrestGlow * (0.28 + uDiveDarkness * 0.42);

  // Outward bright breach shockwave ring when shooting back into the light!
  if (uBreachBurst > 0.01) {
    float breachRadius = (1.45 - min(1.4, uBreachBurst)) * 0.62;
    float breachBand = exp(-pow((r - breachRadius) / 0.075, 2.0));
    waterBodyColor += vec3(0.42, 0.88, 1.0) * breachBand * uBreachBurst * 0.42;
  }

  // 3. Full-Size Ray-Traced 3D Translucent Brushed-Chrome Rolling Sphere at Screen Center!
  vec2 liveWaveWobble = (simGrad + swellGrad + pressureGrad * 0.35) * (0.008 + uDiveDarkness * 0.016);
  vec2 spherePos = metricPos + liveWaveWobble;
  float distToSphere = length(spherePos);

  vec3 finalColor = waterBodyColor;
  float overWaterFresnelScale = 1.0;

  if (distToSphere < sphereR) {
    vec2 sxy = spherePos / sphereR;
    float sz = sqrt(max(0.0, 1.0 - dot(sxy, sxy)));
    vec3 sNorm = normalize(vec3(sxy, sz));

    // True 3D rolling sphere coordinates
    vec3 localP = uOrbRotMatrix * sNorm;
    float theta = atan(localP.y, localP.x);
    float phi   = acos(clamp(localP.z, -1.0, 1.0));

    // Anisotropic brushed metal micro-grooves + rolling meridian bands
    float brushCoarse = sin(phi * 36.0 + sin(theta * 2.0) * 1.4);
    float brushFine   = sin(phi * 118.0 + theta * 3.0);
    float latSeam     = smoothstep(0.92, 0.995, abs(cos(phi * 2.0)));
    float lonSeam     = smoothstep(0.94, 0.997, abs(sin(theta * 2.0)));
    float seamGlow    = max(latSeam, lonSeam);

    vec3 localTangentPerturb = vec3(
      -sin(theta) * brushFine * 0.036,
       cos(theta) * brushFine * 0.036,
       brushCoarse * 0.044
    );
    vec3 metalNorm = normalize(sNorm + transpose(uOrbRotMatrix) * localTangentPerturb);

    // (a) Translucent Glass-Metal Core magnifying ocean light & pressure ripples behind the sphere
    vec2 lensOffset = -metalNorm.xy * sphereR * 1.38 + refractOffset * 0.5;
    vec3 magnifiedCore = evalOceanColumn(
      metricPos + lensOffset,
      refractOffset * 0.6,
      waveFocus * 1.45,
      energyLog * 0.7,
      uDiveDarkness * 0.82,
      uBreachBurst
    );
    magnifiedCore = magnifiedCore * vec3(1.25, 1.36, 1.48) +
      mix(vec3(0.07, 0.22, 0.34), vec3(0.03, 0.12, 0.24), uDiveDarkness) * (0.6 + 0.4 * brushCoarse);
    magnifiedCore += vec3(0.42, 0.86, 1.0) * seamGlow * (0.28 + uDiveDarkness * 0.22);

    // (b) Liquid-Chrome Metallic Reflection (stays gleaming & sculptural even in pitch-dark abyss!)
    vec3 sReflDir = reflect(-viewDir, metalNorm);
    vec3 chromeRefl = sampleChromeEnv(sReflDir, totalSurfaceGrad, uDiveDarkness, uBreachBurst);
    chromeRefl *= 0.88 + 0.16 * brushCoarse + 0.08 * brushFine;

    vec3 keyLight = normalize(vec3(-0.34, 0.48, 0.81));
    vec3 rimLight = normalize(vec3(0.52, -0.42, 0.74));
    float sSpec1 = pow(max(dot(metalNorm, normalize(keyLight + viewDir)), 0.0), 155.0);
    float sSpec2 = pow(max(dot(metalNorm, normalize(rimLight + viewDir)), 0.0), 82.0);
    chromeRefl += vec3(1.0) * sSpec1 * 1.38 + vec3(0.75, 0.92, 1.0) * sSpec2 * (0.68 + uDiveDarkness * 0.25);

    float chromeFresnel = mix(1.0 - uMetalTransp, 0.985, pow(1.0 - sz, 1.82)) * uMetalReflect;
    vec3 sphereSurfaceCol = mix(magnifiedCore, chromeRefl, clamp(chromeFresnel, 0.0, 0.96));

    // High-pressure meniscus rim glow where imploding water waves slam against the rolling sphere!
    float edgeDist = length(sxy);
    float meniscus = smoothstep(0.83, 0.97, edgeDist) * smoothstep(1.0, 0.95, edgeDist);
    sphereSurfaceCol += vec3(0.65, 0.92, 1.0) * meniscus * (0.48 + min(0.5, energyLog * 0.18));

    float sphereMask = smoothstep(sphereR, sphereR * 0.965, distToSphere);
    finalColor = mix(waterBodyColor, sphereSurfaceCol, sphereMask);
    overWaterFresnelScale = mix(1.0, 0.12 + uDiveDarkness * 0.22, sphereMask);
  } else {
    float haloDist = (distToSphere - sphereR) / max(0.02, sphereR);
    float contactShadow = exp(-haloDist * 3.2) * 0.26;
    finalColor *= 1.0 - contactShadow;
  }

  // 4. Water Surface Fresnel & Specular Glints (dimming outside into abyssal pressure tunnel during dive)
  float cosTheta = clamp(dot(waterNormal, viewDir), 0.0, 1.0);
  float fresnel = 0.03 + 0.97 * pow(1.0 - cosTheta, 4.2);
  vec3 reflDir = reflect(-viewDir, waterNormal);
  float skyHorizon = clamp(reflDir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 surfaceSky = mix(vec3(0.08, 0.22, 0.38), vec3(0.38, 0.68, 0.92), pow(skyHorizon, 1.4));
  vec3 abyssSky   = mix(vec3(0.005, 0.02, 0.05), vec3(0.06, 0.20, 0.36), pow(skyHorizon, 1.8));
  vec3 skyColor   = mix(surfaceSky, abyssSky, uDiveDarkness * 0.9);

  finalColor = mix(
    finalColor,
    skyColor,
    clamp(fresnel * uFresnelGain * overWaterFresnelScale, 0.0, 0.78)
  );

  vec3 lightDir1 = normalize(vec3(-0.32, 0.44, 0.84));
  vec3 halfVec1  = normalize(lightDir1 + viewDir);
  float spec1 = pow(max(dot(waterNormal, halfVec1), 0.0), 135.0);
  float broadSpec1 = pow(max(dot(waterNormal, halfVec1), 0.0), 22.0);

  vec3 lightDir2 = normalize(vec3(0.45, -0.35, 0.82));
  vec3 halfVec2  = normalize(lightDir2 + viewDir);
  float spec2 = pow(max(dot(waterNormal, halfVec2), 0.0), 95.0);

  float specFade = 1.0 - uDiveDarkness * 0.52 + uBreachBurst * 0.35;
  finalColor += vec3(0.88, 0.96, 1.0) * (spec1 * 0.92 + broadSpec1 * 0.08) * overWaterFresnelScale * specFade;
  finalColor += vec3(1.0, 0.86, 0.65) * (spec2 * 0.36) * overWaterFresnelScale * (1.0 - uDiveDarkness * 0.75);

  // Dynamic Abyssal Pressure Vignette: tightens inward from the screen edges as dive deepens!
  float outerEdge = mix(1.24, 0.68, uDiveDarkness);
  float vignette = smoothstep(outerEdge, 0.16, r);
  float minAmbient = mix(0.68, 0.10, uDiveDarkness);
  finalColor *= minAmbient + (1.0 - minAmbient) * vignette;

  // Filmic tone mapping
  finalColor = finalColor / (1.0 + finalColor * 0.22);
  finalColor = pow(max(finalColor, vec3(0.0)), vec3(0.94));

  fragColor = vec4(finalColor, 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`WebGL2 Shader compile error: ${info}`);
  }
  return shader;
}

function createProgram(gl, vsSource, fsSource) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog);
    throw new Error(`WebGL2 Program link error: ${info}`);
  }
  return prog;
}

export class WaterWebGLRenderer {
  constructor(canvas, tuning = POOL_TUNING) {
    this.canvas = canvas;
    this.tuning = tuning;
    this.gl = null;
    this.fallback2d = null;
    this.cssWidth = 1280;
    this.cssHeight = 800;
    this.aspect = 1.6;

    this.rawOrbDepth = 0;
    this.diveDarkness = 0;
    this.breachBurst = 0;
    this.orbRadiusUv = 0.082;
    this.reboundHeight = 0;
    this.orbRotMatrix = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

    this.simW = tuning.water.simWidth;
    this.simH = tuning.water.simHeight;
    this.targets = [];
    this.readIdx = 0;

    this.init();
  }

  init() {
    const gl = this.canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });

    if (!gl || !gl.getExtension('EXT_color_buffer_float')) {
      this.initFallback2D();
      return;
    }

    try {
      this.gl = gl;
      this.dropProg = createProgram(gl, QUAD_VS, DROP_FS);
      this.updateProg = createProgram(gl, QUAD_VS, UPDATE_FS);
      this.displayProg = createProgram(gl, QUAD_VS, DISPLAY_FS);

      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
        gl.STATIC_DRAW
      );

      for (const prog of [this.dropProg, this.updateProg, this.displayProg]) {
        const loc = gl.getAttribLocation(prog, 'aPos');
        if (loc >= 0) {
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
        }
      }

      this.targets = [this.createSimTarget(gl), this.createSimTarget(gl)];
      this.resize(window.innerWidth, window.innerHeight);

      this.dropRipple(0.35, 0.42, 0.06, 0.24);
      this.dropRipple(0.66, 0.58, 0.07, 0.22);
    } catch (err) {
      console.warn('WebGL2 water shader fallback:', err);
      this.gl = null;
      this.initFallback2D();
    }
  }

  createSimTarget(gl) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, this.simW, this.simH, 0, gl.RGBA, gl.HALF_FLOAT, null);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      throw new Error(`Incomplete RGBA16F FBO: ${status}`);
    }
    return { tex, fbo };
  }

  initFallback2D() {
    this.fallback2d = {
      ctx: this.canvas.getContext('2d'),
      rings: [],
    };
    this.resize(window.innerWidth, window.innerHeight);
  }

  resize(cssWidth, cssHeight) {
    this.cssWidth = Math.max(320, cssWidth);
    this.cssHeight = Math.max(320, cssHeight);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.floor(this.cssWidth * dpr);
    const h = Math.floor(this.cssHeight * dpr);
    this.canvas.width = w;
    this.canvas.height = h;
    this.aspect = w / h;
  }

  dropRipple(normX, normY, radius = 0.035, strength = 0.32, isRing = false) {
    if (!Number.isFinite(normX) || !Number.isFinite(normY)) return;

    if (!this.gl) {
      if (this.fallback2d && this.fallback2d.rings.length < 40) {
        this.fallback2d.rings.push({ x: normX, y: normY, r: 10, alpha: Math.min(0.85, Math.abs(strength)) });
      }
      return;
    }

    const gl = this.gl;
    const src = this.targets[this.readIdx];
    const dst = this.targets[1 - this.readIdx];

    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, this.simW, this.simH);
    gl.useProgram(this.dropProg);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(gl.getUniformLocation(this.dropProg, 'uState'), 0);
    gl.uniform2f(gl.getUniformLocation(this.dropProg, 'uCenter'), normX, 1.0 - normY);
    gl.uniform1f(gl.getUniformLocation(this.dropProg, 'uRadius'), radius);
    gl.uniform1f(gl.getUniformLocation(this.dropProg, 'uStrength'), strength);
    gl.uniform1f(gl.getUniformLocation(this.dropProg, 'uAspect'), this.aspect);
    gl.uniform1i(gl.getUniformLocation(this.dropProg, 'uIsRing'), isRing ? 1 : 0);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.readIdx = 1 - this.readIdx;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  injectDisplacedRimWave() {
    this.dropRipple(0.5, 0.5, this.orbRadiusUv * 1.45, 0.24, true);
  }

  triggerExplosionWave(energyLog = 1.2) {
    const amp = Math.min(1.15, 0.58 + energyLog * 0.24);
    this.dropRipple(0.5, 0.5, 0.12, amp, true);
    this.dropRipple(0.5, 0.5, 0.055, -amp * 0.45, false);
  }

  syncOrbFromWorld(orb) {
    this.rawOrbDepth = Math.max(0, orb.rawDepth);
    this.diveDarkness = Math.max(0, Math.min(1, orb.diveDarkness || 0));
    this.breachBurst = Math.max(0, orb.breachBurst || 0);
    this.orbRadiusUv = orb.apparentRadiusPx / Math.max(320, this.cssHeight);
    this.reboundHeight = Math.max(0, orb.reboundHeight);
    this.orbRotMatrix.set(orb.rotMatrix);
  }

  stepSimulation() {
    const gl = this.gl;
    gl.useProgram(this.updateProg);
    gl.bindVertexArray(this.vao);
    gl.viewport(0, 0, this.simW, this.simH);

    gl.uniform2f(
      gl.getUniformLocation(this.updateProg, 'uTexel'),
      1.0 / this.simW,
      1.0 / this.simH
    );
    gl.uniform1f(
      gl.getUniformLocation(this.updateProg, 'uDamping'),
      this.tuning.water.waveDamping
    );

    for (let step = 0; step < 2; step += 1) {
      const src = this.targets[this.readIdx];
      const dst = this.targets[1 - this.readIdx];
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(gl.getUniformLocation(this.updateProg, 'uState'), 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      this.readIdx = 1 - this.readIdx;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  render(timeSec = 0) {
    if (!this.gl) {
      this.renderFallback2D();
      return;
    }

    this.stepSimulation();

    const gl = this.gl;
    const p = this.displayProg;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(p);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.targets[this.readIdx].tex);
    gl.uniform1i(gl.getUniformLocation(p, 'uState'), 0);
    gl.uniform1f(gl.getUniformLocation(p, 'uAspect'), this.aspect);
    gl.uniform1f(gl.getUniformLocation(p, 'uTime'), timeSec);
    gl.uniform1f(gl.getUniformLocation(p, 'uRawOrbDepth'), this.rawOrbDepth);
    gl.uniform1f(gl.getUniformLocation(p, 'uDiveDarkness'), this.diveDarkness);
    gl.uniform1f(gl.getUniformLocation(p, 'uBreachBurst'), this.breachBurst);
    gl.uniform1f(gl.getUniformLocation(p, 'uOrbRadiusUv'), this.orbRadiusUv);
    gl.uniform1f(gl.getUniformLocation(p, 'uReboundHeight'), this.reboundHeight);
    gl.uniformMatrix3fv(gl.getUniformLocation(p, 'uOrbRotMatrix'), false, this.orbRotMatrix);

    gl.uniform1f(gl.getUniformLocation(p, 'uInwardBaseSpeed'), this.tuning.orb.inwardWaveBaseSpeed ?? 4.8);
    gl.uniform1f(gl.getUniformLocation(p, 'uInwardAccel'), this.tuning.orb.inwardWaveAccel ?? 2.9);
    gl.uniform1f(gl.getUniformLocation(p, 'uRimRatio'), this.tuning.orb.displacedRimRatio);
    gl.uniform1f(gl.getUniformLocation(p, 'uRefraction'), this.tuning.water.refractionStrength);
    gl.uniform1f(gl.getUniformLocation(p, 'uCausticsGain'), this.tuning.water.causticsIntensity);
    gl.uniform1f(gl.getUniformLocation(p, 'uFresnelGain'), this.tuning.water.fresnelSkyGlow);
    gl.uniform1f(gl.getUniformLocation(p, 'uMetalReflect'), this.tuning.water.metalReflectivity);
    gl.uniform1f(gl.getUniformLocation(p, 'uMetalTransp'), this.tuning.water.metalTransparency);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  renderFallback2D() {
    if (!this.fallback2d?.ctx) return;
    const { ctx, rings } = this.fallback2d;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.7);
    grad.addColorStop(0, this.diveDarkness > 0.4 ? '#041424' : '#0c3b5e');
    grad.addColorStop(1, '#020812');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const r = Math.max(24, this.orbRadiusUv * h);
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.65)';
    ctx.fill();

    for (let i = rings.length - 1; i >= 0; i -= 1) {
      const ring = rings[i];
      ring.r += 5.5;
      ring.alpha *= 0.95;
      if (ring.alpha < 0.02) {
        rings.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = `rgba(125, 211, 252, ${ring.alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ring.x * w, ring.y * h, ring.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
