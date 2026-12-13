import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';

import { createPoolItem } from '../src/domain/pool-item.js';
import { ItemDeck } from '../src/domain/item-deck.js';
import { loadInnerTheaterScenario } from '../src/adapters/inner-theater-adapter.js';
import { createThoughtWithSplits } from '../src/adapters/life-input-adapter.js';
import { parseArchiveFilesToPoolItems } from '../src/adapters/archive-drop-adapter.js';
import { PoolWorld } from '../src/physics/pool-world.js';

function matrix3Determinant(m) {
  return (
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[3] * (m[1] * m[8] - m[2] * m[7]) +
    m[6] * (m[1] * m[5] - m[2] * m[4])
  );
}

function buildStreamingZipBuffer(entries) {
  const encoder = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const rawBytes = encoder.encode(entry.text);
    const payload = new Uint8Array(deflateRawSync(rawBytes));
    const flags = 0x0008; // Bit 3 streaming Data Descriptor

    const lfh = new ArrayBuffer(30 + nameBytes.byteLength);
    const lfhView = new DataView(lfh);
    lfhView.setUint32(0, 0x04034b50, true);
    lfhView.setUint16(4, 20, true);
    lfhView.setUint16(6, flags, true);
    lfhView.setUint16(8, 8, true);
    lfhView.setUint16(26, nameBytes.byteLength, true);
    new Uint8Array(lfh, 30).set(nameBytes);

    const localOffset = offset;
    localParts.push(new Uint8Array(lfh), payload);
    offset += lfh.byteLength + payload.byteLength;

    const dd = new ArrayBuffer(16);
    const ddView = new DataView(dd);
    ddView.setUint32(0, 0x08074b50, true);
    ddView.setUint32(8, payload.byteLength, true);
    ddView.setUint32(12, rawBytes.byteLength, true);
    localParts.push(new Uint8Array(dd));
    offset += 16;

    const cd = new ArrayBuffer(46 + nameBytes.byteLength);
    const cdView = new DataView(cd);
    cdView.setUint32(0, 0x02014b50, true);
    cdView.setUint16(4, 20, true);
    cdView.setUint16(6, 20, true);
    cdView.setUint16(8, flags, true);
    cdView.setUint16(10, 8, true);
    cdView.setUint32(20, payload.byteLength, true);
    cdView.setUint32(24, rawBytes.byteLength, true);
    cdView.setUint16(28, nameBytes.byteLength, true);
    cdView.setUint32(42, localOffset, true);
    new Uint8Array(cd, 46).set(nameBytes);
    centralParts.push(new Uint8Array(cd));
  }

  const cdOffset = offset;
  const cdSize = centralParts.reduce((s, p) => s + p.byteLength, 0);
  const eocd = new ArrayBuffer(22);
  const eocdView = new DataView(eocd);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, entries.length, true);
  eocdView.setUint16(10, entries.length, true);
  eocdView.setUint32(12, cdSize, true);
  eocdView.setUint32(16, cdOffset, true);

  const all = [...localParts, ...centralParts, new Uint8Array(eocd)];
  const out = new Uint8Array(all.reduce((s, p) => s + p.byteLength, 0));
  let pos = 0;
  for (const p of all) {
    out.set(p, pos);
    pos += p.byteLength;
  }
  return out.buffer;
}

