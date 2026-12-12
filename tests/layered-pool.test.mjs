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

test('Layer 1 (Domain): createPoolItem enforces immutable contract and auto-generates visual cover when imageUrl missing', () => {
  const withoutImg = createPoolItem({
    id: 'm1',
    title: '深夜帳單通知',
    sender: 'Bank',
  });
  assert.equal(Object.isFrozen(withoutImg), true);
  assert.equal(withoutImg.hasRealImage, false);
  assert.match(withoutImg.imageUrl, /^data:image\/svg\+xml/);

  const withImg = createPoolItem({
    id: 'm2',
    title: '商品海報',
    sender: 'Shop',
    imageUrl: 'https://images.example.com/banner.jpg',
  });
  assert.equal(withImg.hasRealImage, true);
  assert.equal(withImg.imageUrl, 'https://images.example.com/banner.jpg');
});

test('Layer 1 (Domain): ItemDeck splits active surface items from underwater reserve and endlessly supplies splash eruptions', () => {
  const mockItems = loadMockMailPoolItems();
  assert.equal(mockItems.length, 24);

  const deck = new ItemDeck({ initialActiveCount: 10 });
  const initialSurface = deck.loadBatch(mockItems);
  assert.equal(initialSurface.length, 10);
  assert.equal(deck.getReserveCount(), 14);

  // Even if we pop 30 items across multiple explosions, deck recycles cleanly without returning empty
  const wave1 = deck.popNextForSplash(5);
  const wave2 = deck.popNextForSplash(12);
  const wave3 = deck.popNextForSplash(8);
  assert.equal(wave1.length, 5);
  assert.equal(wave2.length, 12);
  assert.equal(wave3.length, 8);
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
        parts: [
          {
            mimeType: 'text/html',
            body: { data: encodeBase64Url(htmlWithPixelAndHero) },
          },
        ],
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
  assert.equal(items[0].sender, 'Midnight Store');
  assert.equal(items[0].title, '限時免運海報優惠');
  assert.equal(items[0].imageUrl, 'https://cdn.shop.example.com/promo-jacket-800x600.jpg');
  assert.equal(items[1].imageUrl, 'blob:http://localhost:4173/fake-attachment-uuid');
});

test('Layer 3 (Physics): Clicking center orb sinks deeper & pulls items inward; releasing blasts items outward and spawns more', () => {
  const deck = new ItemDeck({ initialActiveCount: 10 });
  const initial = deck.loadBatch(loadMockMailPoolItems());
  const world = new PoolWorld({ width: 1280, height: 800 });
  world.seedInitialItems(initial);

  const initialAvgRadius = world.getAverageRadiusFromCenter();
  assert.ok(initialAvgRadius > 200, 'Items start distributed around the pool');

  // Simulate repeated clicks on the center Focus Orb
  let nowMs = 1000;
  for (let c = 0; c < 4; c += 1) {
    world.pointerDownOrb(nowMs);
    nowMs += 80;
    world.pointerUpOrb(nowMs);
    // Step 15 frames between clicks while suction pulls cards inward
    for (let f = 0; f < 15; f += 1) {
      nowMs += 16;
      world.step(0.016, nowMs);
    }
  }

  const sunkenDepth = world.orb.depth;
  const clusteredAvgRadius = world.getAverageRadiusFromCenter();
  assert.ok(sunkenDepth > 0.55, `Expected orb to sink deeply, got ${sunkenDepth}`);
  assert.ok(world.orb.focusZoom > 1.05, 'Camera focus zoom increases as orb sinks');
  assert.ok(
    clusteredAvgRadius < initialAvgRadius * 0.65,
    `Items should gather toward center (${clusteredAvgRadius} vs ${initialAvgRadius})`
  );

  // Stop clicking past comboWindowMs -> orb rebounds violently, blasts items, and requests new spawns!
  nowMs += 800;
  const stepResult = world.step(0.016, nowMs);
  assert.ok(stepResult.explosion?.exploded, 'Stopping clicks triggers upward rebound explosion');
  assert.ok(stepResult.explosion.spawnCount >= 3, 'Deep sink release spawns multiple new items');

  // Erupt the newly popped items from underwater reserve onto the pool!
  const spawned = deck.popNextForSplash(stepResult.explosion.spawnCount);
  world.eruptItemsFromCenter(spawned, stepResult.explosion.releaseDepth);
  assert.equal(world.bodies.length, 10 + spawned.length);

  // Advance physics 0.45s and confirm items scatter outward and bounce inside bounds
  for (let f = 0; f < 28; f += 1) {
    nowMs += 16;
    world.step(0.016, nowMs);
  }
  const scatteredAvgRadius = world.getAverageRadiusFromCenter();
  assert.ok(
    scatteredAvgRadius > clusteredAvgRadius * 1.45,
    `Items should scatter outward after release (${scatteredAvgRadius} vs ${clusteredAvgRadius})`
  );
});
