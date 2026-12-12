import test from 'node:test';
import assert from 'node:assert/strict';

import { createPoolItem } from '../src/domain/pool-item.js';
import { ItemDeck } from '../src/domain/item-deck.js';
import {
  extractHeroImageFromHtml,
  normalizeAndValidateClientId,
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
});

test('Layer 2 (Adapter): normalizeAndValidateClientId prevents 401 invalid_client and extracts web.client_id from OAuth JSON', () => {
  const validRaw = ' "491827364512-k8j2m9x1p4q7r5t3v6w0.apps.googleusercontent.com" ';
  const resValid = normalizeAndValidateClientId(validRaw);
  assert.equal(resValid.valid, true);
  assert.equal(resValid.clientId, '491827364512-k8j2m9x1p4q7r5t3v6w0.apps.googleusercontent.com');

  const googleDownloadJson = JSON.stringify({
    web: {
      client_id: '491827364512-abcdef1234567890.apps.googleusercontent.com',
      project_id: 'mvp-pool',
      client_secret: 'GOCSPX-should-never-be-kept',
    },
  });
  const resJson = normalizeAndValidateClientId(googleDownloadJson);
  assert.equal(resJson.valid, true);
  assert.equal(resJson.clientId, '491827364512-abcdef1234567890.apps.googleusercontent.com');

  const desktopJson = JSON.stringify({
    installed: { client_id: '491827364512-desktop12345.apps.googleusercontent.com' },
  });
  const resDesktop = normalizeAndValidateClientId(desktopJson);
  assert.equal(resDesktop.valid, false);
  assert.match(resDesktop.reason, /Web application/);

  assert.equal(normalizeAndValidateClientId('AIzaSyB123456789012345678901234').valid, false);
  assert.equal(normalizeAndValidateClientId('cheny4314@gmail.com').valid, false);
  assert.equal(normalizeAndValidateClientId('123456789-xxx.apps.googleusercontent.com').valid, false);
});

test('Layer 3 (Physics View-2): Sphere stays full-sized rolling at center while ocean darkens unboundedly, then breaches back to light on release', () => {
  const deck = new ItemDeck({ initialActiveCount: 11 });
  const initial = deck.loadBatch(loadMockMailPoolItems());
  const world = new PoolWorld({ width: 1280, height: 800 });
  world.seedInitialItems(initial);

  const initialAvgRadius = world.getAverageRadiusFromCenter();
  const initialRot0 = world.orb.rotMatrix[0];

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

  assert.ok(world.orb.rawDepth > 3.4, `Unbounded dive depth > 3.4, got ${world.orb.rawDepth}`);
  assert.ok(
    world.orb.apparentScale >= 0.93,
    `View-2 keeps sphere full-sized at center (${world.orb.apparentScale})`
  );
  assert.ok(
    world.orb.diveDarkness > 0.82,
    `Surrounding ocean darkens deeply into abyss (${world.orb.diveDarkness})`
  );

  assert.notEqual(world.orb.rotMatrix[0], initialRot0);
  const det = matrix3Determinant(world.orb.rotMatrix);
  assert.ok(Math.abs(det - 1) < 1e-5);

  const clusteredAvgRadius = world.getAverageRadiusFromCenter();
  assert.ok(clusteredAvgRadius < initialAvgRadius * 0.62);

  // Stop clicking -> shoots back into bright surface (`breachBurst > 0.8`, `diveDarkness === 0`)!
  nowMs += 800;
  const stepResult = world.step(0.016, nowMs);
  assert.ok(stepResult.explosion?.exploded);
  assert.ok(world.orb.breachBurst > 0.8, 'Breach burst lights up surface on release');
  assert.ok(world.orb.diveDarkness < 0.05, 'Darkness immediately clears on surface breach');
  assert.ok(stepResult.explosion.spawnCount >= 6);
});

test('Layer 3 (Physics): Floating items bounce off the solid central 3D sphere at rest and transfer 3D rolling spin', () => {
  const world = new PoolWorld({ width: 1280, height: 800 });
  const testItem = createPoolItem({ id: 'hit-test', title: '碰撞測試', sender: 'Test' });
  world.bodies = [world.createBodyFromItem(testItem, 640 - 98, 400, 420, 0, 1, 0)];
  const prevOmegaY = world.orb.omega.y;

  for (let i = 0; i < 12; i += 1) {
    world.step(0.016, 1000 + i * 16);
  }

  const b = world.bodies[0];
  const dist = Math.hypot(b.x - 640, b.y - 400);
  const minSep = world.orb.apparentRadiusPx + b.radius * 0.88;
  assert.ok(dist >= minSep - 1);
  assert.ok(b.vx < 0);
  assert.notEqual(world.orb.omega.y, prevOmegaY);
});
