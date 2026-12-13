/**
 * Shared Pet Core — Transparent-Background Ray-Traced 3D Brushed-Chrome Sphere Renderer
 * (`src/pet-core/pet-orb-renderer.js`)
 *
 * Uses `WebGL2` with `alpha: true, premultipliedAlpha: true` so everything outside the metallic
 * sphere & its soft meniscus aura is 100% transparent over any host webpage or desktop background.
 * Includes automatic high-DPI Canvas 2D fallback if a site caps WebGL contexts.
 */

const QUAD_VS = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const ORB_FS = `#version 300 es
precision highp float;
in vec2 vUv;

uniform float uTime;
uniform float uRadiusUv;
uniform float uNightFactor;
uniform float uChargeDepth;
uniform mat3  uRotMatrix;

out vec4 fragColor;

vec3 sampleEnv(vec3 d, float nightFactor) {
  float elev = d.y;
  vec3 dayZenith   = vec3(0.96, 0.99, 1.00);
  vec3 dayHorizon  = vec3(0.08, 0.22, 0.36);
  vec3 dayNadir    = vec3(0.18, 0.62, 0.84);

  vec3 nightZenith  = vec3(0.42, 0.78, 0.98);
  vec3 nightHorizon = vec3(0.02, 0.06, 0.14);
  vec3 nightNadir   = vec3(0.05, 0.22, 0.42);

  vec3 zenith  = mix(dayZenith,  nightZenith,  nightFactor);
  vec3 horizon = mix(dayHorizon, nightHorizon, nightFactor);
  vec3 nadir   = mix(dayNadir,   nightNadir,   nightFactor);

  vec3 env = mix(horizon, zenith, smoothstep(-0.08, 0.72, elev));
  env = mix(nadir, env, smoothstep(-0.75, -0.02, elev));

  float strip = smoothstep(0.74, 0.95, dot(d, normalize(vec3(-0.46, 0.58, 0.67))));
  env += mix(vec3(1.0), vec3(0.62, 0.90, 1.0), nightFactor) * strip * 0.88;
  return env;
}

void main() {
  vec2 p = vUv - 0.5;
  float dist = length(p);
  float r = max(0.08, uRadiusUv);
  float chargeGlow = clamp(uChargeDepth * 0.45, 0.0, 1.0);
  float effectiveNight = clamp(uNightFactor + chargeGlow * 0.65, 0.0, 1.0);

  // Soft outer bioluminescent aura & drop-shadow outside the sphere (premultiplied alpha)
  if (dist >= r) {
    float haloDist = (dist - r) / max(0.02, r * 0.55);
    float shadowMask = exp(-haloDist * 3.0) * 0.28;
    float auraStrength = (0.22 + effectiveNight * 0.34 + chargeGlow * 0.42) * exp(-haloDist * 2.35);

    // Subtle swirling charge ring when long-pressing
    float angle = atan(p.y, p.x);
    float chargeRing = 0.0;
    if (uChargeDepth > 0.05) {
      float ringWave = 0.5 + 0.5 * sin(haloDist * 14.0 + uTime * 8.5 + angle * 2.0);
      chargeRing = pow(ringWave, 4.0) * exp(-haloDist * 1.9) * chargeGlow * 0.48;
    }

    float outAlpha = clamp(shadowMask + auraStrength + chargeRing, 0.0, 0.78);
    if (outAlpha < 0.004) {
      fragColor = vec4(0.0);
      return;
    }
    vec3 auraCol = mix(vec3(0.28, 0.78, 0.98), vec3(0.16, 0.64, 1.0), effectiveNight);
    vec3 finalHalo = auraCol * (auraStrength + chargeRing * 1.35) + vec3(0.01, 0.05, 0.11) * shadowMask;
    fragColor = vec4(finalHalo, outAlpha);
    return;
  }

  // Inside the 3D ray-traced translucent brushed-chrome sphere
  vec2 sxy = p / r;
  float sz = sqrt(max(0.0, 1.0 - dot(sxy, sxy)));
  vec3 sNorm = normalize(vec3(sxy, sz));
  vec3 viewDir = vec3(0.0, 0.0, 1.0);

  // True 3D rolling coordinates
  vec3 localP = uRotMatrix * sNorm;
  float theta = atan(localP.y, localP.x);
  float phi   = acos(clamp(localP.z, -1.0, 1.0));

  float brushCoarse = sin(phi * 34.0 + sin(theta * 2.0) * 1.3);
  float brushFine   = sin(phi * 112.0 + theta * 3.0);
  float latSeam     = smoothstep(0.92, 0.995, abs(cos(phi * 2.0)));
  float lonSeam     = smoothstep(0.94, 0.997, abs(sin(theta * 2.0)));
  float seamGlow    = max(latSeam, lonSeam);

  vec3 localPerturb = vec3(
    -sin(theta) * brushFine * 0.036,
     cos(theta) * brushFine * 0.036,
     brushCoarse * 0.042
  );
  vec3 metalNorm = normalize(sNorm + transpose(uRotMatrix) * localPerturb);

  // Translucent liquid-glass core
  vec3 coreDay   = vec3(0.14, 0.44, 0.64) + vec3(0.08, 0.24, 0.34) * (0.5 + 0.5 * brushCoarse);
  vec3 coreNight = vec3(0.03, 0.14, 0.30) + vec3(0.06, 0.26, 0.46) * (0.5 + 0.5 * brushCoarse);
  vec3 glassCore = mix(coreDay, coreNight, effectiveNight);
  glassCore += vec3(0.45, 0.88, 1.0) * seamGlow * (0.28 + effectiveNight * 0.32);

  // Anisotropic liquid-chrome reflection
  vec3 reflDir = reflect(-viewDir, metalNorm);
  vec3 chrome = sampleEnv(reflDir, effectiveNight) * (0.88 + 0.15 * brushCoarse + 0.07 * brushFine);

  vec3 keyLight = normalize(vec3(-0.36, 0.48, 0.80));
  vec3 rimLight = normalize(vec3(0.52, -0.44, 0.72));
  float spec1 = pow(max(dot(metalNorm, normalize(keyLight + viewDir)), 0.0), 140.0);
  float spec2 = pow(max(dot(metalNorm, normalize(rimLight + viewDir)), 0.0), 75.0);
  chrome += vec3(1.0) * spec1 * 1.35 + vec3(0.72, 0.94, 1.0) * spec2 * (0.65 + effectiveNight * 0.35);

  float fresnel = mix(0.44, 0.96, pow(1.0 - sz, 1.85));
  vec3 col = mix(glassCore, chrome, fresnel);

  // Meniscus glass rim glow
  float edgeDist = length(sxy);
  float meniscus = smoothstep(0.78, 0.96, edgeDist) * smoothstep(1.0, 0.93, edgeDist);
  col += vec3(0.66, 0.95, 1.0) * meniscus * (0.55 + effectiveNight * 0.35 + chargeGlow * 0.45);

  // Filmic tone mapping
  col = col / (1.0 + col * 0.20);
  col = pow(max(col, vec3(0.0)), vec3(0.95));

  // Translucent glass center (0.76) -> solid chrome rim (0.98), anti-aliased at boundary
  float aaEdge = smoothstep(r, r * 0.94, dist);
  float sphereAlpha = mix(0.76, 0.98, pow(1.0 - sz, 1.45)) * aaEdge;

  fragColor = vec4(col * sphereAlpha, sphereAlpha);
}
`;