test('Layer 1 (Domain): 100% pure smooth surface-tension liquid droplet silhouettes (zero straight polygons) and translucent liquid-glass mode', () => {
  const { seeds, derivatives } = loadInnerTheaterScenario();
  assert.equal(seeds.length, 10);
  assert.ok(derivatives.length >= 22);

  const allItems = [...seeds, ...derivatives];
  const shapeTypes = new Set(allItems.map((it) => it.shape.shapeType));
  assert.ok(shapeTypes.size >= 4, `Expected >=4 distinct fluid shapes, got ${[...shapeTypes]}`);

  for (const it of allItems) {
    assert.equal(it.shape.clipPathCss, 'none', `Expected zero polygon clip-paths on ${it.shape.shapeType}`);
    assert.ok(!it.shape.borderRadiusCss.startsWith('0'), 'Expected curved fluid border-radius');
    assert.equal(it.imageUrl, '', 'Thought droplets should have transparent body for WebGL water refraction');
  }

  const photoItem = createPoolItem({
    id: 'p1',
    title: '宵夜照',
    imageUrl: 'blob:http://localhost:4173/photo1',
  });
  assert.equal(photoItem.kind, 'photo');
  assert.equal(photoItem.hasRealImage, true);
  assert.equal(photoItem.imageUrl, 'blob:http://localhost:4173/photo1');
});

test('Layer 1 & 2 (Causal Chain-Split): Pressing & releasing erupts direct tier-1 then tier-2 inner-monologue children of sucked-in seeds', () => {
  const scenario = loadInnerTheaterScenario();
  const deck = new ItemDeck({ initialActiveCount: 10 });
  const surface = deck.loadTheaterScenario(scenario);

  const alarmSeed = surface.find((it) => it.chainKey === 'alarm');
  assert.ok(alarmSeed);

  const burst1 = deck.popNextForSplash(1, [alarmSeed]);
  assert.equal(burst1.length, 1);
  assert.equal(burst1[0].chainKey, 'alarm-1');
  assert.match(burst1[0].title, /5 小時 14 分/);

  const burst2 = deck.popNextForSplash(2, [burst1[0]]);
  assert.equal(burst2.length, 2);
  assert.equal(burst2[0].parentChainKey, 'alarm-1');
  assert.match(burst2[0].title, /越算剩幾小時腦袋越清醒/);
});

test('Layer 2 (Life Input & Local Archive Adapters): Custom worry splits and streaming ZIP ChatGPT/Google Takeout parsing', async () => {
  const deck = new ItemDeck({ initialActiveCount: 5 });
  const bundle = createThoughtWithSplits('下週提案簡報還沒做完');
  assert.ok(bundle);
  assert.equal(bundle.surfaceItem.kind, 'thought');
  assert.equal(bundle.hiddenSplits.length, 2);

  const added = deck.appendImmediateWithSplits([bundle.surfaceItem], bundle.hiddenSplits);
  const splitOut = deck.popNextForSplash(1, added);
  assert.equal(splitOut.length, 1);
  assert.match(splitOut[0].title, /下週提案簡報還沒做完/);

  const chatJson = JSON.stringify([
    {
      title: '失眠對話',
      mapping: {
        u1: {
          message: {
            author: { role: 'user' },
            create_time: Math.floor(Date.parse('2026-12-10T18:15:00Z') / 1000),
            content: { parts: ['為什麼每次想早點睡反而躺兩小時睡不著'] },
          },
        },
      },
    },
  ]);

  const takeoutHtml = `
    <div class="outer-cell">
      <p class="mdl-typography--title">Gemini Apps</p>
      <div class="content-cell">
        輸入提示：半夜肚子餓該吃東西還是硬睡<br>
        2026年12月11日 凌晨1:42:00 GMT+8
      </div>
    </div>
  `;

  const zipBuf = buildStreamingZipBuffer([
    { name: 'conversations.json', text: chatJson },
    { name: 'Takeout/我的活動/Gemini Apps/我的活動.html', text: takeoutHtml },
  ]);

  const items = await parseArchiveFilesToPoolItems([{ name: 'my-history.zip', buffer: zipBuf }]);
  assert.equal(items.length, 2);
  assert.equal(items[0].kind, 'record');
});

