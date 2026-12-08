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
console.log('合成引擎验证通过（种子、两个版本的固定配方及中文图标映射）。');

const overview = context.window.findIsaacCraftingOverview;
const recipeSeed = engine.parseSeed('6JYQ KSQJ');
const version = engine.data.versions.repplus;
const limits = Array(engine.PICKUP_COUNT).fill(0);
for (const id of [1, 8, 15]) limits[id] = 8;
const locked = Array(650).fill(false);
for (const achievements of [null, locked]) {
  const expected = new Set();
  function output(bag) {
    const { candidates } = engine.craft(version, recipeSeed, bag);
    return candidates.find((id) => {
      const requirement = version.items[id][0];
      return !achievements || requirement <= 0 || requirement >= achievements.length || achievements[requirement];
    }) ?? candidates.at(-1);
  }
  for (let hearts = 0; hearts <= 8; hearts++) {
    for (let coins = 0; coins <= 8 - hearts; coins++) {
      expected.add(output([...Array(hearts).fill(1), ...Array(coins).fill(8), ...Array(8 - hearts - coins).fill(15)]));
    }
  }
  const { recipes, visited } = overview(engine, version, recipeSeed, {}, limits, achievements);
  assert.equal(visited, 45);
  assert.equal(recipes.length, expected.size);
  for (const recipe of recipes) {
    assert.ok(expected.delete(recipe.item));
    assert.equal(output(recipe.bag), recipe.item);
  }
  assert.equal(expected.size, 0);
  const fixedInThisSave = output(Array(8).fill(15)) === 106;
  assert.equal(recipes.some((recipe) => recipe.item === 106 && recipe.fixed), fixedInThisSave);
}
console.log('本局一览验证通过（材料范围、解锁筛选、逐条复算、每个道具一条及固定配方优先）。');
