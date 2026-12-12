/**
 * Render Layer — `WaterWebGLRenderer`
 * High-craft WebGL2 Optical Heightfield Water Simulation & Ray-Refracted Pool Shader.
 *
 * Optical features:
 * 1. Ping-pong floating-point 2D Wave Equation simulation (real wave propagation & wall reflections)
 * 2. Aspect-correct circular ripple injection + central Focus Orb gravity-funnel depression & tsunami release
 * 3. Surface normal reconstruction + continuous multi-octave capillary ocean swell
 * 4. Chromatic RGB refraction onto an illuminated architectural pool bed
 * 5. Dual-layer animated underwater Caustics amplified by live wave surface curvature (liquid lens effect)
 * 6. Beer-Lambert turquoise-sapphire water depth absorption + Schlick Fresnel reflection + GGX specular glints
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

// Simulation Pass A: Inject circular wave impulse or central funnel pressure
const DROP_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uState;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uStrength;
uniform float uAspect;
out vec4 fragColor;

void main() {
  vec4 info = texture(uState, vUv);
  vec2 delta = (vUv - uCenter) * vec2(uAspect, 1.0);
  float dist = length(delta);
  if (dist < uRadius) {
    float drop = pow(max(0.0, 1.0 - dist / uRadius), 1.6);
    drop = 0.5 - cos(drop * 3.14159265) * 0.5;
    info.r += drop * uStrength;
  }
  info.r = clamp(info.r, -2.5, 2.5);
  fragColor = info;
}
`;

// Simulation Pass B: 2D Wave Equation integration (r = height, g = vertical velocity, ba = surface normal xy)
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

  // Store gradient in B, A channels for fast normal & curvature lookup
  info.b = (right - left) * 0.5;
  info.a = (up - down) * 0.5;

  fragColor = info;
}
`;

// Main Optical Water Display Pass
const DISPLAY_FS = `#version 300 es
precision highp float;
in vec2 vUv;

uniform sampler2D uState;
uniform vec2 uResolution;
uniform float uAspect;
uniform float uTime;
uniform float uOrbDepth;
uniform float uReboundFlash;
uniform float uRefraction;
uniform float uCausticsGain;
uniform float uFresnelGain;

out vec4 fragColor;

// Smooth procedural caustic light interference pattern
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

// Gentle continuous capillary waves so the water surface always shimmers organically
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

// Subtle architectural pool floor tiles + organic stone depth
vec3 poolFloorTexture(vec2 p) {
  vec2 gridUv = p * vec2(12.0, 12.0);
  vec2 cell = fract(gridUv);
  float groutX = smoothstep(0.0, 0.045, cell.x) * smoothstep(1.0, 0.955, cell.x);
  float groutY = smoothstep(0.0, 0.045, cell.y) * smoothstep(1.0, 0.955, cell.y);
  float tileMask = groutX * groutY;

  vec2 tileId = floor(gridUv);
  float tileVar = fract(sin(dot(tileId, vec2(12.9898, 78.233))) * 43758.5453);

  vec3 stoneBase = mix(vec3(0.032, 0.115, 0.175), vec3(0.052, 0.165, 0.235), tileVar * 0.65 + 0.2);
  vec3 groutCol  = vec3(0.016, 0.062, 0.102);
  return mix(groutCol, stoneBase, 0.35 + 0.65 * tileMask);
}

void main() {
  vec2 metricPos = (vUv - 0.5) * vec2(uAspect, 1.0);
  float centerDist = length(metricPos);

  vec4 sim = texture(uState, vUv);
  float waveH = sim.r;
  vec2 simGrad = sim.ba * 3.8;

  // Analytical gravity-well funnel deformation when user clicks/holds the center Focus Orb
  vec2 funnelGrad = vec2(0.0);
  float funnelDepth = 0.0;
  if (uOrbDepth > 0.002) {
    float wellRadius = 0.24 + uOrbDepth * 0.16;
    float gauss = exp(-(centerDist * centerDist) / (wellRadius * wellRadius * 0.42));
    funnelDepth = uOrbDepth * 0.85 * gauss;

    vec2 radialDir = centerDist > 0.0001 ? (metricPos / centerDist) : vec2(0.0);
    vec2 swirlDir  = vec2(-radialDir.y, radialDir.x);
    float slopeMag = uOrbDepth * gauss * (centerDist / max(0.02, wellRadius * 0.3)) * 0.52;

    // Add spiral vortex ripples inside the gravity funnel
    float spiralWave = sin(centerDist * 48.0 - uTime * 7.5 + atan(metricPos.y, metricPos.x) * 3.0);
    funnelGrad = radialDir * slopeMag + swirlDir * (uOrbDepth * gauss * 0.11 * spiralWave);
  }

  vec2 swellGrad = ambientSwellGradient(metricPos, uTime);
  vec2 totalGrad = simGrad + swellGrad + funnelGrad;

  // 3D Surface normal (z points up toward viewer)
  vec3 normal = normalize(vec3(-totalGrad.x * 2.4, -totalGrad.y * 2.4, 1.0));
  vec3 viewDir = normalize(vec3(-metricPos * 0.35, 1.0));

  // Chromatic RGB refraction offsets onto the underwater pool bed
  vec2 refractOffset = normal.xy * uRefraction * (1.0 + funnelDepth * 0.7);
  vec2 floorCoordR = metricPos + refractOffset * 0.92;
  vec2 floorCoordG = metricPos + refractOffset * 1.00;
  vec2 floorCoordB = metricPos + refractOffset * 1.09;

  vec3 floorCol;
  floorCol.r = poolFloorTexture(floorCoordR).r;
  floorCol.g = poolFloorTexture(floorCoordG).g;
  floorCol.b = poolFloorTexture(floorCoordB).b;

  // Live wave-focused caustics (amplified by wave crest convergence)
  float c1 = causticPattern(floorCoordG * 0.85, uTime * 0.85);
  float c2 = causticPattern(floorCoordB * 1.25 + vec2(1.7, -0.9), -uTime * 0.65);
  float waveFocus = clamp(1.0 + (waveH + length(simGrad) * 1.4) * 1.65, 0.45, 2.6);
  vec3 causticLight = vec3(0.24, 0.78, 0.96) * c1 + vec3(0.45, 0.92, 0.88) * c2 * 0.55;
  floorCol += causticLight * uCausticsGain * waveFocus * (1.0 - centerDist * 0.38);

  // Beer-Lambert deep water color absorption (deeper at outer edges & inside central funnel)
  float columnDepth = 1.05 + centerDist * 0.55 + funnelDepth * 1.45 - waveH * 0.15;
  vec3 transmittance = exp(-columnDepth * vec3(0.68, 0.21, 0.11));
  vec3 deepScatter = vec3(0.012, 0.078, 0.145);
  vec3 underwater = floorCol * transmittance + deepScatter * (1.0 - transmittance);

  // Subsurface bioluminescent point-light emitted by the central Focus Orb underwater
  float orbGlowFalloff = exp(-centerDist * (3.6 - uOrbDepth * 1.1));
  vec3 orbRestColor = vec3(0.14, 0.68, 0.95);
  vec3 orbDeepColor = vec3(0.96, 0.64, 0.22); // Shifts toward warm amber-cyan plasma under high pressure
  vec3 orbLightCol = mix(orbRestColor, orbDeepColor, uOrbDepth * 0.72);
  underwater += orbLightCol * orbGlowFalloff * (0.24 + uOrbDepth * 0.58 + uReboundFlash * 0.65);

  // Schlick Fresnel reflection of twilight/moonlit sky
  float cosTheta = clamp(dot(normal, viewDir), 0.0, 1.0);
  float fresnel = 0.03 + 0.97 * pow(1.0 - cosTheta, 4.2);
  vec3 reflDir = reflect(-viewDir, normal);
  float skyHorizon = clamp(reflDir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 skyColor = mix(vec3(0.08, 0.22, 0.38), vec3(0.38, 0.68, 0.92), pow(skyHorizon, 1.4));

  vec3 color = mix(underwater, skyColor, clamp(fresnel * uFresnelGain, 0.0, 0.78));

  // Dual Specular Highlights (Cool overhead moonlight + warm rim glint)
  vec3 lightDir1 = normalize(vec3(-0.32, 0.44, 0.84));
  vec3 halfVec1  = normalize(lightDir1 + viewDir);
  float spec1 = pow(max(dot(normal, halfVec1), 0.0), 135.0);
  float broadSpec1 = pow(max(dot(normal, halfVec1), 0.0), 22.0);

  vec3 lightDir2 = normalize(vec3(0.45, -0.35, 0.82));
  vec3 halfVec2  = normalize(lightDir2 + viewDir);
  float spec2 = pow(max(dot(normal, halfVec2), 0.0), 95.0);

  color += vec3(0.88, 0.96, 1.0) * (spec1 * 0.92 + broadSpec1 * 0.08);
  color += vec3(1.0, 0.86, 0.65) * (spec2 * 0.36);

  // Subtle vignette framing the pool edges
  float vignette = smoothstep(1.18, 0.32, centerDist);
  color *= 0.68 + 0.32 * vignette;

  // Filmic soft shoulder tone-mapping so bright wave glints never clip harshly
  color = color / (1.0 + color * 0.22);
  color = pow(max(color, vec3(0.0)), vec3(0.94));

  fragColor = vec4(color, 1.0);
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
    this.aspect = 1.6;
    this.orbDepth = 0;
    this.reboundFlash = 0;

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

    if (!gl) {
      this.initFallback2D();
      return;
    }

    const floatExt = gl.getExtension('EXT_color_buffer_float');
    if (!floatExt) {
      this.initFallback2D();
      return;
    }

    try {
      this.gl = gl;
      this.dropProg = createProgram(gl, QUAD_VS, DROP_FS);
      this.updateProg = createProgram(gl, QUAD_VS, UPDATE_FS);
      this.displayProg = createProgram(gl, QUAD_VS, DISPLAY_FS);

      // Full-screen triangle-strip quad VAO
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

      // Create ping-pong RGBA16F simulation framebuffers (guaranteed LINEAR-filterable in WebGL2)
      this.targets = [this.createSimTarget(gl), this.createSimTarget(gl)];
      this.resize(window.innerWidth, window.innerHeight);

      // Seed a few gentle opening ripples so the pool gleams immediately on first frame
      this.dropRipple(0.35, 0.42, 0.06, 0.25);
      this.dropRipple(0.66, 0.58, 0.07, 0.22);
    } catch (err) {
      console.warn('WebGL2 float water init fallback:', err);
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
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(320, Math.floor(cssWidth * dpr));
    const h = Math.max(320, Math.floor(cssHeight * dpr));
    this.canvas.width = w;
    this.canvas.height = h;
    this.aspect = w / h;
  }

  /**
   * Inject a circular ripple at normalized DOM coordinates `(normX, normY)` in [0..1].
   */
  dropRipple(normX, normY, radius = 0.035, strength = 0.32) {
    if (!Number.isFinite(normX) || !Number.isFinite(normY)) return;

    if (!this.gl) {
      if (this.fallback2d && this.fallback2d.rings.length < 40) {
        this.fallback2d.rings.push({ x: normX, y: normY, r: 8, alpha: Math.min(0.8, Math.abs(strength)) });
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

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.readIdx = 1 - this.readIdx;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /**
   * Trigger a dramatic concentric ring tsunami when the center Focus Orb rebounds!
   */
  triggerExplosionWave(releaseDepth = 0.7) {
    this.reboundFlash = Math.min(1.2, 0.45 + releaseDepth * 0.8);
    this.dropRipple(0.5, 0.5, 0.11, 1.15 + releaseDepth * 0.9);
    this.dropRipple(0.5, 0.5, 0.048, -(0.65 + releaseDepth * 0.5));
  }

  setOrbState(depth = 0) {
    this.orbDepth = Math.max(0, Math.min(1, depth));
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

    // Run 2 sub-steps per frame for crisp, fast-propagating realistic liquid waves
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
    this.reboundFlash *= 0.92;

    if (!this.gl) {
      this.renderFallback2D();
      return;
    }

    this.stepSimulation();

    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.displayProg);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.targets[this.readIdx].tex);
    gl.uniform1i(gl.getUniformLocation(this.displayProg, 'uState'), 0);
    gl.uniform2f(
      gl.getUniformLocation(this.displayProg, 'uResolution'),
      this.canvas.width,
      this.canvas.height
    );
    gl.uniform1f(gl.getUniformLocation(this.displayProg, 'uAspect'), this.aspect);
    gl.uniform1f(gl.getUniformLocation(this.displayProg, 'uTime'), timeSec);
    gl.uniform1f(gl.getUniformLocation(this.displayProg, 'uOrbDepth'), this.orbDepth);
    gl.uniform1f(gl.getUniformLocation(this.displayProg, 'uReboundFlash'), this.reboundFlash);
    gl.uniform1f(
      gl.getUniformLocation(this.displayProg, 'uRefraction'),
      this.tuning.water.refractionStrength
    );
    gl.uniform1f(
      gl.getUniformLocation(this.displayProg, 'uCausticsGain'),
      this.tuning.water.causticsIntensity
    );
    gl.uniform1f(
      gl.getUniformLocation(this.displayProg, 'uFresnelGain'),
      this.tuning.water.fresnelSkyGlow
    );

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

    for (let i = rings.length - 1; i >= 0; i -= 1) {
      const r = rings[i];
      r.r += 5.5;
      r.alpha *= 0.95;
      if (r.alpha < 0.02) {
        rings.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = `rgba(125, 211, 252, ${r.alpha})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r.x * w, r.y * h, r.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