test('Layer 3 (Stage-1 Charge-Up + Inner-Throat Spaghettification -> Stage-2 Abyssal Dive): Outer droplets gather at full size while innermost droplets stretch & shrink into the abyss', () => {
  const deck = new ItemDeck({ initialActiveCount: 10 });
  const initial = deck.loadTheaterScenario(loadInnerTheaterScenario());
  const world = new PoolWorld({ width: 1280, height: 800 });
  world.seedInitialItems(initial);

  // Place one probe droplet outside the throat (`dist = 200px`) and one inside the throat (`dist = 62px`)
  world.bodies[0].x = 640 + 200;
  world.bodies[0].y = 400;
  world.bodies[0].vx = 0;
  world.bodies[0].vy = 0;

  world.bodies[1].x = 640 + 62;
  world.bodies[1].y = 400;
  world.bodies[1].vx = 0;
  world.bodies[1].vy = 0;

  let nowMs = 1000;
  world.pointerDownOrb(nowMs, 0.35, -0.28);

  // Step ~0.22s into Stage-1 Charge-Up (`rawDepth ~ 0.55 < chargeDepthThreshold 0.68`)
  for (let f = 0; f < 14; f += 1) {
    nowMs += 16;
    world.step(0.016, nowMs);
  }

  // Stage-1 stays bright (`diveDarkness < 0.2`) while water caves in; outer droplet stays ~1.0x, inner droplet stretches & shrinks!
  assert.ok(
    world.orb.diveDarkness < 0.2,
    `Expected Stage-1 charge-up to keep pool bright (<0.2 darkness), got ${world.orb.diveDarkness}`
  );
  const outerDist = Math.hypot(world.bodies[0].x - 640, world.bodies[0].y - 400);
  assert.ok(outerDist > 118, `Expected outer droplet still outside throat, got ${outerDist}`);
  assert.ok(
    world.bodies[0].vortexScale > 0.96,
    `Expected outer gathering droplet to keep full size (>0.96), got ${world.bodies[0].vortexScale}`
  );
  assert.ok(
    world.bodies[1].jellyDeform > 0.24 && world.bodies[1].vortexScale < 0.45,
    `Expected innermost throat droplet to spaghettify (>0.24) and shrink (<0.45), got deform=${world.bodies[1].jellyDeform}, scale=${world.bodies[1].vortexScale}`
  );

  // Continue holding to 2.4s total -> Stage-2 full abyssal darkening (>0.8), Z-axis sphere shrink (<0.55), and full collapse (<0.12)
  for (let f = 0; f < 140; f += 1) {
    nowMs += 16;
    world.step(0.016, nowMs);
  }

  assert.ok(world.orb.rawDepth > 3.5, `Expected rawDepth > 3.5, got ${world.orb.rawDepth}`);
  assert.ok(world.orb.apparentScale < 0.55, `Expected View-1 shrink < 0.55, got ${world.orb.apparentScale}`);
  assert.ok(world.orb.diveDarkness > 0.8, `Expected Stage-2 abyssal darkness > 0.8, got ${world.orb.diveDarkness}`);

  const avgVortexScale =
    world.bodies.reduce((s, b) => s + b.vortexScale, 0) / world.bodies.length;
  assert.ok(
    avgVortexScale < 0.12,
    `Expected droplets to gather into throat and compress (<0.12), got ${avgVortexScale}`
  );
});

