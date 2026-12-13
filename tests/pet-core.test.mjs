import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { evaluateSleepMood } from '../src/pet-core/pet-config.js';
import { PetOrbState } from '../src/pet-core/pet-state.js';

const ROOT = resolve(import.meta.dirname, '..');

function matrix3Det(m) {
  return (
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[3] * (m[1] * m[8] - m[2] * m[7]) +
    m[6] * (m[1] * m[5] - m[2] * m[4])
  );
}

test('Pet Core (Sleep Routine Mood): Correctly distinguishes day, winddown (30m before bedtime), latenight, and forceLateNight', () => {
  const day = evaluateSleepMood(new Date('2026-12-13T14:20:00'), '23:30', false);
  assert.equal(day.phase, 'day');
  assert.equal(day.nightFactor, 0);

  const winddown = evaluateSleepMood(new Date('2026-12-13T23:12:00'), '23:30', false);
  assert.equal(winddown.phase, 'winddown');
  assert.ok(winddown.nightFactor > 0.25 && winddown.nightFactor < 0.7);

  const late = evaluateSleepMood(new Date('2026-12-14T01:15:00'), '23:30', false);
  assert.equal(late.phase, 'latenight');
  assert.ok(late.nightFactor > 0.9);

  const forced = evaluateSleepMood(new Date('2026-12-13T14:20:00'), '23:30', true);
  assert.equal(forced.phase, 'latenight');
  assert.ok(forced.nightFactor > 0.9);
});

test('Pet Core (Drag & Throw Physics): Toss glides, bounces off viewport walls, and keeps 3D rolling matrix orthonormal', () => {
  const pet = new PetOrbState({ viewportWidth: 800, viewportHeight: 600 });
  const startX = pet.x;
  const startY = pet.y;

  pet.pointerDown(startX, startY, 1000);
  pet.pointerMove(startX - 40, startY - 25, 1020);
  pet.pointerMove(startX - 95, startY - 60, 1040);
  const up = pet.pointerUp(1050, new Date('2026-12-13T15:00:00'));

  assert.equal(up.wasDrag, true);
  assert.equal(up.burst, false);
  assert.ok(Math.hypot(pet.vx, pet.vy) > 400, 'Expected brisk toss velocity');

  let bounced = false;
  for (let i = 0; i < 160; i += 1) {
    const res = pet.step(0.016, 1066 + i * 16, new Date('2026-12-13T15:00:00'));
    if (res.bouncedWall) bounced = true;
    assert.ok(pet.x >= pet.marginPx - 0.1 && pet.x <= 800 - pet.marginPx + 0.1);
    assert.ok(pet.y >= pet.marginPx - 0.1 && pet.y <= 600 - pet.marginPx + 0.1);
  }

  assert.equal(bounced, true, 'Expected thrown metallic sphere to bounce off viewport edge');
  assert.ok(Math.abs(matrix3Det(pet.rotMatrix) - 1) < 1e-5, 'Expected det(rotMatrix) === 1');
});

