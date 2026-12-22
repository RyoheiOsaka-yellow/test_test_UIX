"""Poly Haven（CC0）の素材を、工場モデル用の軽いテクスチャに加工する。
使い方: python3 -I tools/make_textures.py <Poly Haven の 1K 素材を置いたフォルダ>
出力  : img/tex/<名前>_d.jpg … 色のむら（平均が線形 0.5 になるよう正規化。実際の色は材質側の color で決める）
        img/tex/<名前>_n.jpg … RG=法線 xy、B=粗さのむら（平均 0.5）
        img/tex/env_*.hdr    … 環境マップ 512x256（太陽は DirectionalLight が担うので上限で切り、地面側は地面色に置換）
        img/tex/sky_*.jpg    … 空の背景（上半分）
"""
import sys, os, numpy as np
from PIL import Image
Image.MAX_IMAGE_PIXELS = None
SRC = sys.argv[1]; OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "img", "tex"); os.makedirs(OUT, exist_ok=True)
SETS = {  # 出力名: (元素材, 画素, 色むらの強さ, 彩度の残し方)
  "floor": ("hangar_concrete_floor", 1024, 0.55, 0.3), "concrete": ("concrete_floor_02", 768, 0.45, 0.4), "asphalt": ("clean_asphalt", 768, 0.9, 0.3),
  "paving": ("concrete_pavers_02", 1024, 0.9, 0.7), "grass": ("leafy_grass", 1024, 1.0, 1.0), "timber": ("hinoki_planks", 1024, 1.0, 1.0),
  "woodfloor": ("laminate_floor_02", 1024, 1.0, 1.0), "plaster": ("white_plaster_02", 768, 0.5, 0.3), "veneer": ("oak_veneer_01", 768, 1.0, 1.0),
  "carpet": ("dirty_carpet", 512, 0.6, 0.0), "bark": ("japanese_zelkova_bark", 512, 1.0, 0.7) }
lin = lambda s: np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4)
srgb = lambda l: np.where(l <= 0.0031308, l * 12.92, 1.055 * np.maximum(l, 1e-9) ** (1 / 2.4) - 0.055)
load = lambda n, m, px: np.asarray(Image.open(os.path.join(SRC, f"{n}_{m}.jpg")).convert("RGB").resize((px, px), Image.LANCZOS), dtype=np.float32) / 255
for k, (n, px, amt, sat) in SETS.items():
    d = lin(load(n, "diff", px)); d = d / d.reshape(-1, 3).mean(0); g = d.mean(2, keepdims=True); d = g + (d - g) * sat; d = 1 + (d - 1) * amt
    Image.fromarray((srgb(np.clip(d * 0.5, 0, 1)) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, k + "_d.jpg"), quality=80)
    nr = load(n, "nor_gl", px); r = load(n, "arm", px)[..., 1]; nr[..., 2] = np.clip(r / max(r.mean(), 1e-3) * 0.5, 0, 1)
    Image.fromarray((nr * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, k + "_n.jpg"), quality=84, subsampling=0)

def read_hdr(p):
    b = open(p, "rb").read(); i = b.index(b"\n\n") + 2; j = b.index(b"\n", i); h, w = int(b[i:j].split()[1]), int(b[i:j].split()[3]); a = np.frombuffer(b, np.uint8, offset=j + 1); out = np.zeros((h, w, 4), np.uint8); q = 0
    for y in range(h):
        assert a[q] == 2 and a[q + 1] == 2; q += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(a[q]); q += 1
                if n > 128: out[y, x:x + n - 128, c] = a[q]; q += 1; x += n - 128
                else: out[y, x:x + n, c] = a[q:q + n]; q += n; x += n
    e = out[..., 3].astype(np.float32); return out[..., :3].astype(np.float32) * np.where(e > 0, 2.0 ** (e - 136), 0)[..., None]
def write_hdr(p, im):
    h, w, _ = im.shape; m = im.max(2); e = np.where(m > 1e-32, np.floor(np.log2(np.maximum(m, 1e-32))) + 1, 0); s = np.where(m > 1e-32, 256 / 2.0 ** e, 0)
    o = np.dstack([np.clip(im * s[..., None], 0, 255), np.where(m > 1e-32, e + 128, 0)]).astype(np.uint8); open(p, "wb").write(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n" % (h, w) + o.tobytes())
for k, n, cap in (("day", "kloofendal_48d_partly_cloudy_puresky", 6.0), ("dusk", "belfast_sunset_puresky", 6.0)):
    im = read_hdr(os.path.join(SRC, n + ".hdr")); h, w, _ = im.shape; L = im.sum(2); L[h // 2:] = 0; y, x = np.unravel_index(L.argmax(), L.shape)
    print(k, "sun az(u)=%.4f elev=%.1f deg" % ((x + 0.5) / w, 90 - 180 * (y + 0.5) / h), "sky mean", im[:h // 2].reshape(-1, 3).mean(0))
    im = im.reshape(h // 2, 2, w // 2, 2, 3).mean((1, 3)); im = np.minimum(im, cap); H = h // 4; sky = im[:H].reshape(-1, 3).mean(0); gnd = sky.mean() * np.array([0.40, 0.385, 0.36])
    im[H:] = gnd; im[H:H + 3] = im[H - 1:H] * np.array([0.6, 0.35, 0.15])[:, None, None] + gnd * np.array([0.4, 0.65, 0.85])[:, None, None]; write_hdr(os.path.join(OUT, f"env_{k}.hdr"), im)
    t = Image.open(os.path.join(SRC, n + "_tm.jpg")).convert("RGB"); W = 4096; t = t.resize((W, W // 2), Image.LANCZOS).crop((0, 0, W, W // 4 + 40)); t.save(os.path.join(OUT, f"sky_{k}.jpg"), quality=80); print(k, "horizon", np.asarray(t)[W // 4 - 30:W // 4 - 5].reshape(-1, 3).mean(0).round())