test('Layer 3 (Reverse Deformation & Outward Expansion Ejection + Chaotic Sphere Ricochet -> Rolling Home)', () => {
  const scenario = loadInnerTheaterScenario();
  const deck = new ItemDeck({ initialActiveCount: 10 });
  const initial = deck.loadTheaterScenario(scenario);
  const world = new PoolWorld({ width: 1280, height: 800 });
  world.seedInitialItems(initial);

  let nowMs = 1000;
  world.pointerDownOrb(nowMs, 0.42, -0.31);
  for (let f = 0; f < 110; f += 1) {
    nowMs += 16;
    world.step(0.016, nowMs);
  }

  // Release from deep dive!
  nowMs += 16;
  const explosion = world.pointerUpOrb(nowMs);
  assert.ok(explosion?.exploded);
  assert.equal(world.orb.roamPhase, 'ricochet');

  const newlyPopped = deck.popNextForSplash(explosion.spawnCount, initial);
  world.eruptItemsFromCenter(newlyPopped, explosion.energyLog);
  const eruptedBody = world.bodies[world.bodies.length - 1];

  // Immediately upon emergence: tiny scale (<0.15) and strongly stretched along ejection ray (>0.38)!
  assert.ok(
    eruptedBody.vortexScale < 0.15 && eruptedBody.jellyDeform > 0.38,
    `Expected reverse emergence from tiny stretched jet, got scale=${eruptedBody.vortexScale}, deform=${eruptedBody.jellyDeform}`
  );
  assert.ok(eruptedBody.textRevealSec > 2.0);
  assert.equal(eruptedBody.justEruptedBubbles, true);

  let maxOrbExcursion = 0;
  let sawSnapBackSquash = false;

  // Step through outward expansion, surface-tension jelly snap-back, chaotic ricochet & homing (~5.5 seconds)
  for (let f = 0; f < 350; f += 1) {
    nowMs += 16;
    world.step(0.016, nowMs);
    const excursion = Math.hypot(world.orb.x - 640, world.orb.y - 400);
    if (excursion > maxOrbExcursion) maxOrbExcursion = excursion;
    if (eruptedBody.jellyDeform < -0.05) {
      sawSnapBackSquash = true;
    }
  }

  assert.equal(eruptedBody.vortexScale, 1, 'Expected emerged droplet to expand back to 1.0x');
  assert.ok(sawSnapBackSquash, 'Expected stretched emerging droplet to snap back into wide jelly squash oscillation');
  assert.ok(maxOrbExcursion > 220, `Expected sphere ricochet >220px, got ${maxOrbExcursion}`);
  assert.ok(Math.abs(matrix3Determinant(world.orb.rotMatrix) - 1) < 1e-5);

  const finalDistToCenter = Math.hypot(world.orb.x - 640, world.orb.y - 400);
  assert.ok(finalDistToCenter < 8, `Expected sphere to roll back to center (<8px), got ${finalDistToCenter}`);
  assert.equal(eruptedBody.textRevealSec, 0);
});

test('Layer 3 (Dual Gesture: Drag & Toss vs Stationary Deep-Dive): Dragging early rolls & tosses sphere without abyssal explosion; holding still stays locked in dive', () => {
  const world = new PoolWorld({ width: 1280, height: 800 });
  world.seedInitialItems(loadInnerTheaterScenario().seeds);

  // Case A: Early drag & toss switches cleanly to 'dragging' -> 'ricochet' -> rolls home
  world.pointerDownOrb(1000, 0.1, 0.1, 640, 400);
  world.pointerMoveOrb(640 - 45, 400 - 30, 1020);
  const wake = world.pointerMoveOrb(640 - 110, 400 - 75, 1040);
  assert.equal(world.orb.roamPhase, 'dragging');
  assert.equal(world.orb.rawDepth, 0);
  assert.ok(wake && wake.strength > 0, 'Expected wake ripple while dragging metallic sphere');

  const releaseRes = world.pointerUpOrb(1050);
  assert.equal(releaseRes, null, 'Dragging release should toss sphere instead of triggering abyssal explosion');
  assert.equal(world.orb.roamPhase, 'ricochet');

  for (let i = 0; i < 360; i += 1) {
    world.step(0.016, 1066 + i * 16);
  }
  assert.ok(Math.hypot(world.orb.x - 640, world.orb.y - 400) < 8, 'Expected tossed sphere to roll smoothly back to center');

  // Case B: Stationary hold reaching deep dive (`rawDepth >= 0.58`) ignores small hand jitter
  let t = 9000;
  world.pointerDownOrb(t, 0.2, -0.2, 640, 400);
  for (let i = 0; i < 40; i += 1) {
    t += 16;
    world.step(0.016, t);
  }
  assert.ok(world.orb.rawDepth >= 0.58);
  world.pointerMoveOrb(665, 420, t + 16);
  assert.equal(world.orb.isDragging, false);
  assert.equal(world.orb.roamPhase, 'diving');
});
