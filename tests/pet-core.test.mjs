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

test('Pet Core (Long-Press Mini-Abyssal Burst): Holding >= 320ms charges sphere and releasing triggers bubble burst + whisper', () => {
  const pet = new PetOrbState({ viewportWidth: 1280, viewportHeight: 800, forceLateNight: true });
  pet.pointerDown(pet.x, pet.y, 2000);

  for (let i = 1; i <= 60; i += 1) {
    pet.step(0.016, 2000 + i * 16, new Date('2026-12-14T01:25:00'));
  }

  assert.ok(pet.chargeDepth > 0.8, `Expected chargeDepth > 0.8, got ${pet.chargeDepth}`);
  assert.ok(pet.apparentScale < 0.9, `Expected sphere shrink during charge, got ${pet.apparentScale}`);

  const release = pet.pointerUp(3000, new Date('2026-12-14T01:25:00'));
  assert.equal(release.burst, true);
  assert.equal(release.bubbleCount, 6);
  assert.ok(release.whisper.includes('01:25'), `Expected formatted clock time in whisper, got "${release.whisper}"`);
  assert.ok(pet.reboundPop > 0.15);
});

test('Shared Core Sync & Chrome Extension Integrity: extensions/chrome-orb-pet/core matches src/pet-core byte-for-byte with valid manifest & PNG icons', () => {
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
});
