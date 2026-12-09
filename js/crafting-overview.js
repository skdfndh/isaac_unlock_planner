window.findIsaacCraftingOverview = function (api, version, seed, options, available, achievements, onProgress, stock) {
  const {
    PICKUPS, SOLO_PICKUPS, PICKUP_COUNT, RARITY, SPECIAL_SLOT, BLOCKS_PLANETARIUM, SCORE_KEY,
    SCORE_KEY_PLAIN, SCORE_KEYS, rngNext, itemWeights, drawPoint, drawItem, rollFilterOk,
  } = api;
  const bagSize = 8;
  const fixedFlag = 1 << 15;
  const limits = new Uint8Array(PICKUP_COUNT);
  for (const id of SOLO_PICKUPS) limits[id] = available ? available[id] || 0 : bagSize;
  const difficulty = RARITY.map((rarity) => rarity * 2);
  difficulty[2] = 2;
  for (const id of [12, 15, 21, 22]) difficulty[id] = 1;
  // 同样缺料时，含指定稀有材料的配方排到其他配方之后。
  const maxDifficulty = bagSize * Math.max(...difficulty) + 1;
  for (const id of [5, 6, 13, 16, 24, 25]) difficulty[id] = maxDifficulty;
  // 少缺一个材料的优先级高于任何一个整袋的稀有度差值。
  const shortageWeight = stock ? bagSize * maxDifficulty + 1 : 0;
  const maxRank = bagSize * (shortageWeight + maxDifficulty);
  const held = Uint8Array.from(limits, (_, id) => stock?.[id] || 0);
  const unitCost = Uint16Array.from(limits, (_, id) => shortageWeight + (difficulty[id] || 0));
  const costFor = (id, copies) => Math.max(0, copies - held[id]) * unitCost[id];

  // 按材料编号、剩余件数和排序分统计组合，以便用序号取回材料。
  const ways = Array.from({ length: PICKUP_COUNT + 1 }, () =>
    Array.from({ length: bagSize + 1 }, () => new Uint32Array(maxRank + 1)));
  const remaining = new Uint16Array(PICKUP_COUNT + 1);
  ways[PICKUP_COUNT][0][0] = 1;
  for (let id = PICKUP_COUNT - 1; id > 0; id--) {
    remaining[id] = remaining[id + 1] + limits[id];
    for (let left = 0; left <= bagSize; left++) {
      const totals = ways[id][left];
      for (let copies = 0; copies <= Math.min(left, limits[id]); copies++) {
        const cost = costFor(id, copies);
        const suffix = ways[id + 1][left - copies];
        for (let rank = 0; rank <= maxRank - cost; rank++) totals[rank + cost] += suffix[rank];
      }
    }
  }
  const rankEnds = ways[1][bagSize].slice();
  for (let rank = 1; rank < rankEnds.length; rank++) rankEnds[rank] += rankEnds[rank - 1];
  const nextInRank = rankEnds.map((_, rank) => rank ? rankEnds[rank - 1] : 0);
  // 每条配方仍只存两字节，按排序分直接写入对应区间。
  const outcomes = new Uint16Array(rankEnds[maxRank]);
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

  function remember(item, rank, fixed) {
    outcomes[nextInRank[rank]++] = item | (fixed ? fixedFlag : 0);
    recipeCounts[item]++;
    const cost = rank * 2 + Number(!fixed);
    const previous = best.get(item);
    if (!previous || cost < previous.cost) best.set(item, { item, cost, fixed, bag: bag.slice() });
  }

  function finish(rng, score, specials, blocked, rank, code) {
    visited++;
    if (visited === 20000 || (visited & 0xfffff) === 0) onProgress?.(snapshot());
    const fixedItem = fixedBags.get(code);
    if (fixedItem != null && (!unlocked || unlocked[fixedItem])) {
      remember(fixedItem, rank, true);
      return;
    }
    const table = weightsFor(specials, blocked, score);
    let result;
    for (let attempt = 1; attempt <= 20; attempt++) {
      rng = rngNext(rng, 6);
      result = draw(table, rng);
      if ((!unlocked || unlocked[result]) && (!canReject || rollFilterOk(version.items[result], result, seed, options))) break;
    }
    remember(result, rank, false);
  }

  function visit(depth, from, rng, score, specials, blocked, rank, code) {
    const left = bagSize - depth;
    for (let id = from; PICKUPS[id] && remaining[id] >= left; id++) {
      if (counts[id] >= limits[id]) continue;
      const slot = SPECIAL_SLOT[id];
      const nextRng = rngNext(rng, id);
      const nextScore = score + PICKUPS[id].value;
      const nextSpecials = slot < 0 ? specials : specials + 16 ** slot;
      const nextBlocked = blocked + BLOCKS_PLANETARIUM[id];
      const nextRank = rank + (counts[id] < held[id] ? 0 : unitCost[id]);
      const nextCode = code * 32 + id;
      bag[depth] = id;
      counts[id]++;
      if (left === 1) finish(nextRng, nextScore, nextSpecials, nextBlocked, nextRank, nextCode);
      else visit(depth + 1, id, nextRng, nextScore, nextSpecials, nextBlocked, nextRank, nextCode);
      counts[id]--;
    }
  }

  function snapshot() {
    return { recipes: [...best.values()].sort((a, b) => a.item - b.item), visited, total: outcomes.length };
  }

  function bagAt(position) {
    const pickups = [];
    let left = bagSize;
    let rank = rankEnds.findIndex((end) => end > position);
    position -= rank ? rankEnds[rank - 1] : 0;
    for (let id = 1; left > 0 && id < PICKUP_COUNT; id++) {
      // 枚举按材料编号递增，同种材料取得越多，组合在这一段排得越靠前。
      for (let copies = Math.min(left, limits[id]); copies >= 0; copies--) {
        const cost = costFor(id, copies);
        if (cost > rank) continue;
        const block = ways[id + 1][left - copies][rank - cost];
        if (position >= block) {
          position -= block;
          continue;
        }
        for (let i = 0; i < copies; i++) pickups.push(id);
        left -= copies;
        rank -= cost;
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
