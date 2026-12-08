# Third-party data attribution

This project combines several independently maintained data sources at build time.

- **Huiji Wiki / 以撒的结合中文维基**: character × completion-target × achievement-ID matrix, plus the challenge ID × prerequisite-achievement × reward-achievement table, supplied to this project as a saved HTML page by the user.
- **The Binding of Isaac: Rebirth Wiki**: Repentance+ achievement conditions used to check challenge unlocks and version-specific requirements (`https://bindingofisaacrebirth.wiki.gg/wiki/Achievements`).
- **Bilibili unlock recommendation post**: 狐九郎整理的《【以撒的结合】v 9.10 更新版-萌新向人物道具解锁优先顺序（搬运整理）》：`https://www.bilibili.com/opus/1083165871339208713`. 其中 v 9.10 推荐数据来自 @UP主 陈哥1，最初版与 v 9.10 最新修订参考 @UP主 恺恺orz（`https://www.bilibili.com/video/BV11pj7zEEHL`）。本项目还叠加了用户在对话中提供的当前版本修订。
- **IsaacGuru Challenges**: used as an auxiliary English-name cross-check for challenge rewards (`https://isaacguru.com/challenges`).
- **External Item Descriptions (EID)**: Simplified-Chinese effect data used by the build-time effect generator. The effect builder also indexes the English EID packs first when a reward cannot be matched reliably by Chinese name, then resolves the same entity ID back to the Simplified-Chinese description.
- **IsaacGuru-hosted image URLs**: some pre-existing character/reward image metadata in `data/unlocks.js`; when both local and remote reward images fail, the app simply hides the image.
- **Boss artwork**: the 13 Boss selector images bundled in the project were supplied directly by the user.
- **Achievement sprite**: the 1280×2112 achievement sprite bundled in `assets/achievement/Achievement_sprite.jpg` was supplied directly by the user; the app treats it as a 20×33 grid of 64×64 cells and uses `achievementId - 1` as the sprite index.

The save parser was implemented from the `Persistentgamedata.js` file supplied by the user. Runtime save parsing is local-only.

Before redistributing or publishing a derived build, review the current upstream terms and attribution requirements for every third-party data/image source you include.

## 里该隐合成模块

- 合成引擎和配方数据来自 [akerson/tboi](https://github.com/akerson/tboi/tree/1076204b77c0f2c4c04f866780edfe550fcc330c)，基于 frto027 的 [合成宝袋模拟器](https://github.com/frto027/IsaacBagOfCraftingHuijiGadget) 和 [合成宝袋挖掘工具](https://github.com/frto027/IsaacDecraftingHuijiGadget)。由 `tools/build_crafting_data.py` 转为离线可载入的脚本，原计算模块和本项目的合成适配采用 [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/)。
- 中文道具名称来自 [External Item Descriptions 的简体中文文件](https://github.com/wofsauge/External-Item-Descriptions/tree/master/descriptions)，按道具 ID 提取。
- 合成页的道具与掉落物图集取自上游 tboi。游戏素材归 Edmund McMillen 和 Nicalis, Inc. 所有。
