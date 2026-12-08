const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const context = vm.createContext({ window: {} });
for (const file of ['js/crafting-engine.js', 'data/crafting-names.js']) {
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
