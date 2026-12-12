/**
 * Domain Layer — `ItemDeck`
 * Separates "currently floating items on the pool" from "underwater reserve items"
 * that erupt upward whenever the central Focus Orb is released!
 */

import { createPoolItem } from './pool-item.js';

export class ItemDeck {
  constructor({ initialActiveCount = 10 } = {}) {
    this.initialActiveCount = initialActiveCount;
    this.catalog = [];
    this.reserveQueue = [];
    this.spawnGeneration = 1;
  }

  /**
   * Load a fresh dataset (e.g. from Gmail login or initial Mock adapter).
   * Returns the initial slice to place onto the water surface immediately,
   * while queuing the rest underwater for release explosions.
   */
  loadBatch(rawItems, customInitialCount) {
    const normalized = (rawItems || []).map((item) =>
      Object.isFrozen(item) && item.imageUrl ? item : createPoolItem(item)
    );

    this.catalog = normalized;
    const initCount = Math.max(1, customInitialCount ?? this.initialActiveCount);
    const initialSurface = normalized.slice(0, initCount);
    this.reserveQueue = normalized.slice(initCount);

    return initialSurface;
  }

  /**
   * Append newly dropped/imported items directly onto the surface (and into catalog for future recycling).
   */
  appendDirectItems(rawItems) {
    const normalized = (rawItems || []).map((item) =>
      Object.isFrozen(item) && item.imageUrl ? item : createPoolItem(item)
    );
    this.catalog.push(...normalized);
    return normalized;
  }

  /**
   * Pop `count` items from the underwater reserve queue when the center orb rebounds!
   * If the reserve queue runs dry after many explosions, recycles items from `this.catalog`
   * with fresh runtime IDs so "且冒出更多物件" works endlessly.
   */
  popNextForSplash(count = 3) {
    const popped = [];
    const target = Math.max(0, Math.round(count));

    while (popped.length < target) {
      if (this.reserveQueue.length > 0) {
        const base = this.reserveQueue.shift();
        this.spawnGeneration += 1;
        popped.push(
          createPoolItem({
            ...base,
            id: `${base.id}-g${this.spawnGeneration}`,
          })
        );
      } else if (this.catalog.length > 0) {
        // Refill reserve queue in shuffled/rotated order from catalog
        const rotated = this.catalog.map((item, idx) => ({
          ...item,
          id: `${item.id}-r${this.spawnGeneration}-${idx}`,
        }));
        this.spawnGeneration += 1;
        this.reserveQueue.push(...rotated);
      } else {
        break;
      }
    }

    return popped;
  }

  getReserveCount() {
    return this.reserveQueue.length;
  }

  getTotalCatalogCount() {
    return this.catalog.length;
  }
}
