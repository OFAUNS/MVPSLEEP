/**
 * Render Layer — `WaterWebGLRenderer`
 * View ① + View ② Hybrid Abyssal Z-Axis Warp Tunnel + Dynamic Roaming 3D Chrome Sphere
 *
 * Visual Choreography:
 * 1. Dynamic `uOrbCenterUv`: Ray-traced 3D translucent brushed-chrome rolling sphere, contact shadow,
 *    expanding water crater, and Z-axis warp tunnel all track `(orb.x, orb.y)` as it ricochets & rolls home!
 * 2. View ① Perspective Sink & Expanding Funnel: Pressing expands the displaced water crater across
 *    the screen while `uOrbRadiusUv` sinks down along the Z-axis (`1.0x -> 0.38x`) and pops (`1.32x`) on breach.
 * 3. View ② Log-Polar 3D Z-Axis Warp Tunnel (`-log(r) - uTime * warpSpeed`): 3 parallax layers of
 *    spiral funnel rings, high-speed radial warp streaks, and deep-sea bioluminescent micro-bubbles
 *    rush downward into the abyssal vanishing point while the ocean darkens (`uDiveDarkness`).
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
uniform vec2  uOrbCenterUv;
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
uniform float uWarpGain;
uniform float uChargeThresh;

out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float causticPattern(vec2 p, float t) {
  vec2 uv = p * 4.6 + vec2(3.7, 2.3);
  float c = 0.0;
  vec2 i = uv;
  for (int n = 0; n < 3; n++) {
    float fn = float(n + 1);
    i = uv + vec2(
      cos(t * 0.72 * fn - i.x * 1.35) + sin(t * 0.58 * fn + i.y * 1.45),
      sin(t * 0.66 * fn - i.y * 1.28) + cos(t * 0.81 * fn + i.x * 1.32)
    ) * 0.72;
    vec2 diff = uv - i;
    c += 1.0 / max(0.28, length(vec2(
      diff.x / (sin(i.x + t * 0.5) * 0.32 + 0.88),
      diff.y / (cos(i.y + t * 0.45) * 0.32 + 0.88)
    )));
  }
  c /= 3.0;
  return pow(clamp(c * 0.34, 0.0, 1.15), 3.0);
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

vec3 sampleChromeEnv(vec3 reflDir, vec2 wavePerturb, float darkness, float breach) {
  vec3 d = normalize(reflDir + vec3(wavePerturb * 0.45, 0.0));
  float elev = d.y;

  vec3 surfaceZenith  = vec3(0.94, 0.98, 1.00) + vec3(0.25, 0.35, 0.4) * breach;
  vec3 surfaceHorizon = vec3(0.05, 0.13, 0.22);
  vec3 surfaceNadir   = vec3(0.14, 0.50, 0.68);

  vec3 abyssZenith  = vec3(0.46, 0.78, 0.96);
  vec3 abyssHorizon = vec3(0.01, 0.03, 0.08);
  vec3 abyssNadir   = vec3(0.04, 0.18, 0.34);

  vec3 zenith  = mix(surfaceZenith,  abyssZenith,  darkness * 0.82);
  vec3 horizon = mix(surfaceHorizon, abyssHorizon, darkness * 0.92);
  vec3 nadir   = mix(surfaceNadir,   abyssNadir,   darkness * 0.88);

  vec3 env = mix(horizon, zenith, smoothstep(-0.05, 0.72, elev));
  env = mix(nadir, env, smoothstep(-0.75, -0.02, elev));

  float strip = smoothstep(0.76, 0.95, dot(d, normalize(vec3(-0.48, 0.56, 0.67))));
  env += mix(vec3(0.96, 0.99, 1.0), vec3(0.58, 0.88, 1.0), darkness) * strip * 0.85;
  return env;
}

vec3 evalOceanColumn(vec2 worldMetricPos, float orbDist, float bowlCenterDepth, vec2 refractOffset, float waveFocus, float energyLog, float darkness, float breach) {
  // Pool floor recedes downward along Z-axis as you plunge deeper into the funnel
  float recedeScale = 1.0 + energyLog * 0.34;
  vec2 recededPos = worldMetricPos * recedeScale;

  vec2 floorCoordR = recededPos + refractOffset * 0.92;
  vec2 floorCoordG = recededPos + refractOffset * 1.00;
  vec2 floorCoordB = recededPos + refractOffset * 1.09;

  vec3 floorCol;
  floorCol.r = poolFloorTexture(floorCoordR).r;
  floorCol.g = poolFloorTexture(floorCoordG).g;
  floorCol.b = poolFloorTexture(floorCoordB).b;

  float causticExtinction = exp(-uRawOrbDepth * 0.82);
  float c1 = causticPattern(floorCoordG * 0.85, uTime * 0.85);
  float c2 = causticPattern(floorCoordB * 1.25 + vec2(1.7, -0.9), -uTime * 0.65);
  vec3 causticLight = vec3(0.25, 0.80, 0.98) * c1 + vec3(0.48, 0.94, 0.90) * c2 * 0.58;

  float sunBoost = 1.0 + breach * 1.18;
  floorCol += causticLight * uCausticsGain * waveFocus * causticExtinction * sunBoost * clamp(1.14 - orbDist * 0.32, 0.25, 1.25);

  float colDepth = 1.0 + orbDist * 0.45 + bowlCenterDepth + uRawOrbDepth * 1.32;
  vec3 transmittance = exp(-colDepth * vec3(0.72, 0.26, 0.15));

  vec3 shallowScatter = vec3(0.014, 0.084, 0.156) * (1.0 + breach * 0.55);
  vec3 abyssScatter   = vec3(0.002, 0.009, 0.024);
  vec3 scatterColor   = mix(shallowScatter, abyssScatter, darkness);

  return floorCol * transmittance + scatterColor * (1.0 - transmittance);
}

/**
 * 3-Layer Log-Polar Perspective Z-Axis Abyssal Warp Tunnel (View ① + ② Fusion)
 * Projects concentric funnel walls, rushing speed streaks, and deep-sea micro-bubbles plunging into uOrbCenterUv!
 */
