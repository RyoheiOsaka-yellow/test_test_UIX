"""FabKit の公開カタログ（https://fabkit.dev/data/catalog.json）から、仮想工場で使う機械の情報だけを抜き出す。
使い方:  python3 tools/make_subset.py [catalog.json]   （引数なしならダウンロードする）
出力:    data/fabkit_subset.json  … 部品（Components）を除く全機械。寸法・GLB の場所・動く部分・質量・帰属表示。
"""
import json, sys, os, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
src = sys.argv[1] if len(sys.argv) > 1 else None
if src:
    cat = json.load(open(src, encoding="utf-8"))
else:
    with urllib.request.urlopen("https://fabkit.dev/data/catalog.json") as r:
        cat = json.load(r)

def first_sentence(t):
    t = (t or "").strip()
    i = t.find(". ")
    return t if i < 0 else t[: i + 1]

out = []
for f in cat["families"]:
    if f["category"] in ("Components", "Hand tools"):
        continue
    presets = [{"id": p["id"], "dims": [round(v, 3) for v in p["dimensions_m"]], "glb": p["glb"], "bytes": p["glb_bytes"],
                "tris": p.get("triangles"), "parts": p.get("parts")} for p in f["presets"]]
    d = next((p for p in f["presets"] if p["id"] == "default"), f["presets"][0])
    phys = f.get("physics") or {}
    out.append({
        "id": f["id"], "name": f["name"], "cat": f["category"], "desc": first_sentence(f.get("description")),
        "mount": f.get("mounting"), "size": f.get("size_class"),
        "presets": presets,
        "clips": [c if isinstance(c, str) else c.get("name") for c in (d.get("clips") or [])],
        "moving": [{"name": m["name"], "type": m.get("type"), "unit": m.get("unit"), "min": m.get("min"), "max": m.get("max")} for m in (f.get("moving_parts") or [])],
        "mass": ((phys.get("mass") or {}).get("kg")) or ((f.get("card") or {}).get("simready") or {}).get("mass_kg"),
        "plc": bool(f.get("plc_ready")),
        "hero": f.get("hero"),
        "attribution": f.get("attribution"),
        "version": f.get("version"), "updated": f.get("updated"),
    })

meta = {"source": "https://fabkit.dev/", "files": "https://huggingface.co/datasets/alaaeldakrory/fabkit", "licence": cat.get("licence"),
        "generated": cat.get("generated"), "count": len(out)}
os.makedirs(os.path.join(HERE, "..", "data"), exist_ok=True)
json.dump({"meta": meta, "machines": out}, open(os.path.join(HERE, "..", "data", "fabkit_subset.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
print("machines:", len(out), "categories:", sorted({m["cat"] for m in out}))
