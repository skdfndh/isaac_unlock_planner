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
    '卡牌', '胶囊', '符文', '骰子碎片', '破碎钥匙', '金硬币', '金胶囊', '金电池',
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
  let appliedMaterials = null;
  const pageSize = 32;
  const pinKey = 'isaac-unlock-planner.crafting-pins';
  const pinnedItems = readPinnedItems();
  const pinnedRecipes = new Map();
  let pinContext;
  let target = null;
  let page = 0;
  let results = null;
  let recipePage = 0;
  let recipePageCount = 0;
  let pageRequest = 0;
  let overviewReady = false;
  const formatCount = new Intl.NumberFormat('zh-CN');
  let currentWorker = null;
  let workerUrl = null;
  let pendingSearch = null;
  let searchProgress = '';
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

  function readPinnedItems() {
    try {
      const saved = JSON.parse(localStorage.getItem(pinKey) || '[]');
      if (Array.isArray(saved)) return new Set(saved.filter((id) => byId.has(id)));
    } catch {
      // 存储不可用时仍可在当前页面置顶。
    }
    return new Set();
  }

  function updatePinButton(button, id) {
    const pinned = pinnedItems.has(id);
    const name = byId.get(id).name;
    button.textContent = pinned ? '取消置顶' : '置顶';
    button.setAttribute('aria-label', (pinned ? '取消置顶' : '置顶') + name);
    button.setAttribute('aria-pressed', String(pinned));
  }

  function pinButton(id) {
    const button = text('button', '', 'secondary-button compact-button craft-pin-button');
    button.type = 'button';
    button.dataset.craftPin = id;
    updatePinButton(button, id);
    return button;
  }

  function recipePickups(bag) {
    const recipe = text('div', '', 'craft-recipe-pickups');
    const counts = new Map();
    for (const pickup of bag) counts.set(pickup, (counts.get(pickup) || 0) + 1);
    let missing = 0;
    for (const [pickup, count] of counts) {
      const shortage = appliedMaterials ? Math.max(0, count - appliedMaterials[pickup]) : 0;
      missing += shortage;
      const group = text('span', '', 'craft-recipe-pickup');
      group.title = slots[pickup] + ' ×' + count + (shortage ? '，缺 ' + shortage : '');
      group.setAttribute('aria-label', group.title);
      group.append(icon('pickup', pickup), text('span', '×' + count));
      if (shortage) group.append(text('span', '缺 ' + shortage, 'craft-recipe-shortage'));
      recipe.append(group);
    }
    if (appliedMaterials) recipe.prepend(text('span', missing ? '还差 ' + missing + ' 个' : '可合成',
      'craft-recipe-availability' + (missing ? '' : ' is-craftable')));
    return recipe;
  }

  function updatePinnedPanel() {
    const panel = get('craftPinned');
    const list = get('craftPinnedList');
    const focusedPin = list.contains(document.activeElement) ? document.activeElement.dataset.craftPin : null;
    panel.hidden = pinnedItems.size === 0;
    if (panel.hidden) {
      list.replaceChildren();
      return;
    }
    for (const recipe of results || []) {
      if (pinnedItems.has(recipe.item)) pinnedRecipes.set(recipe.item, recipe);
    }
    const rows = [...pinnedItems].map((id) => {
      const name = byId.get(id).name;
      const row = text('li', '', 'craft-recipe');
      row.dataset.pinnedItem = id;
      const label = text('button', '', 'craft-recipe-label craft-recipe-target');
      label.type = 'button';
      label.dataset.item = id;
      label.append(icon('item', id), text('strong', name));
      const match = pinnedRecipes.get(id);
      const description = results && !searchProgress ? '当前条件下暂无配方'
        : engine.parseSeed(get('craftSeed').value) === null ? '输入本局种子查看配方' : '等待本局配方';
      const actions = text('div', '', 'craft-recipe-actions');
      actions.append(match ? recipePickups(match.bag) : text('small', description), pinButton(id));
      row.append(label, actions);
      return row;
    });
    list.replaceChildren(...rows);
    if (focusedPin) list.querySelector('[data-craft-pin="' + focusedPin + '"]')?.focus({ preventScroll: true });
  }

  function togglePin(id, button) {
    if (!byId.has(id)) return;
    if (pinnedItems.has(id)) {
      pinnedItems.delete(id);
      pinnedRecipes.delete(id);
    } else pinnedItems.add(id);
    try {
      localStorage.setItem(pinKey, JSON.stringify([...pinnedItems]));
    } catch {
      // 当前页面仍保留置顶状态。
    }
    updatePinnedPanel();
    for (const control of section.querySelectorAll('[data-craft-pin="' + id + '"]')) updatePinButton(control, id);
    if (!button.isConnected) {
      const replacement = section.querySelector('[data-craft-pin="' + id + '"]');
      (replacement || get('craftResultTitle')).focus({ preventScroll: true });
    }
  }

  function syncPinContext() {
    const key = [engine.parseSeed(get('craftSeed').value), get('craftVersion').value, get('craftGreed').checked, appliedMaterials?.join(',')].join(':');
    if (key === pinContext) return;
    pinContext = key;
    pinnedRecipes.clear();
  }

  function finishSearch() {
    get('craftCancel').hidden = true;
    get('craftSubmit').disabled = false;
  }

  function stopSearch() {
    if (currentWorker) currentWorker.terminate();
    currentWorker = null;
    if (workerUrl) URL.revokeObjectURL(workerUrl);
    workerUrl = null;
    finishSearch();
  }

  function clearResults() {
    syncPinContext();
    stopSearch();
    results = null;
    overviewReady = false;
    recipePage = 0;
    recipePageCount = 0;
    searchProgress = '';
    get('craftRecipes').replaceChildren();
    get('craftRecipes').removeAttribute('aria-busy');
    get('craftRecipePagination').hidden = true;
    get('craftStatus').textContent = '';
    updatePinnedPanel();
  }

  function showTarget() {
    const label = get('craftTarget');
    label.replaceChildren();
    if (target) label.append(icon('item', target.id), text('strong', target.name + ' · #' + target.id));
    else label.textContent = '未指定目标，显示本局合成一览';
    get('craftClearTarget').hidden = !target;
    get('craftTargetPin').replaceChildren(...(target ? [pinButton(target.id)] : []));
    get('craftResultTitle').textContent = target ? target.name + ' · 本局全部配方' : '本局全部合成配方';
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
    materials[id] = value;
    input.closest('.craft-material').classList.toggle('has-material', value > 0);
    const total = materials.reduce((sum, n) => sum + n, 0);
    get('craftMaterialTotal').textContent = '已选 ' + total + ' 个';
    const needsApply = materials.some((amount, index) => amount !== (appliedMaterials?.[index] || 0));
    get('craftMaterialStatus').textContent = needsApply ? '点击「按材料查配方」更新排序。' : '';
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

  function requestRecipePage(requested) {
    if (!overviewReady) return;
    const next = Math.max(0, Math.min(requested, recipePageCount - 1));
    currentWorker.postMessage({ page: next, pageSize, item: target?.id ?? null, request: ++pageRequest });
    get('craftRecipes').setAttribute('aria-busy', 'true');
  }

  function showRecipes({ rows, page: index, total }) {
    recipePage = index;
    recipePageCount = Math.ceil(total / pageSize);
    const scope = currentSave ? '按已载入存档' : '按道具全部解锁';
    const range = appliedMaterials ? '缺料少的优先' : '常见材料优先';
    const description = target ? target.name : '本局 ' + formatCount.format(results.length) + ' 种道具';
    get('craftStatus').textContent = description + ' · ' + formatCount.format(total) + ' 条配方 · ' + range + ' · ' + scope;
    const items = rows.map(({ item: id, bag, fixed }) => {
      const item = byId.get(id);
      const name = item?.name || '道具 #' + id;
      const line = text('li', '', 'craft-recipe');
      const label = text(target ? 'div' : 'button', '', target ? 'craft-recipe-label' : 'craft-recipe-label craft-recipe-target');
      if (!target) {
        label.type = 'button';
        label.dataset.item = id;
      }
      label.append(icon('item', id), text('strong', name));
      if (fixed) label.append(text('small', '固定配方'));
      const actions = text('div', '', 'craft-recipe-actions');
      actions.append(recipePickups(bag));
      if (!target && item) actions.append(pinButton(id));
      line.append(label, actions);
      return line;
    });
    const list = get('craftRecipes');
    list.replaceChildren(...items);
    list.scrollTop = 0;
    list.removeAttribute('aria-busy');
    get('craftRecipePagination').hidden = recipePageCount <= 1;
    get('craftRecipePrevious').disabled = recipePage === 0;
    get('craftRecipeNext').disabled = recipePage >= recipePageCount - 1;
    get('craftRecipePage').value = recipePage + 1;
    get('craftRecipePage').max = recipePageCount;
    get('craftRecipePageLabel').textContent = recipePageCount
      ? '第 ' + formatCount.format(recipePage + 1) + ' / ' + formatCount.format(recipePageCount) + ' 页'
      : '';
  }

  function searchWorker(factory, overview) {
    const api = factory();
    let result;
    self.onmessage = ({ data }) => {
      try {
        if ('page' in data) {
          self.postMessage({ ...result.getPage(data.item, data.page, data.pageSize), request: data.request });
          return;
        }
        const { seed, counts, options, version, achievements } = data;
        result = overview(api, api.data.versions[version], seed, options, null, achievements, (update) => {
          self.postMessage({ ...update, partial: true, progress: Math.floor(100 * update.visited / update.total) });
        }, counts);
        self.postMessage({ recipes: result.recipes });
      } catch (error) {
        self.postMessage({ error: error.message });
      }
    };
  }

  function scheduleSearch() {
    clearTimeout(pendingSearch);
    clearResults();
    const seedText = get('craftSeed').value.trim();
    get('craftStatus').textContent = seedText ? '种子填写完成后会自动生成一览。' : '输入 8 位种子后自动生成本局一览。';
    if (engine.normalizeSeed(seedText).replace(' ', '').length === 8) {
      pendingSearch = setTimeout(runSearch, 250);
    }
  }

  function runSearch(event) {
    event?.preventDefault();
    clearTimeout(pendingSearch);
    clearResults();
    const status = get('craftStatus');
    const seedText = get('craftSeed');
    const seed = engine.parseSeed(seedText.value);
    if (seed === null) {
      status.textContent = '请输入暂停菜单中的有效 8 位种子。';
      if (event) seedText.focus();
      return;
    }
    if (event) seedText.value = engine.normalizeSeed(seedText.value);
    const script = '(' + searchWorker.toString() + ')(' + createEngine.toString()
      + ', ' + window.findIsaacCraftingOverview.toString() + ');';
    const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
    let worker;
    try {
      worker = new Worker(url);
    } catch {
      URL.revokeObjectURL(url);
      status.textContent = '当前浏览器无法启动本地配方计算。';
      return;
    }
    workerUrl = url;
    currentWorker = worker;
    searchProgress = '正在计算本局全部配方…';
    status.textContent = searchProgress;
    get('craftSubmit').disabled = true;
    get('craftCancel').hidden = false;
    const failed = (message) => {
      clearResults();
      status.textContent = message;
    };
    worker.onerror = () => {
      if (worker === currentWorker) failed('配方计算失败，请重试。');
    };
    worker.onmessage = ({ data }) => {
      if (worker !== currentWorker) return;
      if (data.error) {
        failed('配方计算失败。' + data.error);
        return;
      }
      if ('request' in data) {
        if (data.request === pageRequest) showRecipes(data);
        return;
      }
      results = data.recipes;
      if (data.partial) {
        searchProgress = '正在计算本局配方 · ' + data.progress + '%';
        status.textContent = searchProgress + ' · 已找到 ' + formatCount.format(results.length) + ' 种道具';
        updatePinnedPanel();
        return;
      }
      searchProgress = '';
      overviewReady = true;
      finishSearch();
      updatePinnedPanel();
      requestRecipePage(0);
    };
    worker.postMessage({
      seed,
      counts: appliedMaterials,
      version: get('craftVersion').value,
      options: { greed: get('craftGreed').checked },
      achievements: currentSave?.achievements ?? null,
    });
  }

  function selectTarget(item) {
    target = item;
    recipePage = 0;
    recipePageCount = 0;
    showTarget();
    renderCatalog();
    get('craftRecipes').replaceChildren();
    get('craftRecipePagination').hidden = true;
    if (overviewReady) get('craftStatus').textContent = '正在读取配方…';
    requestRecipePage(0);
    if (item) get('craftClearTarget').focus();
  }

  section.addEventListener('click', (event) => {
    const button = event.target.closest('[data-craft-pin]');
    if (button) togglePin(Number(button.dataset.craftPin), button);
  });
  get('craftSearch').addEventListener('input', () => { page = 0; renderCatalog(); });
  get('craftPrevious').addEventListener('click', () => { page--; renderCatalog(); });
  get('craftNext').addEventListener('click', () => { page++; renderCatalog(); });
  for (const area of ['craftItems', 'craftRecipes', 'craftPinnedList']) {
    get(area).addEventListener('click', (event) => {
      const button = event.target.closest('[data-item]');
      if (button) selectTarget(byId.get(Number(button.dataset.item)));
    });
  }
  get('craftClearTarget').addEventListener('click', () => {
    selectTarget(null);
    get('craftResultTitle').focus();
  });
  get('craftApplyMaterials').addEventListener('click', () => {
    const status = get('craftMaterialStatus');
    if (!materials.some(Boolean)) {
      status.textContent = '请先填写至少 1 个手头材料。';
      return;
    }
    if (engine.parseSeed(get('craftSeed').value) === null) {
      status.textContent = '请先填写有效的 8 位种子。';
      return;
    }
    status.textContent = '';
    appliedMaterials = materials.slice();
    runSearch();
    const heading = get('craftResultTitle');
    heading.focus({ preventScroll: true });
    const offset = get('craftPinned').offsetHeight + 16;
    window.scrollTo({ top: window.scrollY + get('craftResults').getBoundingClientRect().top - offset });
  });
  get('craftClearMaterials').addEventListener('click', () => {
    for (let id = 1; id < slots.length; id++) updateMaterial(id, 0);
    if (appliedMaterials) {
      appliedMaterials = null;
      get('craftMaterialStatus').textContent = '';
      scheduleSearch();
    }
  });
  get('craftVersion').addEventListener('change', () => {
    if (target && !engine.data.versions[get('craftVersion').value].items[target.id]) target = null;
    page = 0;
    showTarget();
    renderCatalog();
    scheduleSearch();
  });
  get('craftSeed').addEventListener('input', scheduleSearch);
  get('craftGreed').addEventListener('change', scheduleSearch);
  get('craftForm').addEventListener('submit', runSearch);
  get('craftSearch').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      get('craftItems').querySelector('button')?.click();
    }
  });
  get('craftCancel').addEventListener('click', () => {
    clearTimeout(pendingSearch);
    clearResults();
    get('craftStatus').textContent = '已取消计算。';
    get('craftSubmit').focus();
  });
  get('craftRecipePrevious').addEventListener('click', () => requestRecipePage(recipePage - 1));
  get('craftRecipeNext').addEventListener('click', () => requestRecipePage(recipePage + 1));
  function jumpToRecipePage() {
    const input = get('craftRecipePage');
    if (input.value && input.reportValidity()) requestRecipePage(input.valueAsNumber - 1);
    else if (!input.value) input.focus();
  }
  get('craftRecipeJump').addEventListener('click', jumpToRecipePage);
  get('craftRecipePage').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    jumpToRecipePage();
  });

  window.IsaacCraftingView = {
    setSave(save) {
      if (currentSave === save) return;
      currentSave = save;
      pinnedRecipes.clear();
      get('craftSaveStatus').textContent = save ? '计算使用当前已载入存档的解锁状态。' : '';
      scheduleSearch();
    },
  };
  if (section) {
    renderMaterials();
    showTarget();
    renderCatalog();
    scheduleSearch();
  }
})();