test('Pet Core (Proportional Charge-Up Spray -> 5s Auto-Fade Removal): Holding longer sprays more bouncing droplets that vanish cleanly after 5s', () => {
  // Short hold (~0.55s)
  const shortPet = new PetOrbState({ viewportWidth: 1000, viewportHeight: 700, forceLateNight: true });
  shortPet.pointerDown(shortPet.x, shortPet.y, 1000);
  for (let i = 1; i <= 35; i += 1) {
    shortPet.step(0.016, 1000 + i * 16, new Date('2026-12-14T01:25:00'));
  }
  const shortRelease = shortPet.pointerUp(1600, new Date('2026-12-14T01:25:00'));
  assert.equal(shortRelease.burst, true);
  assert.ok(shortRelease.dropletCount >= 2, `Expected >=2 droplets on short hold, got ${shortRelease.dropletCount}`);
  assert.ok(shortRelease.whisper.includes('01:25'));

  // Long hold (~2.6s) -> sprays strictly more droplets (up to maxCount 14)
  const longPet = new PetOrbState({ viewportWidth: 1000, viewportHeight: 700, forceLateNight: true });
  longPet.pointerDown(longPet.x, longPet.y, 2000);
  for (let i = 1; i <= 165; i += 1) {
    longPet.step(0.016, 2000 + i * 16, new Date('2026-12-14T01:25:00'));
  }
  const longRelease = longPet.pointerUp(4700, new Date('2026-12-14T01:25:00'));
  assert.equal(longRelease.burst, true);
  assert.ok(
    longRelease.dropletCount > shortRelease.dropletCount && longRelease.dropletCount <= 14,
    `Expected long hold (${longRelease.dropletCount}) > short hold (${shortRelease.dropletCount})`
  );
  assert.equal(longPet.droplets.length, longRelease.dropletCount);
  assert.ok(longPet.droplets.every((d) => d.tag && d.text.length >= 6 && d.width >= 90));

  // Step 4.0s -> droplets travel across the full webpage (>45% of viewport width) and stay inside bounds
  let maxTravel = 0;
  const originX = longPet.x;
  const originY = longPet.y;
  for (let i = 1; i <= 250; i += 1) {
    longPet.step(0.016, 4700 + i * 16, new Date('2026-12-14T01:25:00'));
    for (const d of longPet.droplets) {
      const dist = Math.hypot(d.x - originX, d.y - originY);
      if (dist > maxTravel) maxTravel = dist;
    }
  }
  assert.ok(maxTravel > 500, `Expected droplets to fly across the full webpage (>500px), got ${maxTravel}`);
  assert.equal(longPet.droplets.length, longRelease.dropletCount);
  assert.ok(longPet.droplets.every((d) => d.x > 0 && d.x < 1000 && d.y > 0 && d.y < 700));

  // Step another 1.15s (total 5.15s > 5.0s lifetime) -> ALL droplets faded and removed!
  for (let i = 1; i <= 75; i += 1) {
    longPet.step(0.016, 8700 + i * 16, new Date('2026-12-14T01:25:00'));
  }
  assert.equal(longPet.droplets.length, 0, 'Expected all sprayed droplets to vanish after 5 seconds');
});

test('Shared Core Sync, Chrome Extension Integrity & Downloadable .zip Package', () => {
  const srcDir = join(ROOT, 'src', 'pet-core');
  const dstDir = join(ROOT, 'extensions', 'chrome-orb-pet', 'core');
  const srcFiles = readdirSync(srcDir).filter((f) => f.endsWith('.js')).sort();
  const dstFiles = readdirSync(dstDir).filter((f) => f.endsWith('.js')).sort();

  assert.deepEqual(dstFiles, srcFiles);
  for (const f of srcFiles) {
    assert.equal(
      readFileSync(join(dstDir, f), 'utf8'),
      readFileSync(join(srcDir, f), 'utf8'),
      `Expected synced ${f} to match src/pet-core/${f}`
    );
  }

  const manifest = JSON.parse(
    readFileSync(join(ROOT, 'extensions', 'chrome-orb-pet', 'manifest.json'), 'utf8')
  );
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual(manifest.permissions, ['storage']);

  for (const size of [16, 48, 128]) {
    const png = readFileSync(join(ROOT, 'extensions', 'chrome-orb-pet', 'icons', `icon-${size}.png`));
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `Valid PNG header for icon-${size}.png`);
  }

  const zip = readFileSync(join(ROOT, 'downloads', 'mvpsleep-orb-pet.zip'));
  assert.deepEqual([...zip.subarray(0, 4)], [0x50, 0x4b, 0x03, 0x04], 'Valid ZIP local file header PK\\x03\\x04');
  assert.ok(zip.includes(Buffer.from('mvpsleep-orb-pet/manifest.json')), 'ZIP includes manifest.json');
  assert.ok(zip.includes(Buffer.from('mvpsleep-orb-pet/core/pet-widget.js')), 'ZIP includes shared pet-widget.js');

  // Phase 2 Windows Desktop Pet shares the exact same pet-core byte-for-byte
  const desktopCoreDst = join(ROOT, 'desktop', 'web', 'core');
  for (const f of srcFiles) {
    assert.equal(
      readFileSync(join(desktopCoreDst, f), 'utf8'),
      readFileSync(join(srcDir, f), 'utf8'),
      `Expected synced desktop ${f} to match src/pet-core/${f}`
    );
  }
  const desktopIcon256 = readFileSync(join(ROOT, 'desktop', 'icons', 'icon-256.png'));
  assert.deepEqual([...desktopIcon256.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'Valid PNG header for desktop icon-256.png');
});
