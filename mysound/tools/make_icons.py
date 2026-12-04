"""Tạo biểu tượng PWA từ web/favicon.svg bằng Chromium (Playwright). Chạy: python tools/make_icons.py"""
import base64, pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent / 'web'
svg = base64.b64encode((ROOT / 'favicon.svg').read_bytes()).decode()
GRAD = 'linear-gradient(135deg,#FF8FBD 0%,#FF4F9A 55%,#D92D7B 100%)'   # trùng gradient của logo
def page_html(size, full_bleed):
    bg = f'background:{GRAD};' if full_bleed else ''
    return f'<body style="margin:0;background:transparent"><div style="width:{size}px;height:{size}px;{bg}"><img src="data:image/svg+xml;base64,{svg}" width="{size}" height="{size}" style="display:block"></div></body>'
JOBS = [('icon-192.png', 192, False), ('icon-512.png', 512, False), ('icon-maskable-512.png', 512, True), ('apple-touch-icon.png', 180, True)]
with sync_playwright() as p:
    b = p.chromium.launch(); out = ROOT / 'icons'; out.mkdir(exist_ok=True)
    for name, size, fb in JOBS:
        pg = b.new_page(viewport={'width': size, 'height': size})
        pg.set_content(page_html(size, fb)); pg.wait_for_timeout(150)
        pg.screenshot(path=str(out / name), omit_background=not fb, clip={'x': 0, 'y': 0, 'width': size, 'height': size}); pg.close()
    b.close()
print('ok')
