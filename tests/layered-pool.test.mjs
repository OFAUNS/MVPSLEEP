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

test('Layer 1 (Domain): createPoolItem generates diverse random shapes, masses, and dual photo/thought modes', () => {
  const { seeds, derivatives } = loadInnerTheaterScenario();
  assert.equal(seeds.length, 10);
  assert.ok(derivatives.length >= 22);

  const shapeTypes = new Set([...seeds, ...derivatives].map((it) => it.shape.shapeType));
  assert.ok(shapeTypes.size >= 4, `Expected >=4 distinct shapes, got ${[...shapeTypes]}`);

  const photoItem = createPoolItem({
    id: 'p1',
    title: '宵夜照',
    imageUrl: 'blob:http://localhost:4173/photo1',
  });
  assert.equal(photoItem.kind, 'photo');
  assert.equal(photoItem.hasRealImage, true);
});

test('Layer 1 & 2 (Causal Chain-Split): Pressing & releasing erupts direct tier-1 then tier-2 inner-monologue children of sucked-in seeds', () => {
  const scenario = loadInnerTheaterScenario();
  const deck = new ItemDeck({ initialActiveCount: 10 });
  const surface = deck.loadTheaterScenario(scenario);

  const alarmSeed = surface.find((it) => it.chainKey === 'alarm');
  assert.ok(alarmSeed);

  // Release #1 with `alarm` closest to center -> erupts `alarm-1` ("現在立刻睡著，還剩 5 小時 14 分…")
  const burst1 = deck.popNextForSplash(1, [alarmSeed]);
  assert.equal(burst1.length, 1);
  assert.equal(burst1[0].chainKey, 'alarm-1');
  assert.match(burst1[0].title, /5 小時 14 分/);

  // Release #2 with `alarm-1` now closest to center -> unlocks & erupts tier-2 children (`alarm-2`, `alarm-3`)!
  const burst2 = deck.popNextForSplash(2, [burst1[0]]);
  assert.equal(burst2.length, 2);
  assert.equal(burst2[0].parentChainKey, 'alarm-1');
  assert.match(burst2[0].title, /越算剩幾小時腦袋越清醒/);
});

test('Layer 2 (Life Input Adapter): Custom typed worry generates immediate stone + underwater overthinking splits', () => {
  const deck = new ItemDeck({ initialActiveCount: 5 });
  const bundle = createThoughtWithSplits('下週提案簡報還沒做完');
  assert.ok(bundle);
  assert.equal(bundle.surfaceItem.kind, 'thought');
  assert.equal(bundle.hiddenSplits.length, 2);

  const added = deck.appendImmediateWithSplits([bundle.surfaceItem], bundle.hiddenSplits);
  const splitOut = deck.popNextForSplash(1, added);
  assert.equal(splitOut.length, 1);
  assert.match(splitOut[0].title, /下週提案簡報還沒做完/);
});

test('Layer 2 (Local Archive Adapter): Parses streaming ZIP with ChatGPT conversations.json & Google Takeout HTML into polymorphic PoolItems', async () => {
  const chatJson = JSON.stringify([
    {
      title: '失眠對話',
      mapping: {
        sys: { message: { author: { role: 'system' }, create_time: 1765550000, content: { parts: ['sys'] } } },
        u1: {
          message: {
            author: { role: 'user' },
            create_time: Math.floor(Date.parse('2026-12-10T18:15:00Z') / 1000), // 02:15 local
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
  const badges = items.map((i) => i.sender).sort();
  assert.deepEqual(badges, ['✨ Gemini', '🤖 ChatGPT']);
});

test('Layer 3 (Physics View-2): Full-size 3D rolling sphere at center, unbounded abyssal dive darkening, surface breach, and solid bounce', () => {
  const deck = new ItemDeck({ initialActiveCount: 10 });
  const initial = deck.loadTheaterScenario(loadInnerTheaterScenario());
  const world = new PoolWorld({ width: 1280, height: 800 });
  world.seedInitialItems(initial);

  let nowMs = 1000;
  for (let c = 0; c < 10; c += 1) {
    world.pointerDownOrb(nowMs, 0.4, -0.3);
    nowMs += 60;
    world.pointerUpOrb(nowMs);
    for (let f = 0; f < 8; f += 1) {
      nowMs += 16;
      world.step(0.016, nowMs);
    }
  }

  assert.ok(world.orb.rawDepth > 2.8);
  assert.ok(world.orb.apparentScale >= 0.93);
  assert.ok(world.orb.diveDarkness > 0.78);
  assert.ok(Math.abs(matrix3Determinant(world.orb.rotMatrix) - 1) < 1e-5);

  nowMs += 800;
  const res = world.step(0.016, nowMs);
  assert.ok(res.explosion?.exploded);
  assert.ok(world.orb.breachBurst > 0.75);
  assert.ok(world.orb.diveDarkness < 0.05);
});
