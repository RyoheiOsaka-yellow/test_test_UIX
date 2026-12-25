#!/usr/bin/env python3
"""自動説明の音声を Azure Speech で事前に作り、HTML に埋め込む形にまとめる。
 1) node tools/voice_extract.js        … 説明文を取り出す（src/voice/script.json）
 2) python3 tools/voice_make.py        … 音声を作る（src/data/voice.json）。変わった文だけ作り直す
 3) python3 tools/build.py             … HTML に埋め込む
 ほか: --sample 場面番号 --voices 声1,声2 … 聞き比べ用のmp3を出す ／ --dry … 送る文（SSML）だけ表示 ／ --check … 作った音声を文字に戻し、読み間違いを探す
 キーは環境変数 AZURE_SPEECH_KEY（クラウド環境ではネットワークの秘密情報として登録し、変数は不要）。キーをファイルに書かない。"""
import argparse, array, base64, hashlib, html, json, os, pathlib, re, subprocess, sys, time, urllib.error, urllib.request
ROOT = pathlib.Path(__file__).resolve().parent.parent
SCRIPT, READ, OUT = ROOT/"src/voice/script.json", ROOT/"src/voice/readings.json", ROOT/"src/data/voice.json"
CACHE = ROOT/".cache/voice"; RATE = 24000
ap = argparse.ArgumentParser(); ap.add_argument("--region", default=os.environ.get("AZURE_SPEECH_REGION", "japaneast")); ap.add_argument("--voice", default="ja-JP-NanamiNeural")
ap.add_argument("--speed", default="0%"); ap.add_argument("--sample", type=int); ap.add_argument("--set", default="reloc"); ap.add_argument("--voices", default=""); ap.add_argument("--outdir", default="."); ap.add_argument("--dry", action="store_true"); ap.add_argument("--check", action="store_true")
a = ap.parse_args()
KEY = os.environ.get("AZURE_SPEECH_KEY", "0" * 32)
READINGS = json.loads(READ.read_text(encoding="utf-8")); MAP = dict(READINGS); PAT = re.compile("|".join(re.escape(k) for k, _ in sorted(READINGS, key=lambda r: -len(r[0]))))
def sentences(t): return [s for s in re.findall(r"[^。]+。?", t) if s.strip()]
def fnv(t):   # demo.js の voiceKey と同じ計算（文が1字でも変わると別の鍵になり、古い音声は使われない）
    h = 2166136261
    for u in array.array("H", t.encode("utf-16-le")): h = ((h ^ u) * 16777619) & 0xFFFFFFFF
    return f"{h:08x}{len(t)}"
def ssml(s, voice):
    s = s.strip("「」"); out, p = "", 0
    for m in PAT.finditer(s): out += html.escape(s[p:m.start()]) + f'<sub alias="{html.escape(MAP[m.group()])}">{html.escape(m.group())}</sub>'; p = m.end()
    out += html.escape(s[p:]); body = out if a.speed == "0%" else f'<prosody rate="{a.speed}">{out}</prosody>'
    return f'<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="ja-JP"><voice name="{voice}">{body}</voice></speak>'
def post(url, data, headers):
    for i in range(5):
        try: return urllib.request.urlopen(urllib.request.Request(url, data=data, headers={"Ocp-Apim-Subscription-Key": KEY, "User-Agent": "voice-make", **headers}), timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503) and i < 4: time.sleep(2 ** i); continue
            sys.exit(f"Azure が {e.code} を返しました: {e.read()[:300].decode('utf-8','replace')}" + ("（キーかリージョンを確認してください）" if e.code in (401, 403) else ""))
def synth(s, voice):
    x = ssml(s, voice); CACHE.mkdir(parents=True, exist_ok=True); f = CACHE/(hashlib.sha1((x + a.region).encode()).hexdigest() + ".pcm")
    if not f.exists(): f.write_bytes(post(f"https://{a.region}.tts.speech.microsoft.com/cognitiveservices/v1", x.encode(), {"Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "raw-24khz-16bit-mono-pcm"}))
    v = array.array("h", f.read_bytes()); th = 160; i, j = 0, len(v)      # 前後の無音を削り、間は自分で入れる
    while i < j and abs(v[i]) < th: i += 1
    while j > i and abs(v[j-1]) < th: j -= 1
    return v[max(0, i - 480): j + 960]
def scene(text, voice):
    pcm, marks = array.array("h", [0]) * int(RATE * .25), []
    for s in sentences(text):
        marks.append(round(len(pcm) / RATE, 2)); pcm.extend(synth(s, voice)); pcm.extend(array.array("h", [0]) * int(RATE * (.55 if len(s) > 14 else .38)))
    mp3 = subprocess.run(["ffmpeg", "-v", "error", "-f", "s16le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-af", "loudnorm=I=-17:TP=-2", "-ar", str(RATE), "-b:a", "48k", "-f", "mp3", "-"], input=pcm.tobytes(), capture_output=True, check=True).stdout
    return mp3, marks, round(len(pcm) / RATE, 2), pcm
def heard(pcm):
    w = subprocess.run(["ffmpeg", "-v", "error", "-f", "s16le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-ar", "16000", "-f", "wav", "-"], input=pcm.tobytes(), capture_output=True, check=True).stdout
    r = json.loads(post(f"https://{a.region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=ja-JP&format=detailed", w, {"Content-Type": "audio/wav; codecs=audio/pcm; samplerate=16000"})); return (r.get("NBest") or [{}])[0].get("Lexical", "（聞き取れず）")
data = json.loads(SCRIPT.read_text(encoding="utf-8")); texts = list(dict.fromkeys(s["x"] for k in ("reloc", "full") for s in data[k]))
if a.dry:
    for t in texts:
        for s in sentences(t): print(re.sub(r"</?(speak|voice)[^>]*>", "", ssml(s, a.voice)))
elif a.sample is not None:
    t = data[a.set][a.sample]["x"]
    for v in (a.voices or a.voice).split(","):
        f = pathlib.Path(a.outdir)/f"{v.replace(':', '_')}.mp3"; f.write_bytes(scene(t, v)[0]); print("wrote", f)
elif a.check:
    for t in texts:
        for s in sentences(t): print(s, "→", heard(synth(s, a.voice)))
else:
    old = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}; sig = hashlib.sha1((a.voice + a.speed + READ.read_text(encoding="utf-8")).encode()).hexdigest()[:8]; new, made, sec = {"_": sig}, 0, 0
    for t in texts:
        k = fnv(t)
        if old.get("_") == sig and k in old: new[k] = old[k]
        else: mp3, m, d, _ = scene(t, a.voice); new[k] = {"a": base64.b64encode(mp3).decode(), "m": m, "d": d}; made += 1
        sec += new[k]["d"]
    OUT.write_text(json.dumps(new, separators=(",", ":")), encoding="utf-8"); print(f"{len(texts)}場面（作成 {made}、流用 {len(texts)-made}） 合計 {sec/60:.1f}分 {OUT.stat().st_size/1e6:.1f}MB")
