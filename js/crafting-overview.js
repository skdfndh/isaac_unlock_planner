window.findIsaacCraftingOverview = function (api, version, seed, options, available, achievements, onProgress) {
  const {
    PICKUPS, PICKUP_COUNT, RARITY, SPECIAL_SLOT, BLOCKS_PLANETARIUM, SCORE_KEY,
    SCORE_KEY_PLAIN, SCORE_KEYS, rngNext, itemWeights, drawPoint, drawItem, rollFilterOk,
  } = api;
  const limits = Array.from({ length: PICKUP_COUNT }, (_, id) => PICKUPS[id] ? (available ? available[id] || 0 : 8) : 0);
  const bagSize = 8;
  const fixedFlag = 1 << 15;
  // 用组合序号定位原料，每条配方只存两字节的结果和固定配方标记。
  const ways = Array.from({ length: PICKUP_COUNT + 1 }, () => new Uint32Array(bagSize + 1));
  ways[PICKUP_COUNT][0] = 1;
  for (let id = PICKUP_COUNT - 1; id > 0; id--) {
    for (let left = 0; left <= bagSize; left++) {
      for (let copies = 0; copies <= Math.min(left, limits[id]); copies++) {
        ways[id][left] += ways[id + 1][left - copies];
      }
    }
  }
  const outcomes = new Uint16Array(ways[1][bagSize]);
  const recipeCounts = new Uint32Array(fixedFlag);
  let indexedItem = null;
  let itemPositions = null;
  const counts = new Uint8Array(PICKUP_COUNT);
  const bag = new Array(bagSize);
  const best = new Map();
  const tables = new Map();
  const fixedBags = new Map(Object.entries(version.fixed).map(([recipe, item]) => [
    recipe.split(',').reduce((key, id) => key * 32 + Number(id), 0), item,
  ]));
  const unlocked = achievements && Object.fromEntries(Object.entries(version.items).map(([id, item]) => [
    id, item[0] <= 0 || item[0] >= achievements.length || achievements[item[0]] === true,
  ]));
  const canReject = (options.lateStage && !options.greed) || options.keeper || options.lostBR
    || options.taintedLost || options.sacredOrb || options.goldenNo;
  let visited = 0;

  function weightsFor(specials, blocked, score) {
    // 相同的道具池与品质区间共用权重，避免每个材料组都重建一遍。
    const penalized = counts[3] + counts[4] + counts[6] > 0;
    const key = (specials * 2 + Number(Boolean(counts[23] && blocked))) * SCORE_KEYS
      + (penalized ? SCORE_KEY[score] : SCORE_KEY_PLAIN[score]);
    if (tables.has(key)) return tables.get(key);
    const { weights, total } = itemWeights(version, counts, score, options);
    const ids = [], cumulative = [];
    let sum = 0;
    for (let id = 0; id < weights.length; id++) {
      if (weights[id] <= 0) continue;
      ids.push(id);
      cumulative.push(sum += weights[id]);
    }
    const entry = { weights, total, ids, cumulative, margin: total * 1e-4 };
    tables.set(key, entry);
    return entry;
  }

  function draw(entry, rng) {
    const { cumulative, ids, margin } = entry;
    const point = drawPoint(entry.total, rng);
    let low = 0, high = cumulative.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (cumulative[mid] > point) high = mid;
      else low = mid + 1;
    }
    // 临界点按游戏的逐次浮点扣减复算，避免查表改变抽取结果。
    const prev = low ? cumulative[low - 1] : 0;
    if (low === cumulative.length || point - prev < margin || cumulative[low] - point < margin) {
      return drawItem(entry.weights, entry.total, rng);
    }
    return ids[low];
  }

  function remember(item, cost, fixed) {
    outcomes[visited - 1] = item | (fixed ? fixedFlag : 0);
    recipeCounts[item]++;
    const previous = best.get(item);
    if (!previous || cost < previous.cost) best.set(item, { item, cost, fixed, bag: bag.slice() });
  }

  function finish(rng, score, specials, blocked, cost, code) {
    visited++;
    if (visited === 20000 || (visited & 0xfffff) === 0) onProgress?.(snapshot());
    const fixedItem = fixedBags.get(code);
    if (fixedItem != null && (!unlocked || unlocked[fixedItem])) {
      remember(fixedItem, cost - 1024, true);
      return;
    }
    const table = weightsFor(specials, blocked, score);
    let result;
    for (let attempt = 1; attempt <= 20; attempt++) {
      rng = rngNext(rng, 6);
      result = draw(table, rng);
      if ((!unlocked || unlocked[result]) && (!canReject || rollFilterOk(version.items[result], result, seed, options))) break;
    }
    remember(result, cost, false);
  }

  function visit(depth, from, rng, score, specials, blocked, cost, code) {
    const left = bagSize - depth;
    for (let id = from; PICKUPS[id] && ways[id][left] > 0; id++) {
      if (counts[id] >= limits[id]) continue;
      const slot = SPECIAL_SLOT[id];
      const nextRng = rngNext(rng, id);
      const nextScore = score + PICKUPS[id].value;
      const nextSpecials = slot < 0 ? specials : specials + 16 ** slot;
      const nextBlocked = blocked + BLOCKS_PLANETARIUM[id];
      const nextCost = cost + 16 * RARITY[id] + Number(counts[id] === 0);
      const nextCode = code * 32 + id;
      bag[depth] = id;
      counts[id]++;
      if (left === 1) finish(nextRng, nextScore, nextSpecials, nextBlocked, nextCost, nextCode);
      else visit(depth + 1, id, nextRng, nextScore, nextSpecials, nextBlocked, nextCost, nextCode);
      counts[id]--;
    }
  }

  function snapshot() {
    return { recipes: [...best.values()].sort((a, b) => a.item - b.item), visited };
  }

  function bagAt(position) {
    const pickups = [];
    let left = bagSize;
    for (let id = 1; left > 0 && id < PICKUP_COUNT; id++) {
      // 枚举按材料编号递增，同种材料取得越多，组合在这一段排得越靠前。
      for (let copies = Math.min(left, limits[id]); copies >= 0; copies--) {
        const block = ways[id + 1][left - copies];
        if (position >= block) {
          position -= block;
          continue;
        }
        for (let i = 0; i < copies; i++) pickups.push(id);
        left -= copies;
        break;
      }
    }
    return pickups;
  }

  function getPage(item, requested, pageSize) {
    const total = item == null ? visited : recipeCounts[item] || 0;
    const page = Math.max(0, Math.min(requested, Math.ceil(total / pageSize) - 1));
    if (item != null && item !== indexedItem) {
      // 只为当前选中的道具建立索引，切换道具时释放上一个索引。
      indexedItem = item;
      itemPositions = new Uint32Array(total);
      for (let position = 0, count = 0; position < visited && count < total; position++) {
        if ((outcomes[position] & ~fixedFlag) === item) itemPositions[count++] = position;
      }
    }
    const rows = [];
    for (let index = page * pageSize; index < Math.min(total, (page + 1) * pageSize); index++) {
      const position = item == null ? index : itemPositions[index];
      const output = outcomes[position];
      rows.push({ item: output & ~fixedFlag, bag: bagAt(position), fixed: Boolean(output & fixedFlag) });
    }
    return { page, total, rows };
  }

  visit(0, 1, seed, 0, 0, 0, 0, 0);
  return { ...snapshot(), getPage };
};
