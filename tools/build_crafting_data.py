#!/usr/bin/env python3
"""从本地上游仓库与 EID 生成合成引擎、中文名称和图集。"""
import argparse
import json
import re
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
QUOTED = r'"(?:\\.|[^"\\])*"'


def chinese_names(eid):
    names = {}
    for edition, start in (("ab+", "].collectibles={"), ("rep", "local repCollectibles={")):
        source = (eid / edition / "zh_cn.lua").read_text(encoding="utf-8-sig")
        rows = source.split(start, 1)[1].split("\n}", 1)[0]
        for line in rows.splitlines():
            match = re.match(rf'\s*(?:\[\d+\]\s*=\s*)?\{{"(\d+)",\s*({QUOTED})', line)
            if match:
                names[int(match[1])] = json.loads(match[2])
    if len(names) < 650 or names.get(182) != "圣心":
        raise ValueError("EID 中文名称格式发生变化，请核对提取结果")
    return names


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("upstream", type=Path, help="akerson/tboi 的本地仓库")
    parser.add_argument("eid", type=Path, help="本机 EID 的 descriptions 目录")
    args = parser.parse_args()
    revision = subprocess.check_output(
        ["git", "-C", str(args.upstream), "rev-parse", "HEAD"], text=True
    ).strip()
    source = args.upstream / "js"
    raw = (source / "data.js").read_text(encoding="utf-8").split("export default ", 1)[1].strip()
    data = json.loads(raw.removesuffix(";"))
    names = chinese_names(args.eid)
    parts = []
    for name in ("crafting.js", "finder.js"):
        code = (source / name).read_text(encoding="utf-8")
        code = re.sub(r"(?m)^import .+;\n", "", code)
        code = re.sub(r"/\*[\s\S]*?\*/", "", code)
        code = re.sub(r"(?m)[ \t]*//.*$", "", code)
        parts.append(re.sub(r"(?m)^export ", "", code).strip())
    encoded = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    return_api = (
        "return { data, PICKUPS, TOTAL_BAGS, normalizeSeed, parseSeed, craft, "
        "PICKUP_COUNT, RARITY, SPECIAL_SLOT, BLOCKS_PLANETARIUM, SCORE_KEY, SCORE_KEY_PLAIN, "
        "SCORE_KEYS, rngNext, itemWeights, drawPoint, drawItem, rollFilterOk };"
    )
    body = "\n\n".join([f"const data = {encoded};", *parts, return_api])
    engine = (
        f"// 合成算法与数据取自 akerson/tboi {revision}，详见 THIRD_PARTY.md。\n"
        "window.createIsaacCraftingEngine = function () {\n"
        + "\n".join(f"  {line}" if line else "" for line in body.splitlines()) + "\n};\n"
    )
    (ROOT / "js" / "crafting-engine.js").write_text(engine, encoding="utf-8", newline="\n")
    (ROOT / "data" / "crafting-names.js").write_text(
        "// 道具名按物品 ID 对应 EID 简体中文词条。\n"
        "window.ISAAC_CRAFTING_NAMES = "
        + json.dumps(names, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8", newline="\n",
    )
    target_assets = ROOT / "assets" / "crafting"
    target_assets.mkdir(exist_ok=True)
    for name in ("collectibles.png", "pickups.png"):
        shutil.copyfile(args.upstream / "assets" / name, target_assets / name)
    print(f"上游 {revision}，提取 {len(names)} 个中文道具名")


if __name__ == "__main__":
    main()
