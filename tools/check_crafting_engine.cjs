const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const context = vm.createContext({ window: {} });
for (const file of ['js/crafting-engine.js', 'data/crafting-names.js', 'js/crafting-overview.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context);
}
const engine = context.window.createIsaacCraftingEngine();
const seed = engine.parseSeed('JKD9 Z0C9');
assert.notEqual(seed, null);
assert.equal(engine.parseSeed('BAD SEED'), null);
const bag = new Array(8).fill(15);
assert.equal(engine.craft(engine.data.versions.rep, seed, bag).candidates[0], 37);
assert.equal(engine.craft(engine.data.versions.repplus, seed, bag).candidates[0], 106);
assert.equal(engine.data.names[182][0], 'Sacred Heart');
assert.equal(context.window.ISAAC_CRAFTING_NAMES[182], '圣心');
assert.ok(engine.data.sprites[182]);
assert.ok([17, 26, 27, 28, 29].every((id) => !engine.SOLO_PICKUPS.includes(id)));
console.log('合成引擎验证通过（种子、两个版本的固定配方及中文图标映射）。');

const overview = context.window.findIsaacCraftingOverview;
const recipeSeed = engine.parseSeed('6JYQ KSQJ');
const version = engine.data.versions.repplus;
const limits = Array(engine.PICKUP_COUNT).fill(0);
for (const id of [1, 8, 15, 17, 26, 27, 28, 29, engine.PICKUP_COUNT - 1]) limits[id] = 8;
const locked = Array(650).fill(false);
for (const achievements of [null, locked]) {
  const expected = new Map();
  function output(bag) {
    const { candidates } = engine.craft(version, recipeSeed, bag);
    return candidates.find((id) => {
      const requirement = version.items[id][0];
      return !achievements || requirement <= 0 || requirement >= achievements.length || achievements[requirement];
    }) ?? candidates.at(-1);
  }
  for (let hearts = 0; hearts <= 8; hearts++) {
    for (let coins = 0; coins <= 8 - hearts; coins++) {
      const recipe = [...Array(hearts).fill(1), ...Array(coins).fill(8), ...Array(8 - hearts - coins).fill(15)];
      expected.set(recipe.join(','), output(recipe));
    }
  }
  const { recipes, visited, getPage } = overview(engine, version, recipeSeed, {}, limits, achievements);
  assert.equal(visited, 45);
  const itemIds = new Set(expected.values());
  assert.equal(recipes.length, itemIds.size);
  for (const recipe of recipes) {
    assert.ok(itemIds.delete(recipe.item));
    assert.equal(output(recipe.bag), recipe.item);
  }
  const all = [];
  for (let page = 0; page < 5; page++) {
    const result = getPage(null, page, 10);
    assert.equal(result.total, 45);
    assert.equal(result.page, page);
    all.push(...result.rows);
  }
  const targetCounts = new Map();
  for (const recipe of all) {
    const key = recipe.bag.join(',');
    assert.equal(expected.get(key), recipe.item);
    assert.ok(expected.delete(key));
    targetCounts.set(recipe.item, (targetCounts.get(recipe.item) || 0) + 1);
  }
  assert.equal(all.length, 45);
  assert.equal(expected.size, 0);
  assert.ok(all.every(({ bag }, index) => index === 0 ||
    bag.filter((id) => id === 15).length >= all[index - 1].bag.filter((id) => id === 15).length));
  assert.equal(getPage(null, 999, 10).page, 4);
  for (const [id, count] of targetCounts) {
    const result = getPage(id, 0, 45);
    assert.equal(result.total, count);
    assert.equal(result.rows.length, count);
    assert.ok(result.rows.every((row) => row.item === id && output(row.bag) === id));
  }
  assert.equal(getPage(9999, 0, 10).total, 0);
  const fixedInThisSave = output(Array(8).fill(15)) === 106;
  assert.equal(recipes.some((recipe) => recipe.item === 106 && recipe.fixed), fixedInThisSave);
}
console.log('本局配方验证通过（常见材料优先、排除指定稀有材料、分页无遗漏及解锁筛选）。');

const steamSeed = engine.parseSeed('FL0Z MSFM');
const steamLimits = Array(engine.PICKUP_COUNT).fill(0);
Object.assign(steamLimits, { 2: 4, 8: 8, 9: 2, 15: 1 });
const steam = overview(engine, version, steamSeed, { greed: true }, steamLimits, null).getPage(64, 0, 100);
const steamRecipes = new Set(steam.rows.map(({ bag }) => bag.join(',')));
assert.ok(steamRecipes.has('2,2,2,2,8,8,8,8'));
assert.ok(steamRecipes.has('8,8,8,8,8,9,9,15'));
console.log('Steam 大促复现通过（同一局可查询到截图中的两套配方）。');

const stock = Array(engine.PICKUP_COUNT).fill(0);
Object.assign(stock, { 2: 4, 8: 5, 9: 2 });
const sorted = overview(engine, version, steamSeed, { greed: true }, steamLimits, null, null, stock);
function shortage(bag) {
  const remaining = stock.slice();
  return bag.reduce((missing, id) => missing + Number(--remaining[id] < 0), 0);
}
const priority = sorted.getPage(null, 0, sorted.visited).rows;
assert.equal(shortage(priority[0].bag), 0);
assert.ok(priority.some(({ bag }) => shortage(bag) === 1));
assert.ok(priority.every(({ bag }, index) => index === 0 || shortage(bag) >= shortage(priority[index - 1].bag)));
const steamSorted = sorted.getPage(64, 0, 100).rows;
assert.ok(steamSorted.every(({ bag }, index) => index === 0 || shortage(bag) >= shortage(steamSorted[index - 1].bag)));
const steamHave = steamSorted.findIndex(({ bag }) => bag.join(',') === '2,2,2,2,8,8,8,8');
const steamAlmost = steamSorted.findIndex(({ bag }) => bag.join(',') === '8,8,8,8,8,9,9,15');
assert.equal(shortage(steamSorted[steamHave].bag), 0);
assert.equal(shortage(steamSorted[steamAlmost].bag), 1);
assert.ok(steamHave < steamAlmost);
assert.equal(shortage(sorted.recipes.find(({ item }) => item === 64).bag), 0);
console.log('手头材料排序验证通过（能合成、缺一种材料、缺更多材料和置顶配方）。');