vec3 evalAbyssWarpTunnel(vec2 orbDelta, float r, float sphereR, float energyLog, float darkness) {
  float tunnelStart = max(0.25, uChargeThresh * 0.78);
  if (uRawOrbDepth <= tunnelStart) return vec3(0.0);

  float warpMix = smoothstep(tunnelStart, tunnelStart + 0.72, uRawOrbDepth) * uWarpGain;
  float throatMask = smoothstep(sphereR * 0.88, sphereR * 1.42, r);
  if (warpMix * throatMask <= 0.001) return vec3(0.0);

  float angle = atan(orbDelta.y, orbDelta.x);
  // Perspective depth coordinate along the 3D funnel: larger logR = deeper down the Z-axis!
  float logR = -log(max(0.012, r));
  float warpSpeed = uInwardBaseSpeed * 0.78 + energyLog * (uInwardAccel * 0.92);

  // Spiral whirlpool twist tightening near the center singularity
  float twist = angle + (0.32 + energyLog * 0.40) / (r + 0.065) - uTime * (1.1 + energyLog * 0.35);

  // Layer 1: Perspective-spaced expanding/plunging water-funnel rings
  float zCoord1 = logR * (3.0 + energyLog * 0.55) - uTime * warpSpeed;
  float funnelRibs = 0.5 + 0.5 * sin(zCoord1 * 2.8 + sin(twist * 3.0) * 0.65);
  float ringGlow = pow(funnelRibs, 5.5) * exp(-r * 0.62);

  // Layer 2: High-speed radial Z-axis warp streaks (穿梭速度流線)
  float rayPhase = twist * 18.0 + sin(logR * 2.2 - uTime * 2.0) * 0.6;
  float angularFilament = pow(max(0.0, cos(rayPhase)), 12.0);
  float zStreakWave = 0.5 + 0.5 * sin(logR * 5.6 - uTime * (warpSpeed * 1.95) + sin(angle * 7.0) * 2.4);
  float speedStreaks = angularFilament * pow(zStreakWave, 3.2) * smoothstep(1.35, 0.08, r);

  // Layer 3: Rushing deep-sea bioluminescent micro-bubbles flying past into the abyss
  float sectorCount = 20.0;
  float normAngle = (angle + 3.14159265) / 6.2831853;
  float zBubbleFlow = logR * 4.4 - uTime * (warpSpeed * 1.45);
  vec2 cellId = floor(vec2(normAngle * sectorCount, zBubbleFlow));
  vec2 cellUv = fract(vec2(normAngle * sectorCount, zBubbleFlow)) - 0.5;
  float rnd = hash21(cellId);
  vec2 jitter = vec2(fract(rnd * 13.7) - 0.5, fract(rnd * 29.3) - 0.5) * 0.48;
  float bubbleDist = length((cellUv - jitter) * vec2(1.0, 0.65));
  float spark = smoothstep(0.14, 0.02, bubbleDist) * step(0.58, rnd) * smoothstep(1.2, 0.1, r);

  vec3 colRings   = vec3(0.09, 0.48, 0.78) * ringGlow * (0.55 + darkness * 0.55);
  vec3 colStreaks = mix(vec3(0.22, 0.78, 1.0), vec3(0.46, 0.58, 1.0), 0.35 * darkness) * speedStreaks * (0.48 + min(0.75, energyLog * 0.28));
  vec3 colSparks  = vec3(0.62, 0.94, 1.0) * spark * (0.42 + darkness * 0.48);

  return (colRings + colStreaks + colSparks) * warpMix * throatMask;
}

