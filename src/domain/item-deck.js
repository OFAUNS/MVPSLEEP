/**
 * Domain Layer — Causal Chain-Split `ItemDeck`
 *
 * Manages:
 * 1. Initial Seed Thoughts / Imported Surface Items
 * 2. Causal Derivative Pool (`parentChainKey` -> `chainKey`): when the user presses the
 *    central 3D metallic sphere into the abyss and lets go, prioritizes splitting out the
 *    2nd-order and 3rd-order inner-monologue thoughts corresponding to the parent items
 *    that were just sucked closest to the sphere!
 * 3. User Imported Reserve Queue (excess photos, screenshots, or ChatGPT/Google history records)
 * 4. Endless Overthinking Echoes fallback so deep-sea releases never run dry.
 */

import { createPoolItem } from './pool-item.js';

export class ItemDeck {
  constructor({ initialActiveCount = 10 } = {}) {
    this.initialActiveCount = initialActiveCount;
    this.derivativePool = [];
    this.userReserveQueue = [];
    this.historyCatalog = [];
    this.spawnGeneration = 1;
  }

  /**
   * Initialize deck with built-in Everyday Inner-Theater `{ seeds, derivatives }`.
   */
  loadTheaterScenario({ seeds = [], derivatives = [] } = {}) {
    const normSeeds = seeds.map((s) => (Object.isFrozen(s) ? s : createPoolItem(s)));
    const normDerivatives = derivatives.map((d) => (Object.isFrozen(d) ? d : createPoolItem(d)));

    const initCount = Math.max(1, this.initialActiveCount);
    const surface = normSeeds.slice(0, initCount);
    const extraSeeds = normSeeds.slice(initCount);

    this.derivativePool = [...normDerivatives];
    this.userReserveQueue = [...extraSeeds];
    this.historyCatalog = [...normSeeds, ...normDerivatives];
    return surface;
  }

  /**
   * Batch-load user's personal batch (e.g. 20 selected photos or 50 ChatGPT/Google records),
   * optionally replacing or merging onto the pool.
   */
  loadBatch(rawItems, customInitialCount) {
    const normalized = (rawItems || []).map((it) =>
      Object.isFrozen(it) && it.shape ? it : createPoolItem(it)
    );
    const initCount = Math.max(1, customInitialCount ?? this.initialActiveCount);
    const surface = normalized.slice(0, initCount);

    this.userReserveQueue = normalized.slice(initCount);
    this.derivativePool = [];
    this.historyCatalog = [...normalized];
    return surface;
  }

  /**
   * Drop immediate items (e.g. a typed worry or `Ctrl+V` pasted screenshot) onto the pool,
   * while optionally burying its causal split derivatives underwater (`hiddenSplits`)!
   */
  appendImmediateWithSplits(surfaceItems = [], hiddenSplits = []) {
    const normSurface = surfaceItems.map((it) =>
      Object.isFrozen(it) && it.shape ? it : createPoolItem(it)
    );
    const normSplits = hiddenSplits.map((it) =>
      Object.isFrozen(it) && it.shape ? it : createPoolItem(it)
    );

    // Put user's custom thought splits at the front of derivativePool so pressing the ball erupts them right away!
    this.derivativePool.unshift(...normSplits);
    this.historyCatalog.unshift(...normSurface, ...normSplits);
    return normSurface;
  }

  /**
   * Queue extra user items (e.g. when user drops 25 photos or a history archive while keeping current pool alive).
   */
  enqueueUserReserves(rawItems = []) {
    const normalized = rawItems.map((it) =>
      Object.isFrozen(it) && it.shape ? it : createPoolItem(it)
    );
    this.userReserveQueue.unshift(...normalized);
    this.historyCatalog.push(...normalized);
  }

  /**
   * Pop `count` items to erupt when the center 3D sphere breaches back to the bright surface!
   * @param {number} count
   * @param {Array<Object>} prioritizedActiveItems - items currently on the pool, sorted closest-to-center first!
   */
  popNextForSplash(count = 3, prioritizedActiveItems = []) {
    const target = Math.max(0, Math.round(count));
    const popped = [];

    // Ordered list of active chainKeys (closest to center vortex gets first split priority!)
    const orderedActiveKeys = [];
    const activeKeySet = new Set();
    for (const item of prioritizedActiveItems) {
      if (item?.chainKey && !activeKeySet.has(item.chainKey)) {
        activeKeySet.add(item.chainKey);
        orderedActiveKeys.push(item.chainKey);
      }
    }

    // 1. First, split causal derivatives of active thoughts sucked closest to the center sphere!
    if (this.derivativePool.length > 0 && orderedActiveKeys.length > 0) {
      for (const parentKey of orderedActiveKeys) {
        if (popped.length >= target) break;
        // Find all available direct children of this parentKey (take up to 2 per parent per explosion for variety)
        let takenForParent = 0;
        for (let i = 0; i < this.derivativePool.length && popped.length < target; ) {
          const cand = this.derivativePool[i];
          if (cand.parentChainKey === parentKey && takenForParent < 2) {
            this.derivativePool.splice(i, 1);
            this.spawnGeneration += 1;
            const spawned = createPoolItem({
              ...cand,
              id: `${cand.id}-s${this.spawnGeneration}`,
            });
            popped.push(spawned);
            takenForParent += 1;
          } else {
            i += 1;
          }
        }
      }
    }

    // 2. Next, erupt any queued user photos / ChatGPT / Google history fragments waiting underwater!
    while (popped.length < target && this.userReserveQueue.length > 0) {
      const nextUserItem = this.userReserveQueue.shift();
      this.spawnGeneration += 1;
      popped.push(
        createPoolItem({
          ...nextUserItem,
          id: `${nextUserItem.id}-u${this.spawnGeneration}`,
        })
      );
    }

    // 3. Next, any remaining unspawned inner-theater derivatives
    while (popped.length < target && this.derivativePool.length > 0) {
      const nextDeriv = this.derivativePool.shift();
      this.spawnGeneration += 1;
      popped.push(
        createPoolItem({
          ...nextDeriv,
          id: `${nextDeriv.id}-d${this.spawnGeneration}`,
        })
      );
    }

    // 4. Endless fallback: generate fresh Overthinking Echoes from historyCatalog so explosions never go empty!
    while (popped.length < target && this.historyCatalog.length > 0) {
      const idx = this.spawnGeneration % this.historyCatalog.length;
      const base = this.historyCatalog[idx];
      this.spawnGeneration += 1;
      const echoTitle =
        base.kind === 'photo'
          ? base.title
          : base.title.startsWith('還在想：')
            ? base.title
            : `還在想：${base.title}`;

      popped.push(
        createPoolItem({
          ...base,
          id: `${base.id}-echo-${this.spawnGeneration}`,
          title: echoTitle,
          imageUrl: base.hasRealImage ? base.imageUrl : undefined,
        })
      );
    }

    return popped;
  }

  getReserveCount() {
    return this.userReserveQueue.length + this.derivativePool.length;
  }
}
