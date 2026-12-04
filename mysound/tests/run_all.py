"""Chạy toàn bộ bộ kiểm thử. Cần: pip install playwright && playwright install chromium, và ffmpeg (cho make_fixtures.sh)."""
import subprocess, sys, os
here = os.path.dirname(os.path.abspath(__file__))
ok = True
for name in ['test_assets.py', 'test_pwa.py', 'test_lyrics.py', 'test_tools.py', 'test_keys.py']:
    print('\n=====', name)
    r = subprocess.run([sys.executable, os.path.join(here, name)])
    ok = ok and r.returncode == 0
print('\nTẤT CẢ ĐẠT' if ok else '\nCÓ BÀI TEST THẤT BẠI')
sys.exit(0 if ok else 1)