void main() {
  vec2 worldMetricPos = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec2 orbDelta = (vUv - uOrbCenterUv) * vec2(uAspect, 1.0);
  float r = length(orbDelta);
  vec2 radialDir = r > 0.0001 ? (orbDelta / r) : vec2(1.0, 0.0);
  vec2 swirlDir  = vec2(-radialDir.y, radialDir.x);

  vec4 sim = texture(uState, vUv);
  float waveH = sim.r;
  vec2 simGrad = sim.ba * 3.8;
  vec2 swellGrad = ambientSwellGradient(worldMetricPos, uTime);

  float energyLog = log2(1.0 + uRawOrbDepth * 1.85);
  float sphereR = max(0.022, uOrbRadiusUv);

  // Stage 1 Charge-Up (0 -> uChargeThresh): Wide-screen optical concave water basin + inward water gathering!
  float chargeRamp = smoothstep(0.008, max(0.25, uChargeThresh * 1.05), uRawOrbDepth);
  float bowlBell = r * exp(-r * 1.32) * smoothstep(sphereR * 0.45, sphereR * 1.22, r);
  float bowlPull = chargeRamp * (0.148 + min(0.085, energyLog * 0.04)) * bowlBell;
  vec2 depressedWorldPos = worldMetricPos + radialDir * bowlPull;
  float bowlCenterDepth = chargeRamp * 0.92 * exp(-r * r * 5.2);

  // 1. View ① Expanding Displaced Water Funnel Rim + Converging Gathering Waves + View ② Whirlpool Normal!
  float funnelScale = max(0.05, sphereR * 1.55 + min(0.52, energyLog * 0.20));
  float uLocal = r / funnelScale;
  float ampPit = 0.05 + 0.38 * min(2.4, energyLog);
  float ampRim = ampPit * uRimRatio * 1.65;
  float expInner = exp(-uLocal * uLocal);
  float expOuter = exp(-0.52 * uLocal * uLocal);
  float dHdu = ampPit * (2.0 * uLocal) * expInner + ampRim * (2.0 * uLocal - 1.08 * uLocal * uLocal * uLocal) * expOuter;
  float dHdr = dHdu / funnelScale;

  // Wide-screen converging water waves rushing inward toward the concave depression
  float angle = atan(orbDelta.y, orbDelta.x);
  float gatherSpeed = 6.8 + energyLog * 2.4;
  float gatherP1 = r * 15.5 + uTime * gatherSpeed;
  float gatherP2 = r * 25.0 + uTime * (gatherSpeed * 1.36) + sin(angle * 5.0) * 0.9;
  float gatherMask = smoothstep(sphereR * 0.82, sphereR * 1.38, r) * smoothstep(1.32, 0.16, r);
  float gatherWave = sin(gatherP1) * 0.64 + sin(gatherP2) * 0.36;
  float gatherDeriv = (cos(gatherP1) * 0.64 + cos(gatherP2) * 0.36) * gatherMask * chargeRamp * 0.62;
  float bowlSlope = chargeRamp * 0.44 * exp(-r * 2.05) * smoothstep(sphereR * 0.78, sphereR * 1.38, r);

  float implosionGrad = 0.0;
  if (uRawOrbDepth > uChargeThresh * 0.65) {
    float inwardSpeed = uInwardBaseSpeed + energyLog * uInwardAccel;
    float logR = -log(max(0.015, r));
    float spiralPhase = -logR * (5.5 + energyLog * 1.8) + uTime * inwardSpeed * 1.25 + angle * 2.0;
    float mask = smoothstep(sphereR * 0.85, sphereR * 1.5, r) * exp(-r * 0.5);
    implosionGrad = cos(spiralPhase) * mask * min(1.05, energyLog * 0.38);
  }

  float swirlTorque = min(0.38, energyLog * 0.13) * exp(-r * 1.85) * (0.7 + 0.3 * sin(angle * 3.0 + uTime * 6.5));
  vec2 pressureGrad =
    radialDir * (dHdr * 0.44 + bowlSlope + gatherDeriv + implosionGrad * 0.56) +
    swirlDir * swirlTorque;

  vec2 totalSurfaceGrad = simGrad * (1.0 - uDiveDarkness * 0.32) + swellGrad + pressureGrad;
  vec3 waterNormal = normalize(vec3(-totalSurfaceGrad.x * 2.45, -totalSurfaceGrad.y * 2.45, 1.0));
  vec3 viewDir = normalize(vec3(-orbDelta * 0.35, 1.0));

  // 2. Ocean Column Shading + Stage-1 Inflow Gathering Sheen + Stage-2 Log-Polar Z-Axis Warp Tunnel!
  vec2 refractOffset = waterNormal.xy * uRefraction;
  float waveFocus = clamp(1.0 + (waveH + length(simGrad) * 0.95) * 1.35, 0.35, 2.2);
  vec3 waterBodyColor = evalOceanColumn(
    depressedWorldPos,
    r,
    bowlCenterDepth,
    refractOffset,
    waveFocus,
    energyLog,
    uDiveDarkness,
    uBreachBurst
  );

  // Shimmering bright water sheets & radial rivulets converging into the sunken depression during charge-up
  float gatherVis = chargeRamp * (1.0 - uDiveDarkness * 0.62);
  if (gatherVis > 0.005) {
    float gatherCrest = pow(max(0.0, gatherWave), 3.6) * gatherMask * gatherVis;
    float inflowStream =
      pow(max(0.0, cos(angle * 14.0 + sin(r * 6.0 + uTime * 4.5) * 0.7)), 8.0) *
      smoothstep(0.0, 1.0, 0.5 + 0.5 * sin(r * 18.0 + uTime * gatherSpeed * 1.4)) *
      gatherMask *
      gatherVis;
    waterBodyColor += vec3(0.24, 0.80, 0.98) * (gatherCrest * 0.25 + inflowStream * 0.16);
  }

  waterBodyColor += evalAbyssWarpTunnel(orbDelta, r, sphereR, energyLog, uDiveDarkness);

  // Outward bright breach shockwave ring centered on the breaching sphere!
  if (uBreachBurst > 0.01) {
    float breachRadius = (1.48 - min(1.42, uBreachBurst)) * 0.65;
    float breachBand = exp(-pow((r - breachRadius) / 0.075, 2.0));
    waterBodyColor += vec3(0.45, 0.90, 1.0) * breachBand * uBreachBurst * 0.46;
  }

  // 3. Dynamic Ray-Traced 3D Translucent Brushed-Chrome Rolling Sphere at uOrbCenterUv!
  vec2 liveWaveWobble = (simGrad + swellGrad + pressureGrad * 0.32) * (0.007 + uDiveDarkness * 0.012);
  vec2 spherePos = orbDelta + liveWaveWobble;
  float distToSphere = length(spherePos);

  vec3 finalColor = waterBodyColor;
  float overWaterFresnelScale = 1.0;

  if (distToSphere < sphereR) {
    vec2 sxy = spherePos / sphereR;
    float sz = sqrt(max(0.0, 1.0 - dot(sxy, sxy)));
    vec3 sNorm = normalize(vec3(sxy, sz));

    vec3 localP = uOrbRotMatrix * sNorm;
    float theta = atan(localP.y, localP.x);
    float phi   = acos(clamp(localP.z, -1.0, 1.0));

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

    vec2 lensOffset = -metalNorm.xy * sphereR * 1.38 + refractOffset * 0.5;
    vec3 magnifiedCore = evalOceanColumn(
      depressedWorldPos + lensOffset,
      r,
      bowlCenterDepth * 0.5,
      refractOffset * 0.6,
      waveFocus * 1.45,
      energyLog * 0.7,
      uDiveDarkness * 0.8,
      uBreachBurst
    );
    magnifiedCore = magnifiedCore * vec3(1.26, 1.38, 1.52) +
      mix(vec3(0.07, 0.22, 0.34), vec3(0.05, 0.18, 0.34), uDiveDarkness) * (0.6 + 0.4 * brushCoarse);
    magnifiedCore += vec3(0.46, 0.88, 1.0) * seamGlow * (0.28 + uDiveDarkness * 0.32);

    vec3 sReflDir = reflect(-viewDir, metalNorm);
    vec3 chromeRefl = sampleChromeEnv(sReflDir, totalSurfaceGrad, uDiveDarkness, uBreachBurst);
    chromeRefl *= 0.88 + 0.16 * brushCoarse + 0.08 * brushFine;

    vec3 keyLight = normalize(vec3(-0.34, 0.48, 0.81));
    vec3 rimLight = normalize(vec3(0.52, -0.42, 0.74));
    float sSpec1 = pow(max(dot(metalNorm, normalize(keyLight + viewDir)), 0.0), 155.0);
    float sSpec2 = pow(max(dot(metalNorm, normalize(rimLight + viewDir)), 0.0), 82.0);
    chromeRefl += vec3(1.0) * sSpec1 * (1.38 + uReboundHeight * 0.5) + vec3(0.75, 0.92, 1.0) * sSpec2 * (0.7 + uDiveDarkness * 0.3);

    float chromeFresnel = mix(1.0 - uMetalTransp, 0.985, pow(1.0 - sz, 1.82)) * uMetalReflect;
    vec3 sphereSurfaceCol = mix(magnifiedCore, chromeRefl, clamp(chromeFresnel, 0.0, 0.96));

    // Glowing mercury core rim as the sphere sinks deep down the abyssal tunnel
    float edgeDist = length(sxy);
    float meniscus = smoothstep(0.80, 0.965, edgeDist) * smoothstep(1.0, 0.945, edgeDist);
    sphereSurfaceCol += vec3(0.62, 0.93, 1.0) * meniscus * (0.52 + min(0.68, energyLog * 0.24));

    float sphereMask = smoothstep(sphereR, sphereR * 0.955, distToSphere);
    finalColor = mix(waterBodyColor, sphereSurfaceCol, sphereMask);
    overWaterFresnelScale = mix(1.0, 0.12 + uDiveDarkness * 0.22, sphereMask);
  } else {
    float haloDist = (distToSphere - sphereR) / max(0.02, sphereR);
    // In the deep abyss, add a soft bioluminescent vortex throat glow around the sunken sphere; on surface, contact shadow
    float contactShadow = exp(-haloDist * 3.2) * 0.26 * (1.0 - uDiveDarkness * 0.65);
    finalColor *= 1.0 - contactShadow;
    finalColor += vec3(0.14, 0.62, 0.95) * exp(-haloDist * 2.1) * uDiveDarkness * 0.22;
  }

  // 4. Water Surface Fresnel & Specular Glints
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

  float specFade = 1.0 - uDiveDarkness * 0.48 + uBreachBurst * 0.35;
  finalColor += vec3(0.88, 0.96, 1.0) * (spec1 * 0.92 + broadSpec1 * 0.08) * overWaterFresnelScale * specFade;
  finalColor += vec3(1.0, 0.86, 0.65) * (spec2 * 0.36) * overWaterFresnelScale * (1.0 - uDiveDarkness * 0.75);

  // Dynamic Abyssal Tunnel Vignette centered around uOrbCenterUv
  float outerEdge = mix(1.28, 0.72, uDiveDarkness);
  float vignette = smoothstep(outerEdge, 0.14, r);
  float minAmbient = mix(0.68, 0.11, uDiveDarkness);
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

    this.orbNormX = 0.5;
    this.orbNormY = 0.5;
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
    this.dropRipple(this.orbNormX, this.orbNormY, Math.max(0.06, this.orbRadiusUv * 1.55), 0.28, true);
  }

  triggerExplosionWave(energyLog = 1.2) {
    const amp = Math.min(0.72, 0.36 + energyLog * 0.14);
    this.dropRipple(this.orbNormX, this.orbNormY, 0.105, amp, true);
    this.dropRipple(this.orbNormX, this.orbNormY, 0.05, -amp * 0.35, false);
  }

  syncOrbFromWorld(orb) {
    this.orbNormX = orb.x / Math.max(320, this.cssWidth);
    this.orbNormY = orb.y / Math.max(320, this.cssHeight);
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
    gl.uniform2f(gl.getUniformLocation(p, 'uOrbCenterUv'), this.orbNormX, 1.0 - this.orbNormY);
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
    gl.uniform1f(gl.getUniformLocation(p, 'uWarpGain'), this.tuning.water.warpTunnelIntensity ?? 0.95);
    gl.uniform1f(gl.getUniformLocation(p, 'uChargeThresh'), this.tuning.orb.chargeDepthThreshold ?? 0.68);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  renderFallback2D() {
    if (!this.fallback2d?.ctx) return;
    const { ctx, rings } = this.fallback2d;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const ox = this.orbNormX * w;
    const oy = this.orbNormY * h;
    const grad = ctx.createRadialGradient(ox, oy, 20, ox, oy, Math.max(w, h) * 0.7);
    grad.addColorStop(0, this.diveDarkness > 0.4 ? '#041424' : '#0c3b5e');
    grad.addColorStop(1, '#020812');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const r = Math.max(18, this.orbRadiusUv * h);
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.72)';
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
