/**
 * Render Layer — `WaterWebGLRenderer`
 * WebGL2 Optical Heightfield Water + Archimedes Displaced Water Crater +
 * Ray-Traced 3D Translucent Brushed-Chrome Rolling Sphere.
 *
 * Key Visual Physics:
 * 1. Ping-pong RGBA16F 2D Wave Equation heightfield (propagating waves & wall reflections)
 * 2. Volume-displaced water depression: pressing the sphere infinitely deep pushes water out
 *    into a raised circular rim crest while expanding an abyssal vortex pit with depth rings
 * 3. Ray-traced 3D Translucent Metallic Sphere (`uOrbRotMatrix` 3x3 true 3D rolling):
 *    anisotropic brushed-chrome reflection + translucent caustic-magnifying core + submerged
 *    live-ripple refraction & water-tension meniscus ring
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

// Inject circular drop OR ring-shaped displaced water wave when pressing the sphere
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
    // Displaced water ring pushed outward around crater radius
    float band = abs(dist - uRadius);
    float width = max(0.02, uRadius * 0.35);
    if (band < width) {
      float w = 0.5 + 0.5 * cos((band / width) * 3.14159265);
      info.r += w * uStrength;
    }
  } else if (dist < uRadius) {
    float drop = pow(max(0.0, 1.0 - dist / uRadius), 1.6);
    drop = 0.5 - cos(drop * 3.14159265) * 0.5;
    info.r += drop * uStrength;
  }

  info.r = clamp(info.r, -3.2, 3.2);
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
uniform float uOrbRadiusUv;
uniform float uReboundHeight;
uniform float uReboundFlash;
uniform mat3  uOrbRotMatrix;

uniform float uCraterBaseR;
uniform float uCraterExpand;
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

  vec3 stoneBase = mix(vec3(0.032, 0.115, 0.175), vec3(0.054, 0.168, 0.240), tileVar * 0.65 + 0.2);
  vec3 groutCol  = vec3(0.015, 0.060, 0.100);
  return mix(groutCol, stoneBase, 0.35 + 0.65 * tileMask);
}

// Studio-like metallic chrome environment reflection lookup
vec3 sampleChromeEnv(vec3 reflDir, vec2 wavePerturb) {
  vec3 d = normalize(reflDir + vec3(wavePerturb * 0.45, 0.0));
  float elev = d.y;
  // Classic liquid-chrome contrast bands: bright overhead softbox, dark horizon reflection, cool aqua bounce
  vec3 zenith  = vec3(0.92, 0.97, 1.00);
  vec3 horizon = vec3(0.05, 0.13, 0.22);
  vec3 nadir   = vec3(0.12, 0.46, 0.64);

  vec3 env = mix(horizon, zenith, smoothstep(-0.05, 0.72, elev));
  env = mix(nadir, env, smoothstep(-0.75, -0.02, elev));

  // Secondary metallic studio light strip
  float strip = smoothstep(0.76, 0.94, dot(d, normalize(vec3(-0.48, 0.56, 0.67))));
  env += vec3(0.95, 0.98, 1.0) * strip * 0.75;
  return env;
}

vec3 evalPoolBedAndCaustics(vec2 metricPos, vec2 refractOffset, float waveFocus, float extraDepth) {
  vec2 floorCoordR = metricPos + refractOffset * 0.92;
  vec2 floorCoordG = metricPos + refractOffset * 1.00;
  vec2 floorCoordB = metricPos + refractOffset * 1.09;

  vec3 floorCol;
  floorCol.r = poolFloorTexture(floorCoordR).r;
  floorCol.g = poolFloorTexture(floorCoordG).g;
  floorCol.b = poolFloorTexture(floorCoordB).b;

  float c1 = causticPattern(floorCoordG * 0.85, uTime * 0.85);
  float c2 = causticPattern(floorCoordB * 1.25 + vec2(1.7, -0.9), -uTime * 0.65);
  vec3 causticLight = vec3(0.24, 0.78, 0.96) * c1 + vec3(0.45, 0.92, 0.88) * c2 * 0.55;
  float centerDist = length(metricPos);
  floorCol += causticLight * uCausticsGain * waveFocus * clamp(1.08 - centerDist * 0.36, 0.25, 1.2);

  float colDepth = 1.02 + centerDist * 0.52 + extraDepth;
  vec3 transmittance = exp(-colDepth * vec3(0.68, 0.21, 0.11));
  vec3 deepScatter = vec3(0.010, 0.070, 0.138);
  return floorCol * transmittance + deepScatter * (1.0 - transmittance);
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

  // 1. Archimedes Volume-Displaced Water Crater (Unbounded Depth View 1)
  float energyLog = log2(1.0 + uRawOrbDepth * 1.85);
  float craterW = max(uOrbRadiusUv * 1.45, uCraterBaseR + uCraterExpand * log(1.0 + uRawOrbDepth * 1.55));
  float u = r / max(0.03, craterW);

  // Even at rest (uRawOrbDepth == 0), the heavy sphere displaces a subtle meniscus dimple
  float ampPit = 0.045 + 0.62 * energyLog;
  float ampRim = ampPit * uRimRatio * 1.65;

  float expInner = exp(-u * u);
  float expOuter = exp(-0.56 * u * u);

  // Height displacement: deep central pit (-ampPit) + raised displaced water rim (+ampRim around u ~ 1.3)
  float displacedH = -ampPit * expInner + ampRim * (u * u) * expOuter;
  float pitDepthPositive = max(0.0, -displacedH);

  // Analytical derivative d(displacedH)/dr for accurate steep pit walls & raised rim normals
  float dHdu = ampPit * (2.0 * u) * expInner + ampRim * (2.0 * u - 1.12 * u * u * u) * expOuter;
  float dHdr = dHdu / max(0.03, craterW);

  // Concentric downward-scrolling abyssal water-wall rings when pressing deep!
  float abyssRipples = 0.0;
  if (uRawOrbDepth > 0.08 && u < 1.35) {
    float ringFreq = 16.0 + energyLog * 9.5;
    abyssRipples = sin(u * ringFreq + uTime * 5.2) * exp(-u * 1.2) * min(0.28, energyLog * 0.09);
  }

  vec2 displacementGrad =
    radialDir * (dHdr * 0.48 + abyssRipples) +
    swirlDir * (min(0.26, energyLog * 0.085) * expInner * sin(atan(metricPos.y, metricPos.x) * 3.0 - uTime * 6.0));

  vec2 totalSurfaceGrad = simGrad + swellGrad + displacementGrad;
  vec3 waterNormal = normalize(vec3(-totalSurfaceGrad.x * 2.45, -totalSurfaceGrad.y * 2.45, 1.0));
  vec3 viewDir = normalize(vec3(-metricPos * 0.35, 1.0));

  // 2. Pool floor & caustics refracted through the displaced water surface
  vec2 refractOffset = waterNormal.xy * uRefraction * (1.0 + pitDepthPositive * 0.65);
  float effectiveWaveH = waveH * exp(-pitDepthPositive * 1.2);
  float waveFocus = clamp(1.0 + (effectiveWaveH + length(simGrad) * 0.85) * 1.25 - pitDepthPositive * 0.45, 0.25, 2.0);
  vec3 waterBodyColor = evalPoolBedAndCaustics(metricPos, refractOffset, waveFocus, pitDepthPositive * 2.4);

  // Highlight the raised displaced water rim crest with subtle subsurface aqua luminance
  float rimCrestMask = clamp(displacedH * 2.2, 0.0, 1.0);
  waterBodyColor += vec3(0.10, 0.48, 0.72) * rimCrestMask * 0.22;
  waterBodyColor += vec3(0.20, 0.68, 0.92) * exp(-r * 4.2) * uReboundFlash * 0.28;

  // 3. Ray-Traced 3D Translucent Brushed-Chrome Rolling Sphere!
  float sphereR = uOrbRadiusUv * (1.0 + uReboundHeight * 0.28);
  // Overlying surface waves refract the submerged sphere's silhouette underwater!
  float submergeDepth = clamp(uRawOrbDepth * 0.42, 0.0, 1.0);
  vec2 liveWaveWobble = (simGrad + swellGrad) * (0.008 + submergeDepth * 0.036 + min(0.03, energyLog * 0.01));
  vec2 spherePos = metricPos + liveWaveWobble;
  float distToSphere = length(spherePos);

  vec3 finalColor = waterBodyColor;
  float overWaterFresnelScale = 1.0;

  if (distToSphere < sphereR) {
    vec2 sxy = spherePos / sphereR;
    float sz = sqrt(max(0.0, 1.0 - dot(sxy, sxy)));
    vec3 sNorm = normalize(vec3(sxy, sz));

    // Transform sphere normal into rolling 3D local sphere coordinates!
    vec3 localP = uOrbRotMatrix * sNorm;
    float theta = atan(localP.y, localP.x);
    float phi   = acos(clamp(localP.z, -1.0, 1.0));

    // Anisotropic brushed metal micro-grooves + rolling meridian bands
    float brushCoarse = sin(phi * 36.0 + sin(theta * 2.0) * 1.4);
    float brushFine   = sin(phi * 118.0 + theta * 3.0);
    float latSeam     = smoothstep(0.92, 0.995, abs(cos(phi * 2.0)));
    float lonSeam     = smoothstep(0.94, 0.997, abs(sin(theta * 2.0)));
    float seamGlow    = max(latSeam, lonSeam);

    // Perturb sphere normal slightly in world space for realistic brushed-chrome specular streak
    vec3 localTangentPerturb = vec3(
      -sin(theta) * brushFine * 0.035,
       cos(theta) * brushFine * 0.035,
       brushCoarse * 0.042
    );
    vec3 metalNorm = normalize(sNorm + transpose(uOrbRotMatrix) * localTangentPerturb);

    // (a) Translucent Glass-Metal Interior: magnifies & refracts underwater pool caustics behind the sphere!
    vec2 lensOffset = -metalNorm.xy * sphereR * 1.35 + refractOffset * 0.5;
    vec3 magnifiedCore = evalPoolBedAndCaustics(
      metricPos + lensOffset,
      refractOffset * 0.6,
      waveFocus * 1.45,
      pitDepthPositive * 0.9
    );
    // Tint core with cool liquid-silver cyan & subtle rolling internal sheen
    magnifiedCore = magnifiedCore * vec3(1.25, 1.35, 1.45) + vec3(0.07, 0.22, 0.34) * (0.6 + 0.4 * brushCoarse);
    magnifiedCore += vec3(0.38, 0.85, 1.0) * seamGlow * 0.28;

    // (b) Metallic Chrome Environment Reflection
    vec3 sReflDir = reflect(-viewDir, metalNorm);
    vec3 chromeRefl = sampleChromeEnv(sReflDir, totalSurfaceGrad);
    chromeRefl *= 0.88 + 0.16 * brushCoarse + 0.08 * brushFine;

    // Sharp dual metallic specular highlights on the rolling sphere
    vec3 keyLight = normalize(vec3(-0.34, 0.48, 0.81));
    vec3 rimLight = normalize(vec3(0.52, -0.42, 0.74));
    float sSpec1 = pow(max(dot(metalNorm, normalize(keyLight + viewDir)), 0.0), 150.0);
    float sSpec2 = pow(max(dot(metalNorm, normalize(rimLight + viewDir)), 0.0), 80.0);
    chromeRefl += vec3(1.0) * sSpec1 * 1.35 + vec3(0.75, 0.92, 1.0) * sSpec2 * 0.65;

    // Combine translucent core (strongest at sphere center sz~1) with metallic chrome Fresnel (strongest at rim)
    float chromeFresnel = mix(1.0 - uMetalTransp, 0.98, pow(1.0 - sz, 1.85)) * uMetalReflect;
    vec3 sphereSurfaceCol = mix(magnifiedCore, chromeRefl, clamp(chromeFresnel, 0.0, 0.96));

    // (c) Underwater Depth Attenuation as sphere plunges infinitely into the displaced water pit!
    float waterColumnOverSphere = max(0.0, uRawOrbDepth * 0.42 - uReboundHeight * 0.8);
    vec3 overTransmittance = exp(-waterColumnOverSphere * vec3(0.52, 0.16, 0.08));
    vec3 abyssTint = vec3(0.015, 0.095, 0.185);
    sphereSurfaceCol = sphereSurfaceCol * overTransmittance + abyssTint * (1.0 - overTransmittance);

    // (d) Meniscus Water-Contact Tension Ring around the sphere's submerged perimeter
    float edgeDist = length(sxy);
    float meniscus = smoothstep(0.84, 0.97, edgeDist) * smoothstep(1.0, 0.95, edgeDist);
    sphereSurfaceCol += vec3(0.68, 0.93, 1.0) * meniscus * (0.45 + 0.35 * exp(-uRawOrbDepth * 0.3));

    // Smooth anti-aliased sphere edge blend into surrounding displaced water
    float sphereMask = smoothstep(sphereR, sphereR * 0.965, distToSphere);
    finalColor = mix(waterBodyColor, sphereSurfaceCol, sphereMask);

    // When sphere is above water (uRawOrbDepth ~ 0), suppress water surface Fresnel on the exposed cap;
    // as sphere sinks underwater, let water surface Fresnel & wave glints shine RIGHT OVER the submerged sphere!
    float exposedCap = (1.0 - clamp(uRawOrbDepth * 1.1, 0.0, 1.0)) * smoothstep(0.15, 0.55, sz);
    overWaterFresnelScale = mix(1.0, 0.08, sphereMask * exposedCap);
  } else {
    // Soft underwater shadow & caustic halo right around the floating/sinking sphere
    float haloDist = (distToSphere - sphereR) / max(0.02, sphereR);
    float contactShadow = exp(-haloDist * 3.2) * 0.26 * exp(-uRawOrbDepth * 0.25);
    finalColor *= 1.0 - contactShadow;
  }

  // 4. Water Surface Fresnel Sky Reflection & Crisp Wave Crest Specular Glints
  float cosTheta = clamp(dot(waterNormal, viewDir), 0.0, 1.0);
  float fresnel = 0.03 + 0.97 * pow(1.0 - cosTheta, 4.2);
  vec3 reflDir = reflect(-viewDir, waterNormal);
  float skyHorizon = clamp(reflDir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 skyColor = mix(vec3(0.08, 0.22, 0.38), vec3(0.38, 0.68, 0.92), pow(skyHorizon, 1.4));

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

  finalColor += vec3(0.88, 0.96, 1.0) * (spec1 * 0.92 + broadSpec1 * 0.08) * overWaterFresnelScale;
  finalColor += vec3(1.0, 0.86, 0.65) * (spec2 * 0.36) * overWaterFresnelScale;

  // Pool edge depth vignette + filmic tone mapping
  float vignette = smoothstep(1.22, 0.32, r);
  finalColor *= 0.68 + 0.32 * vignette;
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
    this.orbRadiusUv = 0.08;
    this.reboundHeight = 0;
    this.reboundFlash = 0;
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

  /**
   * Inject a circular drop or displaced ring wave (`isRing = true`) into the heightfield.
   */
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

  /**
   * Push displaced water outward around the sphere rim whenever pressed deeper!
   */
  injectDisplacedRimWave(rawDepth = 0.5) {
    const craterR = Math.min(
      0.44,
      this.tuning.orb.craterBaseRadiusUv +
        this.tuning.orb.craterExpandRate * Math.log(1 + rawDepth * 1.55)
    );
    this.dropRipple(0.5, 0.5, craterR, 0.34, true);
  }

  triggerExplosionWave(energyLog = 1.2) {
    this.reboundFlash = Math.min(0.45, 0.2 + energyLog * 0.12);
    const amp = Math.min(1.05, 0.55 + energyLog * 0.22);
    this.dropRipple(0.5, 0.5, 0.11, amp, true);
    this.dropRipple(0.5, 0.5, 0.05, -amp * 0.45, false);
  }

  syncOrbFromWorld(orb) {
    this.rawOrbDepth = Math.max(0, orb.rawDepth);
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
    this.reboundFlash *= 0.91;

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
    gl.uniform1f(gl.getUniformLocation(p, 'uOrbRadiusUv'), this.orbRadiusUv);
    gl.uniform1f(gl.getUniformLocation(p, 'uReboundHeight'), this.reboundHeight);
    gl.uniform1f(gl.getUniformLocation(p, 'uReboundFlash'), this.reboundFlash);
    gl.uniformMatrix3fv(gl.getUniformLocation(p, 'uOrbRotMatrix'), false, this.orbRotMatrix);

    gl.uniform1f(gl.getUniformLocation(p, 'uCraterBaseR'), this.tuning.orb.craterBaseRadiusUv);
    gl.uniform1f(gl.getUniformLocation(p, 'uCraterExpand'), this.tuning.orb.craterExpandRate);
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
    grad.addColorStop(0, '#0c3b5e');
    grad.addColorStop(1, '#041322');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Fallback sphere circle
    const r = Math.max(20, this.orbRadiusUv * h);
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.55)';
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