function compileShader(gl, type, source) {
  const s = gl.createShader(type);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`Pet WebGL2 shader compile error: ${info}`);
  }
  return s;
}

export class PetOrbRenderer {
  constructor(canvas, cssSizePx = 116) {
    this.canvas = canvas;
    this.cssSizePx = cssSizePx;
    this.gl = null;
    this.ctx2d = null;
    this.init();
  }

  init() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.cssSizePx * dpr);
    this.canvas.height = Math.round(this.cssSizePx * dpr);
    this.canvas.style.width = `${this.cssSizePx}px`;
    this.canvas.style.height = `${this.cssSizePx}px`;

    try {
      const gl = this.canvas.getContext('webgl2', {
        alpha: true,
        premultipliedAlpha: true,
        antialias: true,
        depth: false,
        stencil: false,
        powerPreference: 'low-power',
      });
      if (!gl) {
        this.initFallback2D();
        return;
      }

      const vs = compileShader(gl, gl.VERTEX_SHADER, QUAD_VS);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, ORB_FS);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog) || 'Program link failed');
      }

      this.gl = gl;
      this.prog = prog;
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);

      const vbo = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

      const loc = gl.getAttribLocation(prog, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      this.uTime = gl.getUniformLocation(prog, 'uTime');
      this.uRadiusUv = gl.getUniformLocation(prog, 'uRadiusUv');
      this.uNightFactor = gl.getUniformLocation(prog, 'uNightFactor');
      this.uChargeDepth = gl.getUniformLocation(prog, 'uChargeDepth');
      this.uRotMatrix = gl.getUniformLocation(prog, 'uRotMatrix');
    } catch {
      this.gl = null;
      this.initFallback2D();
    }
  }

  initFallback2D() {
    this.ctx2d = this.canvas.getContext('2d');
  }

  render(state) {
    const baseRadiusUv = ((state.config?.diameterPx ?? 68) * 0.5) / this.cssSizePx;
    const radiusUv = Math.min(0.44, Math.max(0.16, baseRadiusUv * state.apparentScale));

    if (this.gl) {
      const gl = this.gl;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(this.prog);
      gl.bindVertexArray(this.vao);

      gl.uniform1f(this.uTime, state.timeSec);
      gl.uniform1f(this.uRadiusUv, radiusUv);
      gl.uniform1f(this.uNightFactor, state.nightFactor);
      gl.uniform1f(this.uChargeDepth, state.chargeDepth);
      gl.uniformMatrix3fv(this.uRotMatrix, false, state.rotMatrix);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return;
    }

    if (!this.ctx2d) return;
    const ctx = this.ctx2d;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = radiusUv * w;

    ctx.clearRect(0, 0, w, h);

    // Outer translucent aura
    const aura = ctx.createRadialGradient(cx, cy, r * 0.8, cx, cy, r * 1.45);
    aura.addColorStop(0, `rgba(56, 189, 248, ${(0.28 + state.nightFactor * 0.25).toFixed(2)})`);
    aura.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Brushed metallic sphere body
    const grad = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.34, r * 0.08, cx, cy, r);
    if (state.nightFactor > 0.5) {
      grad.addColorStop(0, 'rgba(224, 247, 255, 0.94)');
      grad.addColorStop(0.45, 'rgba(22, 86, 148, 0.84)');
      grad.addColorStop(1, 'rgba(5, 22, 48, 0.96)');
    } else {
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
      grad.addColorStop(0.5, 'rgba(84, 178, 226, 0.82)');
      grad.addColorStop(1, 'rgba(14, 52, 88, 0.95)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(224, 247, 255, 0.72)';
    ctx.lineWidth = Math.max(1.5, w * 0.015);
    ctx.stroke();
  }
}
