/**
 * Shared Pet Core — Shadow DOM Floating Translucent Metallic Sphere Widget (`src/pet-core/pet-widget.js`)
 * Mounts cleanly inside any webpage (Chrome Extension) OR standalone transparent desktop window (Phase 2).
 */

import { PET_CONFIG, pickWhisperLine } from './pet-config.js';
import { PetOrbState } from './pet-state.js';
import { PetOrbRenderer } from './pet-orb-renderer.js';

const SHADOW_STYLES = `
:host {
  all: initial;
  position: fixed;
  inset: 0;
  z-index: 2147483645;
  pointer-events: none;
  font-family: 'Segoe UI', 'PingFang TC', 'Noto Sans TC', 'Microsoft JhengHei', system-ui, sans-serif;
}

.pet-stage {
  position: fixed;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}

.pet-stage.is-hidden {
  display: none;
}

.pet-orb-anchor {
  position: fixed;
  left: 0;
  top: 0;
  width: 116px;
  height: 116px;
  will-change: transform;
  pointer-events: none;
}

.pet-orb-canvas {
  display: block;
  width: 116px;
  height: 116px;
  pointer-events: none;
}

.pet-orb-hit {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  transform: translate(-50%, -50%);
  pointer-events: auto;
  cursor: grab;
  background: transparent;
  border: none;
  padding: 0;
  margin: 0;
  outline: none;
  touch-action: none;
}

.pet-orb-hit:active {
  cursor: grabbing;
}

.pet-bubble {
  position: absolute;
  left: 50%;
  top: 50%;
  border-radius: 50%;
  pointer-events: none;
  background: radial-gradient(
    circle at 30% 28%,
    rgba(255, 255, 255, 0.96) 0%,
    rgba(186, 238, 255, 0.5) 48%,
    rgba(56, 189, 248, 0.14) 100%
  );
  border: 1px solid rgba(255, 255, 255, 0.8);
  box-shadow: 0 0 8px rgba(125, 211, 252, 0.6);
  animation: petBubbleRise cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

@keyframes petBubbleRise {
  0% {
    opacity: 0.95;
    transform: translate(-50%, -50%) scale(0.35);
  }
  75% {
    opacity: 0.85;
    transform: translate(calc(-50% + var(--bx, 0px) * 0.85), calc(-50% + var(--by, -40px) * 0.85)) scale(1.08);
  }
  100% {
    opacity: 0;
    transform: translate(calc(-50% + var(--bx, 0px)), calc(-50% + var(--by, -40px))) scale(1.38);
  }
}

.pet-whisper {
  box-sizing: border-box;
  position: absolute;
  top: 50%;
  width: 220px;
  max-width: min(220px, calc(100vw - 110px));
  padding: 10px 13px;
  border-radius: 18px;
  pointer-events: auto;
  cursor: pointer;
  color: #f0f9ff;
  font-size: 12.2px;
  line-height: 1.44;
  letter-spacing: 0.01em;
  background: radial-gradient(
    circle at 24% 20%,
    rgba(186, 238, 255, 0.24) 0%,
    rgba(8, 28, 52, 0.84) 55%,
    rgba(4, 16, 34, 0.9) 100%
  );
  border: 1px solid rgba(186, 238, 255, 0.42);
  box-shadow:
    inset 0 1.5px 3px rgba(255, 255, 255, 0.46),
    0 12px 26px rgba(0, 8, 22, 0.56);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  opacity: 0;
  transform: translateY(-50%) scale(0.92);
  transition: opacity 0.35s ease, transform 0.35s cubic-bezier(0.22, 1, 0.36, 1);
  pointer-events: none;
  white-space: normal;
  word-break: break-word;
}

.pet-whisper.is-left {
  right: calc(100% - 14px);
}

.pet-whisper.is-right {
  left: calc(100% - 14px);
}

.pet-whisper.is-visible {
  opacity: 1;
  transform: translateY(-50%) scale(1);
  pointer-events: auto;
}

.pet-whisper-hint {
  display: block;
  margin-top: 4px;
  font-size: 10.4px;
  color: #7dd3fc;
}
`;

