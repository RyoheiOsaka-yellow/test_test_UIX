"""fabkit-factory/index.html を作る：テンプレートに、カタログ抜粋（data/fabkit_subset.json）とアプリ（src/app.js）を埋め込む。"""
import json, os
H = os.path.dirname(os.path.abspath(__file__))
tpl = open(os.path.join(H, "src", "index.template.html"), encoding="utf-8").read()
data = json.load(open(os.path.join(H, "data", "fabkit_subset.json"), encoding="utf-8"))
app = open(os.path.join(H, "src", "app.js"), encoding="utf-8").read()
head, rest = app.split("// FK（カタログの抜粋）はビルド時にこの前へ埋め込まれる", 1)
js = head + "const FK = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + ";\n" + rest
out = tpl.replace("/*APP*/", js)
open(os.path.join(H, "index.html"), "w", encoding="utf-8").write(out)
print("built index.html", len(out.encode()), "bytes")
