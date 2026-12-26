# 以撒开荒解锁规划器

一个纯前端的《以撒的结合》开荒解锁规划器。浏览器直接读取 `persistentgamedata*.dat` 的成就块，根据角色、Boss、挑战和其他成就展示解锁奖励，并用推荐优先级帮助新档决定先刷什么。

[在线使用](https://skdfndh.github.io/isaac_unlock_planner/) · [离线单文件版](isaac-unlock-planner-offline.html) · [数据与素材说明](THIRD_PARTY.md)

本仓库从 [Momo-Tori 的原项目](https://github.com/Momo-Tori/isaac_unlock_planner) 分支维护。可以在[与上游的对比](https://github.com/Momo-Tori/isaac_unlock_planner/compare/main...skdfndh:main)中查看本分支的调整，包括合成材料优先级的变化。

## 主要功能

- 本地读取 `persistentgamedata*.dat`，不会上传存档。
- 按 **角色 / Boss / 挑战解锁 / 其余成就** 查看解锁进度；其余成就页列出角色 Boss 页之外的 301 个成就及其解锁条件。
- 搜索成就名称、解锁道具名称或成就 ID，点击结果定位到对应条目。
- 默认按重要度排序，也可以切换回默认顺序。
- 支持隐藏已解锁目标，只保留还需要完成的内容。
- 支持在页面内调整推荐优先级，并导出 / 导入本地推荐配置。
- **里该隐合成表**支持中文、英文、道具 ID 和模糊查找。可以点道具图标反查，或点材料图标输入数量，查看当前种子能做的道具。
- 提供离线单文件版本 `isaac-unlock-planner-offline.html`。

## 直接使用

1. 通过 GitHub Pages、普通 FTP 静态空间、本地 HTTP 服务，或直接双击 `index.html` 打开页面。
2. 点击 **读取 persistentgamedata**，或把 `.dat` 拖到顶部区域。
3. 在几个视图之间切换查看解锁目标。
4. 载入存档后关闭 **显示已解锁**，即可只看未完成目标。

页面顶部会提示常见 Windows 存档位置：

```text
%USERPROFILE%\Documents\My Games\Binding of Isaac Repentance
%USERPROFILE%\Documents\My Games\Binding of Isaac Repentance+\save_backups
```

在其中寻找时间最近的 `...persistentgamedata*.dat`；文件名中星号 `*` 对应第几个存档。

## 里该隐合成表

在暂停菜单记下 8 位种子，再打开 **里该隐合成表**。输入有效种子后自动计算本局全部配方，可翻页或跳转到指定页。点击道具可筛出它的全部配方，也可「置顶」到合成页顶部，随时查看一条推荐配方。置顶记录保存在当前浏览器，可随时取消。默认按常见材料优先排列单人配方，排除充能钥匙、巨型炸弹、金硬币、金胶囊、金电池和大便。骰子碎片、破碎钥匙、金心、金炸弹、金钥匙和骨心按较低优先级排序。填入手头材料后点「按材料查配方」，先看能立刻合成的，再看缺料最少的。每条配方会标出缺哪种材料和数量。读取存档后，计算会参考本地存档的解锁状态；未读档时按全解锁计算。

配方数据对应《忏悔》1.7.9b 与《忏悔+》1.9.7.15。合成模块来源和许可见 [THIRD_PARTY.md](THIRD_PARTY.md)。

## 推荐配置

- 首次打开时，页面会把内置推荐方案复制到当前站点的 `localStorage`。
- 每条角色/Boss、挑战和其他成就记录右侧都有优先级菜单，可改成 `strong / recommended / normal`。
- 当前配置可导出为 JSON，也可以重新导入。
- 成功读取的存档原始内容也会保存在 `localStorage`，下次进入会自动重新解析。游戏进度更新后仍需重新选择最新 `.dat`。

## 目录

```text
index.html
isaac-unlock-planner-offline.html
styles.css
js/
  app.js
  save-parser.js
data/
  unlocks.js
  challenges.js
  achievements.js
  effects.js
  effects-report.json
  overrides.js
  recommendation_profiles.js
assets/
  icon.png
  character/
  boss/
  achievement/
    Achievement_sprite.jpg
tools/
  data-rebuild.md
  rebuild_data.py
  build_unlocks.py
  build_challenges.py
  build_achievements.py
  crawl_effects.py
  prepare_publish.py
```

## 开发与数据维护

数据生成、效果抓取、推荐配置校验、离线单文件构建等维护流程见 [tools/data-rebuild.md](tools/data-rebuild.md)。

配方引擎、图集和中文名称可通过 `python tools/build_crafting_data.py <tboi 本地仓库> <EID descriptions 目录>` 重新生成。生成后运行 `node tools/check_crafting_engine.cjs` 和 `python tools/build_offline_html.py`。

存档解析由 `js/save-parser.js` 完成，只读取当前工具需要的 Achievement block。工具不会修改存档，也不需要 CRC 写回逻辑。

## 图片说明

- 网页图标使用 `assets/icon.png`。
- 角色头像读取本地 `assets/character/<characterId>.png`。
- Boss 选择图读取本地 `assets/boss/<bossId>.png`。
- 奖励和成就图片使用 `assets/achievement/Achievement_sprite.jpg`，按 Achievement ID 定位。

## 数据来源

- 角色、Boss、挑战和成就数据：灰机 Wiki 保存页。
- 《忏悔+》成就条件核对：英文 Wiki 成就表。
- 挑战奖励名称辅助核对：IsaacGuru Challenges。
- 存档结构：灰机 Wiki `Persistentgamedata.js`。
- 高价值推荐：狐九郎整理的 Bilibili 动态，以及项目用户提供的当前版本修订。
- 效果构建源：External Item Descriptions 的简体中文 / 英文数据。
- Boss 图片：网络素材与自修改绘制图片。
- 角色图片、网页图标和 Achievement 图标：项目内素材。
