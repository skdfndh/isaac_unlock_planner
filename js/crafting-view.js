(() => {
  'use strict';

  const createEngine = window.createIsaacCraftingEngine;
  const engine = createEngine();
  const names = window.ISAAC_CRAFTING_NAMES;
  const section = document.getElementById('craftingSection');
  const get = (id) => document.getElementById(id);
  const slots = [
    '', '红心', '魂心', '黑心', '永恒之心', '金心', '骨心', '腐心',
    '一分钱', '五分钱', '十分钱', '幸运币', '钥匙', '金钥匙', '充能钥匙',
    '炸弹', '金炸弹', '超级炸弹', '微型电池', '小电池', '大电池',
    '卡牌', '胶囊', '符文', '骰子碎片', '破碎钥匙', '金硬币', '金胶囊', '金电池', '大便',
  ];
  const aliases = {
    12: ['蘑菇', '魔菇'],
    118: ['硫磺火'],
    169: ['独眼'],
    182: ['神圣之心'],
    331: ['神头'],
    710: ['合成袋'],
  };
  const normalize = (text) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const catalog = Object.entries(engine.data.names)
    .filter(([id]) => engine.data.versions.repplus.items[id] || engine.data.versions.rep.items[id])
    .map(([id, [english]]) => ({
      id: Number(id),
      english,
      name: names[id] || english,
      keys: [names[id], english, ...(aliases[id] || [])].filter(Boolean).map(normalize),
    }));
  const byId = new Map(catalog.map((item) => [item.id, item]));
  const materials = new Array(slots.length).fill(0);
  const pageSize = 32;
  let target = null;
  let page = 0;
  let results = [];
  let resultSize = pageSize;
  let currentWorker = null;
  let currentSave = null;

  function distance(a, b) {
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 0; i < a.length; i++) {
      const next = [i + 1];
      for (let j = 0; j < b.length; j++) {
        next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + Number(a[i] !== b[j])));
      }
      row = next;
    }
    return row[b.length];
  }

  function matchScore(item, term) {
    if (!term) return 0;
    if (/^\d+$/.test(term)) return String(item.id) === term ? 0 : item.keys.includes(term) ? 1 : Infinity;
    let best = Infinity;
    for (const key of item.keys) {
      if (key === term) return 0;
      if (key.startsWith(term)) best = Math.min(best, 1);
      else if (key.includes(term)) best = Math.min(best, 2);
      else {
        let pos = 0;
        for (const char of key) if (char === term[pos]) pos++;
        if (term.length > 1 && pos === term.length) best = Math.min(best, 3);
        else if (term.length >= 3 && Math.abs(key.length - term.length) <= 1 && distance(key, term) <= 1) {
          best = Math.min(best, 4);
        }
      }
    }
    return best;
  }

  function icon(kind, id) {
    const face = document.createElement('span');
    face.className = 'craft-icon craft-icon-' + kind;
    face.setAttribute('aria-hidden', 'true');
    const coords = kind === 'item' ? engine.data.sprites[id] : [id % 8, Math.floor(id / 8)];
    if (coords) face.style.backgroundPosition = (-coords[0] * 32) + 'px ' + (-coords[1] * 32) + 'px';
    else face.textContent = '?';
    return face;
  }

  function text(tag, value, className) {
    const node = document.createElement(tag);
    node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function stopSearch() {
    if (currentWorker) currentWorker.terminate();
    currentWorker = null;
    get('craftCancel').hidden = true;
    get('craftSubmit').disabled = false;
  }

  function clearResults() {
    stopSearch();
    results = [];
    get('craftRecipes').replaceChildren();
    get('craftMoreResults').hidden = true;
    get('craftStatus').textContent = '';
  }

  function showTarget() {
    const label = get('craftTarget');
    label.replaceChildren();
    if (target) label.append(icon('item', target.id), text('strong', target.name + ' · #' + target.id));
    else label.textContent = '未指定道具，将列出所选材料能合成的道具';
    get('craftClearTarget').hidden = !target;
    get('craftSubmit').textContent = target ? '查找这个道具的配方' : '计算可合成道具';
  }

  function renderCatalog() {
    const term = normalize(get('craftSearch').value.trim());
    const version = engine.data.versions[get('craftVersion').value];
    const available = catalog.filter((item) => version.items[item.id]);
    const list = available
      .map((item) => ({ item, score: matchScore(item, term) }))
      .filter(({ score }) => Number.isFinite(score))
      .sort((a, b) => a.score - b.score || a.item.id - b.item.id);
    const last = Math.max(0, Math.ceil(list.length / pageSize) - 1);
    page = Math.min(page, last);
    const buttons = list.slice(page * pageSize, (page + 1) * pageSize).map(({ item }) => {
      const button = text('button', '', 'craft-item');
      button.type = 'button';
      button.dataset.item = item.id;
      button.title = item.english + ' · #' + item.id;
      button.setAttribute('aria-pressed', String(target?.id === item.id));
      button.append(icon('item', item.id), text('span', item.name));
      return button;
    });
    get('craftItems').replaceChildren(...buttons);
    get('craftPageLabel').textContent = list.length
      ? '第 ' + (page + 1) + ' / ' + (last + 1) + ' 页 · ' + list.length + ' 个道具'
      : '没有匹配的道具';
    get('craftPrevious').disabled = page === 0;
    get('craftNext').disabled = page === last;
  }

  function updateMaterial(id, count) {
    const value = Math.max(0, Math.min(8, Math.trunc(Number(count)) || 0));
    const input = get('craftMaterial' + id);
    input.value = value;
    if (materials[id] !== value) clearResults();
    materials[id] = value;
    input.closest('.craft-material').classList.toggle('has-material', value > 0);
    const total = materials.reduce((sum, n) => sum + n, 0);
    get('craftMaterialTotal').textContent = '已选 ' + total + ' 个';
  }

  function renderMaterials() {
    for (let id = 1; id < slots.length; id++) {
      const cell = text('div', '', 'craft-material');
      const button = text('button', '', 'craft-add-material');
      button.type = 'button';
      button.title = slots[id] + ' +1';
      button.setAttribute('aria-label', '添加一个' + slots[id]);
      button.append(icon('pickup', id), text('span', slots[id]));
      const count = document.createElement('input');
      count.id = 'craftMaterial' + id;
      count.type = 'number';
      count.min = 0;
      count.max = 8;
      count.step = 1;
      count.value = '0';
      count.setAttribute('aria-label', slots[id] + '数量');
      count.addEventListener('change', () => updateMaterial(id, count.value));
      button.addEventListener('click', () => updateMaterial(id, materials[id] + 1));
      cell.append(button, count);
      get('craftMaterials').append(cell);
    }
  }

  function showRecipes() {
    const items = results.slice(0, resultSize).map(({ item: id, bag, fixed }) => {
      const item = byId.get(id);
      const line = text('li', '', 'craft-recipe');
      const label = text('div', '', 'craft-recipe-label');
      label.append(icon('item', id), text('strong', item?.name || '道具 #' + id));
      if (fixed) label.append(text('small', '固定配方'));
      const recipe = text('div', '', 'craft-recipe-pickups');
      const counts = new Map();
      for (const pickup of bag) counts.set(pickup, (counts.get(pickup) || 0) + 1);
      for (const [pickup, count] of counts) {
        const group = text('span', '', 'craft-recipe-pickup');
        group.title = slots[pickup] + ' ×' + count;
        group.setAttribute('aria-label', group.title);
        group.append(icon('pickup', pickup), text('span', '×' + count));
        recipe.append(group);
      }
      line.append(label, recipe);
      return line;
    });
    get('craftRecipes').replaceChildren(...items);
    get('craftMoreResults').hidden = results.length <= resultSize;
  }

  function searchWorker(factory) {
    const api = factory();
    self.onmessage = ({ data: request }) => {
      const { seed, target, counts, options, version: key, achievements } = request;
      const version = api.data.versions[key];
      try {
        if (!counts.some(Boolean)) {
          const search = api.findRecipes(version, seed, target, options, {
            onProgress: (value) => self.postMessage({ progress: Math.round(100 * value / api.TOTAL_BAGS) }),
          });
          const fixed = search.fixed.map((bag) => ({ item: target, bag, fixed: true }));
          const seeded = api.rankRecipes(search.packed, [], [], 100).recipes
            .map(({ recipe }) => ({ item: target, bag: recipe, fixed: false }));
          self.postMessage({ rows: [...fixed, ...seeded], total: fixed.length + search.total, byTarget: true });
          return;
        }

        const bag = [];
        const suffix = new Array(counts.length + 1).fill(0);
        for (let i = counts.length - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + counts[i];

        // 限制每个道具的预览行数，仍计入所有能用所选材料合成的组合。
        let visited = 0;
        let total = 0;
        const found = new Map();
        function visit(id, left) {
          if (!left) {
            visited++;
            if (visited % 20000 === 0) self.postMessage({ scanned: visited });
            const { fixed, candidates } = api.craft(version, seed, bag, options);
            const resultIndex = achievements
              ? candidates.findIndex((item) => {
                const requirement = version.items[item][0];
                return requirement <= 0 || requirement >= achievements.length || achievements[requirement];
              })
              : 0;
            const item = candidates[resultIndex] ?? candidates.at(-1);
            if (target && target !== item) return;
            total++;
            const matches = found.get(item) || [];
            const isFixed = fixed || (resultIndex === 0 && version.fixed[bag.join(',')] === item);
            const cost = api.recipeCost(bag) - (isFixed ? 1024 : 0);
            const limit = target ? 100 : 3;
            if (matches.length < limit || cost < matches.at(-1).cost) {
              matches.push({ item, bag: [...bag], fixed: isFixed, cost });
              matches.sort((a, b) => a.cost - b.cost);
              if (matches.length > limit) matches.pop();
              found.set(item, matches);
            }
            return;
          }
          if (left > suffix[id]) return;
          for (let count = 0; count <= Math.min(left, counts[id]); count++) {
            for (let i = 0; i < count; i++) bag.push(id);
            visit(id + 1, left - count);
            bag.length -= count;
          }
        }
        visit(1, 8);
        const rows = [...found.entries()]
          .sort(([a], [b]) => version.items[b][1] - version.items[a][1] || a - b)
          .flatMap(([, matches]) => matches);
        self.postMessage({ rows, total, items: found.size });
      } catch (error) {
        self.postMessage({ error: error.message });
      }
    };
  }

  function runSearch(event) {
    event?.preventDefault();
    clearResults();
    const status = get('craftStatus');
    const seedText = get('craftSeed');
    const seed = engine.parseSeed(seedText.value);
    if (seed === null) {
      status.textContent = '请输入暂停菜单中的有效 8 位种子。';
      seedText.focus();
      return;
    }
    seedText.value = engine.normalizeSeed(seedText.value);
    const count = materials.reduce((sum, n) => sum + n, 0);
    if (count < 8 && (!target || count > 0)) {
      status.textContent = '按材料计算需要至少 8 个。只反查道具时，可清空材料后再搜索。';
      return;
    }

    const script = '(' + searchWorker.toString() + ')(' + createEngine.toString() + ');';
    const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
    let worker;
    try {
      worker = new Worker(url);
    } catch (error) {
      status.textContent = '当前浏览器无法启动本地配方计算。';
      return;
    } finally {
      URL.revokeObjectURL(url);
    }
    currentWorker = worker;
    status.textContent = '正在计算配方…';
    get('craftSubmit').disabled = true;
    get('craftCancel').hidden = false;
    worker.onerror = () => {
      if (worker !== currentWorker) return;
      stopSearch();
      status.textContent = '配方计算失败，请重试。';
    };
    worker.onmessage = ({ data }) => {
      if (worker !== currentWorker) return;
      if (data.progress != null || data.scanned != null) {
        status.textContent = data.progress != null
          ? '正在计算配方 · ' + data.progress + '%'
          : '正在计算配方 · 已检查 ' + data.scanned.toLocaleString('zh-CN') + ' 个组合';
        return;
      }
      stopSearch();
      if (data.error) {
        status.textContent = '配方计算失败。' + data.error;
        return;
      }
      results = data.rows;
      resultSize = pageSize;
      const limit = results.length < data.total ? '，显示其中 ' + results.length + ' 个较容易的配方' : '';
      status.textContent = !data.total ? '没有符合条件的配方。'
        : '找到 ' + data.total.toLocaleString('zh-CN') + ' 个配方'
          + (data.items > 1 ? '，可合成 ' + data.items + ' 种道具' : '') + limit
          + (data.byTarget ? '。未填写材料的反查按全解锁计算。' : '。');
      showRecipes();
      get('craftResultTitle').scrollIntoView({ block: 'nearest' });
    };
    worker.postMessage({
      seed,
      target: target?.id ?? null,
      counts: materials,
      version: get('craftVersion').value,
      options: { greed: get('craftGreed').checked },
      achievements: currentSave?.achievements ?? null,
    });
  }

  get('craftSearch').addEventListener('input', () => { page = 0; renderCatalog(); });
  get('craftPrevious').addEventListener('click', () => { page--; renderCatalog(); });
  get('craftNext').addEventListener('click', () => { page++; renderCatalog(); });
  get('craftItems').addEventListener('click', (event) => {
    const button = event.target.closest('[data-item]');
    if (!button) return;
    target = byId.get(Number(button.dataset.item));
    clearResults();
    showTarget();
    renderCatalog();
    get('craftItems').querySelector('[aria-pressed="true"]')?.focus();
  });
  get('craftClearTarget').addEventListener('click', () => {
    target = null;
    clearResults();
    showTarget();
    renderCatalog();
    get('craftSearch').focus();
  });
  get('craftClearMaterials').addEventListener('click', () => {
    for (let id = 1; id < slots.length; id++) updateMaterial(id, 0);
  });
  get('craftVersion').addEventListener('change', () => {
    if (target && !engine.data.versions[get('craftVersion').value].items[target.id]) target = null;
    page = 0;
    clearResults();
    showTarget();
    renderCatalog();
  });
  get('craftSeed').addEventListener('input', clearResults);
  get('craftGreed').addEventListener('change', clearResults);
  get('craftForm').addEventListener('submit', runSearch);
  get('craftSearch').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      get('craftItems').querySelector('button')?.click();
    }
  });
  get('craftCancel').addEventListener('click', () => {
    stopSearch();
    get('craftStatus').textContent = '已取消计算。';
    get('craftSubmit').focus();
  });
  get('craftMoreResults').addEventListener('click', () => {
    resultSize += pageSize;
    showRecipes();
  });

  window.IsaacCraftingView = {
    setSave(save) {
      if (currentSave === save) return;
      currentSave = save;
      clearResults();
      get('craftSaveStatus').textContent = save ? '按材料计算使用当前已载入存档的解锁状态。' : '';
    },
  };
  if (section) {
    renderMaterials();
    showTarget();
    renderCatalog();
  }
})();
