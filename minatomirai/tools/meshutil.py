"""地域メッシュ (250 m = 4 分の 1 地域メッシュ、10 桁) と緯度経度の変換"""
def encode250(lat, lon):
    p = int(lat * 1.5); u = int(lon - 100); a = lat * 1.5 - p; b = lon - 100 - u
    q = int(a * 8); v = int(b * 8); a = a * 8 - q; b = b * 8 - v
    r = int(a * 10); w = int(b * 10); a = a * 10 - r; b = b * 10 - w
    s = int(a * 2); x = int(b * 2); a = a * 2 - s; b = b * 2 - x
    t = int(a * 2); y = int(b * 2)
    return int(f"{p:02d}{u:02d}{q}{v}{r}{w}{s * 2 + x + 1}{t * 2 + y + 1}")
def decode250(code):
    """南西の角の (lat, lon) と大きさ (dlat, dlon)"""
    c = str(code); p, u, q, v, r, w, m4, m5 = int(c[0:2]), int(c[2:4]), int(c[4]), int(c[5]), int(c[6]), int(c[7]), int(c[8]) - 1, int(c[9]) - 1
    lat = p / 1.5 + q / 12 + r / 120 + (m4 // 2) / 240 + (m5 // 2) / 480
    lon = 100 + u + v / 8 + w / 80 + (m4 % 2) / 160 + (m5 % 2) / 320
    return lat, lon, 1 / 480, 1 / 320
def center250(code):
    lat, lon, dy, dx = decode250(code); return lat + dy / 2, lon + dx / 2
