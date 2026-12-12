import test from 'node:test';
import assert from 'node:assert/strict';

import { createPoolItem } from '../src/domain/pool-item.js';
import { ItemDeck } from '../src/domain/item-deck.js';
import {
  extractHeroImageFromHtml,
  parseGmailMessagesToPoolItems,
} from '../src/adapters/gmail-adapter.js';
import { loadMockMailPoolItems } from '../src/adapters/mock-mail-adapter.js';
import { PoolWorld } from '../src/physics/pool-world.js';

function encodeBase64Url(str) {
  return Buffer.from(str, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function matrix3Determinant(m) {
  return (
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[3] * (m[1] * m[8] - m[2] * m[7]) +
    m[6] * (m[1] * m[5] - m[2] * m[4])
  );
}

test('Layer 1 (Domain): createPoolItem generates diverse random shapes, sizes, collision radii, and masses', () => {
  const mockItems = loadMockMailPoolItems();
  const shapeTypes = new Set(mockItems.map((it) => it.shape.shapeType));
  const masses = new Set(mockItems.map((it) => it.shape.mass));

  assert.ok(shapeTypes.size >= 4, `Expected >=4 distinct shape archetypes, got ${[...shapeTypes]}`);
  assert.ok(masses.size >= 8, 'Items have varied physical masses');

  const withoutImg = createPoolItem({ id: 'm1', title: '深夜帳單通知', sender: 'Bank' });
  assert.equal(Object.isFrozen(withoutImg), true);
  assert.equal(Object.isFrozen(withoutImg.shape), true);
  assert.match(withoutImg.imageUrl, /^data:image\/svg\+xml/);
});

test('Layer 1 (Domain): ItemDeck splits active surface items from underwater reserve and endlessly supplies splash eruptions', () => {
  const mockItems = loadMockMailPoolItems();
  const deck = new ItemDeck({ initialActiveCount: 11 });
  const initialSurface = deck.loadBatch(mockItems);
  assert.equal(initialSurface.length, 11);
  assert.equal(deck.getReserveCount(), 13);

  const wave1 = deck.popNextForSplash(8);
  const wave2 = deck.popNextForSplash(14);
  assert.equal(wave1.length, 8);
  assert.equal(wave2.length, 14);
});

test('Layer 2 (Adapter): Gmail parser skips 1x1 tracking pixels and extracts real hero images & attachment URLs', () => {
  const htmlWithPixelAndHero = `
    <html><body>
      <img src="https://tracker.example.com/open?id=123" width="1" height="1" />
      <img src="https://cdn.example.com/spacer.gif" />
      <img src="https://cdn.shop.example.com/promo-jacket-800x600.jpg" width="600" />
    </body></html>
  `;
  assert.equal(
    extractHeroImageFromHtml(htmlWithPixelAndHero),
    'https://cdn.shop.example.com/promo-jacket-800x600.jpg'
  );

  const rawGmailMessages = [
    {
      id: 'msg-html',
      internalDate: '1765558920000',
      payload: {
        headers: [
          { name: 'From', value: '"Midnight Store" <deals@shop.example.com>' },
          { name: 'Subject', value: '限時免運海報優惠' },
        ],
        mimeType: 'multipart/alternative',
        parts: [{ mimeType: 'text/html', body: { data: encodeBase64Url(htmlWithPixelAndHero) } }],
      },
    },
    {
      id: 'msg-att',
      internalDate: '1765559520000',
      payload: {
        headers: [
          { name: 'From', value: 'Design Team <design@studio.example.com>' },
          { name: 'Subject', value: '最新視覺截圖附件' },
        ],
        mimeType: 'multipart/mixed',
        parts: [
          {
            mimeType: 'image/png',
            filename: 'mockup.png',
            body: { attachmentId: 'att-99', size: 84000 },
          },
        ],
      },
    },
  ];

  const attMap = new Map([['msg-att:att-99', 'blob:http://localhost:4173/fake-attachment-uuid']]);
  const items = parseGmailMessagesToPoolItems(rawGmailMessages, attMap);

  assert.equal(items.length, 2);
  assert.equal(items[0].imageUrl, 'https://cdn.shop.example.com/promo-jacket-800x600.jpg');
  assert.equal(items[1].imageUrl, 'blob:http://localhost:4173/fake-attachment-uuid');
  assert.ok(items[0].shape.collisionRadiusPx > 25);
});

test('Layer 3 (Physics): Unbounded sinking past depth > 3.0, View-1 perspective shrink, 3D rolling matrix orthonormality, and abyssal explosion', () => {
  const deck = new ItemDeck({ initialActiveCount: 11 });
  const initial = deck.loadBatch(loadMockMailPoolItems());
  const world = new PoolWorld({ width: 1280, height: 800 });
  world.seedInitialItems(initial);

  const initialAvgRadius = world.getAverageRadiusFromCenter();
  const initialRot0 = world.orb.rotMatrix[0];

  // Click center sphere 12 times in a combo -> must exceed old 1.0 cap by far (unbounded!)
  let nowMs = 1000;
  for (let c = 0; c < 12; c += 1) {
    world.pointerDownOrb(nowMs, 0.45, -0.35);
    nowMs += 60;
    world.pointerUpOrb(nowMs);
    for (let f = 0; f < 8; f += 1) {
      nowMs += 16;
      world.step(0.016, nowMs);
    }
  }

  assert.ok(
    world.orb.rawDepth > 3.2,
    `Expected unbounded rawDepth > 3.2 after 12 clicks, got ${world.orb.rawDepth}`
  );
  assert.ok(
    world.orb.apparentScale < 0.6,
    `Expected View-1 abyssal perspective shrink, got ${world.orb.apparentScale}`
  );

  // Verify 3D sphere rotation matrix actually rolled AND remained strictly orthonormal (det === 1)
  assert.notEqual(world.orb.rotMatrix[0], initialRot0, 'Sphere rotation matrix rolled in 3D');
  const det = matrix3Determinant(world.orb.rotMatrix);
  assert.ok(Math.abs(det - 1) < 1e-5, `Expected orthonormal det=1, got ${det}`);

  const clusteredAvgRadius = world.getAverageRadiusFromCenter();
  assert.ok(
    clusteredAvgRadius < initialAvgRadius * 0.55,
    `Items pulled deep into water crater (${clusteredAvgRadius} vs ${initialAvgRadius})`
  );

  // Stop clicking -> abyssal rebound explosion spawns a large burst of new items
  nowMs += 800;
  const stepResult = world.step(0.016, nowMs);
  assert.ok(stepResult.explosion?.exploded);
  assert.ok(
    stepResult.explosion.spawnCount >= 6,
    `Deep unbounded press should spawn >= 6 items, got ${stepResult.explosion.spawnCount}`
  );
});

test('Layer 3 (Physics): Floating items bounce off the solid central 3D sphere at rest and transfer 3D rolling spin', () => {
  const world = new PoolWorld({ width: 1280, height: 800 });
  const testItem = createPoolItem({ id: 'hit-test', title: '碰撞測試', sender: 'Test' });
  world.bodies = [
    world.createBodyFromItem(testItem, 640 - 95, 400, 420, 0, 1, 0),
  ];
  const prevOmegaY = world.orb.omega.y;

  for (let i = 0; i < 12; i += 1) {
    world.step(0.016, 1000 + i * 16);
  }

  const b = world.bodies[0];
  const dist = Math.hypot(b.x - 640, b.y - 400);
  const minSep = world.orb.apparentRadiusPx + b.radius * 0.88;
  assert.ok(dist >= minSep - 1, `Card bounced outside solid sphere rim (${dist} >= ${minSep})`);
  assert.ok(b.vx < 0, `Card reversed horizontal velocity upon hitting center sphere (vx=${b.vx})`);
  assert.notEqual(world.orb.omega.y, prevOmegaY, 'Impact transferred 3D rolling spin to center sphere');
});