export function mountPetWidget({
  container = document.documentElement,
  bedtime = PET_CONFIG.defaultBedtime,
  forceLateNight = false,
  visible = true,
  onOpenPool = () => window.open(PET_CONFIG.poolUrl, '_blank', 'noopener'),
  config = PET_CONFIG,
} = {}) {
  const host = document.createElement('div');
  host.id = 'mvpsleep-orb-pet-root';
  host.setAttribute('data-mvpsleep-pet', '1');
  const shadow = host.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = SHADOW_STYLES;

  const stage = document.createElement('div');
  stage.className = visible ? 'pet-stage' : 'pet-stage is-hidden';

  const anchor = document.createElement('div');
  anchor.className = 'pet-orb-anchor';

  const canvas = document.createElement('canvas');
  canvas.className = 'pet-orb-canvas';
  canvas.setAttribute('aria-hidden', 'true');

  const hitBtn = document.createElement('button');
  hitBtn.type = 'button';
  hitBtn.className = 'pet-orb-hit';
  hitBtn.setAttribute('aria-label', '透明金屬球桌寵：拖曳移動、長按深呼吸吐氣泡、雙擊開啟活體水池');
  hitBtn.title = '拖曳滾動 · 長按吐氣泡 · 雙擊開啟活體水池';

  const whisperEl = document.createElement('div');
  whisperEl.className = 'pet-whisper is-left';
  const whisperTextEl = document.createElement('span');
  const whisperHintEl = document.createElement('span');
  whisperHintEl.className = 'pet-whisper-hint';
  whisperHintEl.textContent = '點擊或雙擊球體 → 進入活體水池';
  whisperEl.append(whisperTextEl, whisperHintEl);

  anchor.append(canvas, hitBtn, whisperEl);
  stage.appendChild(anchor);
  shadow.append(styleEl, stage);
  container.appendChild(host);

  const state = new PetOrbState({
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    bedtime,
    forceLateNight,
    config,
  });

  const renderer = new PetOrbRenderer(canvas, config.canvasSizePx ?? 116);
  const halfBox = (config.canvasSizePx ?? 116) * 0.5;

  let whisperTimer = null;
  let rafId = null;
  let isVisible = Boolean(visible);
  let destroyed = false;

  function showWhisper(text) {
    if (!text) return;
    whisperTextEl.textContent = text;
    const openOnLeft = state.x > window.innerWidth * 0.48;
    whisperEl.classList.toggle('is-left', openOnLeft);
    whisperEl.classList.toggle('is-right', !openOnLeft);
    whisperEl.classList.add('is-visible');

    if (whisperTimer) clearTimeout(whisperTimer);
    whisperTimer = setTimeout(() => {
      whisperEl.classList.remove('is-visible');
    }, config.whisperDisplayMs ?? 6500);
  }

  function spawnBubbles(count = 6) {
    for (let i = 0; i < count; i += 1) {
      const b = document.createElement('span');
      b.className = 'pet-bubble';
      const angle = (i / count) * Math.PI * 2 + (i % 2) * 0.4;
      const dx = Math.cos(angle) * (28 + (i % 3) * 14);
      const dy = -26 - (i % 4) * 14;
      const size = 7 + (i % 4) * 3;
      const dur = 680 + i * 95;
      b.style.width = `${size}px`;
      b.style.height = `${size}px`;
      b.style.setProperty('--bx', `${dx.toFixed(1)}px`);
      b.style.setProperty('--by', `${dy.toFixed(1)}px`);
      b.style.animationDuration = `${dur}ms`;
      const cleanup = () => b.remove();
      b.addEventListener('animationend', cleanup, { once: true });
      setTimeout(cleanup, dur + 160);
      anchor.appendChild(b);
    }
  }

  // Pointer interactions
  let lastBrushPtr = null;
  const onHitPointerMove = (ev) => {
    if (state.isPressing) return;
    const now = performance.now();
    if (lastBrushPtr) {
      const dt = Math.max(0.01, (now - lastBrushPtr.t) / 1000);
      state.brush((ev.clientX - lastBrushPtr.x) / dt, (ev.clientY - lastBrushPtr.y) / dt);
    }
    lastBrushPtr = { x: ev.clientX, y: ev.clientY, t: now };
  };

  const onHitPointerLeave = () => {
    lastBrushPtr = null;
  };

  const onPointerDown = (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    hitBtn.setPointerCapture?.(ev.pointerId);
    state.pointerDown(ev.clientX, ev.clientY, performance.now());
  };

  const onWindowPointerMove = (ev) => {
    if (!state.isPressing) return;
    state.pointerMove(ev.clientX, ev.clientY, performance.now());
  };

  const onWindowPointerUp = () => {
    if (!state.isPressing) return;
    const result = state.pointerUp(performance.now(), new Date());
    if (result.burst) {
      spawnBubbles(result.bubbleCount || 6);
      showWhisper(result.whisper);
    }
  };

  const onDoubleClick = (ev) => {
    ev.preventDefault();
    onOpenPool();
  };

  const onWhisperClick = () => {
    whisperEl.classList.remove('is-visible');
    onOpenPool();
  };

  const onResize = () => {
    state.setViewport(window.innerWidth, window.innerHeight);
  };

  hitBtn.addEventListener('pointermove', onHitPointerMove);
  hitBtn.addEventListener('pointerleave', onHitPointerLeave);
  hitBtn.addEventListener('pointerdown', onPointerDown);
  hitBtn.addEventListener('dblclick', onDoubleClick);
  whisperEl.addEventListener('click', onWhisperClick);
  window.addEventListener('pointermove', onWindowPointerMove);
  window.addEventListener('pointerup', onWindowPointerUp);
  window.addEventListener('pointercancel', onWindowPointerUp);
  window.addEventListener('resize', onResize);

  let prevMs = performance.now();
  function loop(nowMs) {
    if (destroyed) return;
    const dt = (nowMs - prevMs) / 1000;
    prevMs = nowMs;

    if (isVisible) {
      const { autoWhisper } = state.step(dt, nowMs, new Date());
      if (autoWhisper) {
        spawnBubbles(4);
        showWhisper(autoWhisper);
      }

      anchor.style.transform = `translate3d(${(state.x - halfBox).toFixed(1)}px, ${(state.y - halfBox).toFixed(1)}px, 0)`;
      renderer.render(state);
    }

    rafId = requestAnimationFrame(loop);
  }

  rafId = requestAnimationFrame(loop);

  return {
    state,
    host,
    shadow,
    setVisible(nextVisible) {
      isVisible = Boolean(nextVisible);
      stage.classList.toggle('is-hidden', !isVisible);
    },
    updateSettings(opts = {}) {
      state.updateSettings(opts);
      if (typeof opts.visible === 'boolean') {
        this.setVisible(opts.visible);
      }
      if (opts.forceLateNight) {
        spawnBubbles(4);
        showWhisper(pickWhisperLine('latenight', new Date(), state.whisperSeq++, config));
      }
    },
    triggerWhisper(customText) {
      spawnBubbles(5);
      showWhisper(customText || pickWhisperLine(state.sleepPhase, new Date(), state.whisperSeq++, config));
    },
    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (whisperTimer) clearTimeout(whisperTimer);
      hitBtn.removeEventListener('pointermove', onHitPointerMove);
      hitBtn.removeEventListener('pointerleave', onHitPointerLeave);
      hitBtn.removeEventListener('pointerdown', onPointerDown);
      hitBtn.removeEventListener('dblclick', onDoubleClick);
      whisperEl.removeEventListener('click', onWhisperClick);
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerUp);
      window.removeEventListener('resize', onResize);
      host.remove();
    },
  };
}
