import json, threading, re, mimetypes, os, sys
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

HERE=os.path.dirname(os.path.abspath(__file__)); APP=os.environ.get('MYSOUND_WEB',os.path.join(HERE,'..','web')); AUD=os.path.join(HERE,'audio')
class H(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self):
        p=urlparse(self.path).path
        fp=os.path.join(AUD,p[7:]) if p.startswith('/audio/') else os.path.join(APP,p.lstrip('/') or 'index.html')
        if os.path.isdir(fp): fp=os.path.join(fp,'index.html')
        if not os.path.isfile(fp): self.send_response(404); self.end_headers(); return
        data=open(fp,'rb').read(); n=len(data); ct=mimetypes.guess_type(fp)[0] or 'application/octet-stream'
        m=re.match(r'bytes=(\d*)-(\d*)',self.headers.get('Range',''))
        if m:
            a=int(m.group(1) or 0); b=int(m.group(2)) if m.group(2) else n-1; b=min(b,n-1)
            self.send_response(206); self.send_header('Content-Range',f'bytes {a}-{b}/{n}'); body=data[a:b+1]
        else: self.send_response(200); body=data
        self.send_header('Content-Type',ct); self.send_header('Accept-Ranges','bytes'); self.send_header('Content-Length',str(len(body))); self.end_headers(); self.wfile.write(body)
srv=ThreadingHTTPServer(('127.0.0.1',8765),H); threading.Thread(target=srv.serve_forever,daemon=True).start()
BASE='http://127.0.0.1:8765'

LRC_A='\n'.join(f'[00:{t:02d}.00]Dòng A{i+1}' for i,t in enumerate([2,5,8,11,14,17,20]))
LRC_B='[ar:Test]\n[offset:0]\n'+'\n'.join(f'[00:{t:02d}.50]Dòng B{i+1}' for i,t in enumerate([1,4,7,10,13,16]))
ENH='[00:02.00]<00:02.00>Alpha <00:03.00>Beta <00:04.00>Gamma\n[00:06.00]<00:06.00>Delta <00:07.00>Epsilon'

def stub(email):
    return """(()=>{const W=window,BASE=%s;W.__log={writes:[],lw:[]};
const db={playlists:[{id:'p1',name:'Nghệ sĩ thử',created_at:'1'}],tracks:[
{id:'tA',playlist_id:'p1',name:'Bài thử A',path:'a.mp3',position:0,created_at:'1'},
{id:'tB',playlist_id:'p1',name:'Bài thử B',path:'b.mp3',position:1,created_at:'2'}],
lyrics:[{track_id:'tA',content:%s,source:'DB thử'}]};W.__db=db;
function Q(t){let f=[],op='select',pl=null;const api={select(){return api},order(){return api},eq(k,v){f.push([k,v]);return api},
upsert(r){op='upsert';pl=r;return api},delete(){op='delete';return api},insert(r){op='insert';pl=r;return api},update(r){op='update';pl=r;return api},
maybeSingle(){return Promise.resolve(run()).then(r=>({data:r.data?.[0]??null,error:r.error}))},
single(){return api.maybeSingle()},then(a,b){return Promise.resolve(run()).then(a,b)}};
function run(){const rows=db[t];if(op==='select')return{data:rows.filter(x=>f.every(([k,v])=>x[k]===v)).map(x=>({...x})),error:null};
if(t!=='lyrics'){W.__log.writes.push({t,op});return{data:null,error:null}}
W.__log.lw.push({op,pl,f});
if(op==='upsert'){const i=rows.findIndex(x=>x.track_id===pl.track_id);i>=0?rows[i]={...pl}:rows.push({...pl});return{data:null,error:null}}
if(op==='delete'){db.lyrics=rows.filter(x=>!f.every(([k,v])=>x[k]===v));return{data:null,error:null}}return{data:null,error:null}}
return api}
W.supabase={createClient:()=>({auth:{onAuthStateChange(){return{data:{subscription:{unsubscribe(){}}}}},getSession:async()=>({data:{session:{user:{id:'u1',email:%s}}},error:null}),signInWithPassword:async()=>({error:null}),signOut:async()=>({error:null})},
from:Q,storage:{from:()=>({createSignedUrl:async p=>({data:{signedUrl:BASE+'/audio/'+p},error:null}),remove:async()=>({error:null}),upload:async()=>({error:null})})}})};})();""" % (json.dumps(BASE),json.dumps(LRC_A),json.dumps(email))

res=[]
def chk(name,cond,info=''):
    res.append(bool(cond)); print(('PASS ' if cond else 'FAIL ')+name+(' | '+str(info) if (info!='' and not cond) else ''))

lr_mode={'dur':None}
def mk_page(br,email):
    ctx=br.new_context(service_workers='block', viewport={'width':1280,'height':800}); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.route('**/supabase.js',lambda r:r.fulfill(body=stub(email),content_type='application/javascript'))
    def lrc(r):
        u=r.request.url; calls.append(u)
        d=lr_mode['dur'] or (20.04 if 'thử B' in u or 'th%E1%BB%AD+B' in u or 'th%E1%BB%AD%20B' in u else 24.03)
        arr=[{'duration':d,'syncedLyrics':LRC_B,'plainLyrics':'x'}]
        r.fulfill(body=json.dumps(arr),content_type='application/json',headers={'access-control-allow-origin':'*'})
    pg.route('https://lrclib.net/**',lrc)
    pg.route(re.compile(r'.*(cursor-|ambient).*'),lambda r:r.continue_())
    return pg,errs
calls=[]

def S(pg): return pg.evaluate("""()=>({tid:au.dataset.tid,t:au.currentTime,paused:au.paused,ly:Lyrics.state(),
 on:[...document.querySelectorAll('#lyLines .ly-line')].findIndex(e=>e.classList.contains('on')),
 texts:[...document.querySelectorAll('#lyLines .ly-line')].map(e=>e.textContent),badge:document.getElementById('lyBadge').textContent,
 msg:(document.querySelector('#lyLines .ly-msg')||{}).textContent||'',note:document.getElementById('lyNote').textContent})""")
def seek(pg,t,wait=350):
    pg.evaluate(f"au.currentTime={t}"); pg.wait_for_timeout(wait)


import tempfile, shutil
from PIL import Image
WEB=os.path.normpath(os.path.join(HERE,'..','web')); TMP=tempfile.mkdtemp()
shutil.copytree(WEB,TMP,dirs_exist_ok=True); shutil.copytree(WEB,os.path.join(TMP,'sub')); APP=TMP
SHELL_COUNT=20
def newctx(br,init=None):
    ctx=br.new_context(service_workers='allow',viewport={'width':1280,'height':800}); ctx.route(re.compile(r'https?://[^/]*supabase\.co/.*'),lambda r:r.abort())
    if init: ctx.add_init_script(init)
    pg=ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e))); return ctx,pg,errs
def sw_ready(pg): pg.evaluate("navigator.serviceWorker.ready.then(r=>!!r.active)"); pg.reload(); pg.wait_for_function("navigator.serviceWorker.controller!==null",timeout=8000)

with sync_playwright() as p:
    br=p.chromium.launch()
    # --- Manifest & icon (đọc trực tiếp file)
    import json as J
    m=J.load(open(os.path.join(WEB,'manifest.webmanifest'),encoding='utf-8'))
    chk('Manifest: tên, chế độ standalone, màu, ngôn ngữ',m['name']=='MY SOUND' and m['display']=='standalone' and m['theme_color']=='#101014' and m['lang']=='vi',m)
    chk('Manifest: đường dẫn tương đối (chạy được ở thư mục con như GitHub Pages)',m['start_url']=='./' and m['scope']=='./' and all(not i['src'].startswith('/') for i in m['icons']))
    ic={(i['sizes'],i['purpose']):i['src'] for i in m['icons']}
    chk('Manifest: có icon 192, 512 và maskable 512',('192x192','any') in ic and ('512x512','any') in ic and ('512x512','maskable') in ic)
    ok=all(Image.open(os.path.join(WEB,i['src'])).size==tuple(int(x) for x in i['sizes'].split('x')) for i in m['icons']); chk('Icon: kích thước thật đúng với khai báo',ok)
    chk('Icon Apple 180x180 có mặt',Image.open(os.path.join(WEB,'icons','apple-touch-icon.png')).size==(180,180))
    # --- Trang gốc
    ctx,pg,errs=newctx(br); pg.goto(BASE+'/index.html'); pg.wait_for_timeout(500)
    chk('Trang có link manifest, theme-color, apple-touch-icon',pg.evaluate("[!!document.querySelector('link[rel=manifest]'),!!document.querySelector('meta[name=theme-color]'),!!document.querySelector('link[rel=apple-touch-icon]')].every(Boolean)"))
    r=pg.evaluate("fetch(document.querySelector('link[rel=manifest]').href).then(r=>[r.status,r.headers.get('content-type')])"); chk('Manifest tải được (HTTP 200)',r[0]==200,r)
    sw_ready(pg)
    n=pg.evaluate("caches.open('mysound-shell-v1').then(c=>c.keys()).then(k=>k.length)"); chk('Service worker kích hoạt, kiểm soát trang, đã lưu đủ giao diện',n>=SHELL_COUNT,n)
    # --- Không lưu nhạc
    st=pg.evaluate("fetch('/audio/a.mp3',{headers:{Range:'bytes=0-99'}}).then(r=>r.status)")
    d=pg.evaluate("new Promise(res=>{const a=new Audio('/audio/a.mp3');a.preload='auto';a.onloadedmetadata=()=>res(Math.round(a.duration));a.onerror=()=>res(-1)})")
    keys=pg.evaluate("caches.open('mysound-shell-v1').then(c=>c.keys()).then(k=>k.map(r=>r.url))")
    chk('Nhạc phát bình thường qua service worker (Range 206, thẻ audio đọc được 24s)',st==206 and d==24,(st,d))
    chk('Service worker KHÔNG lưu file nhạc vào bộ nhớ đệm',not any('/audio/' in u for u in keys),keys)
    # --- Ngoại tuyến
    ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(800)
    chk('Ngoại tuyến: trang vẫn mở từ bộ nhớ đệm, đủ module',pg.evaluate("document.title.startsWith('MY SOUND') && typeof Lyrics==='object' && typeof PlayerTools==='object'"))
    chk('Ngoại tuyến: có thông báo rõ ràng cho người dùng',('ngoại tuyến' in pg.evaluate("document.getElementById('msg').textContent")),pg.evaluate("document.getElementById('msg').textContent"))
    chk('Ngoại tuyến: không lỗi JS',not errs,errs)
    # --- Bản mới: mạng trước
    ctx.set_offline(False); pg.wait_for_timeout(300)
    open(os.path.join(TMP,'js','platform.js'),'a',encoding='utf-8').write("\nwindow.__MARK='v2';\n"); pg.reload(); pg.wait_for_timeout(600)
    chk('Online: nhận NGAY bản mới (không bị kẹt bản cũ trong bộ nhớ đệm)',pg.evaluate("window.__MARK")=='v2',pg.evaluate("window.__MARK"))
    ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(600)
    chk('Ngoại tuyến sau đó: dùng bản mới nhất đã lưu',pg.evaluate("window.__MARK")=='v2')
    ctx.set_offline(False); pg.wait_for_timeout(300); pg.reload(); pg.wait_for_timeout(500)
    chk('Online lại: tin nhắn ngoại tuyến được xoá',('ngoại tuyến' not in pg.evaluate("document.getElementById('msg').textContent")))
    # --- Nút cài
    pg.evaluate("window.dispatchEvent(Object.assign(new Event('beforeinstallprompt'),{prompt(){window.__p=(window.__p||0)+1;return Promise.resolve()},userChoice:Promise.resolve({outcome:'accepted'})}))"); pg.wait_for_timeout(100)
    chk('Có sự kiện cài đặt: nút "Cài MY SOUND" hiện ra',pg.evaluate("!document.getElementById('pwaInstall').classList.contains('hide')"))
    pg.evaluate("document.getElementById('pwaInstall').click()"); pg.wait_for_timeout(150)
    chk('Bấm nút: gọi hộp thoại cài của trình duyệt 1 lần, rồi ẩn nút',pg.evaluate("window.__p")==1 and pg.evaluate("document.getElementById('pwaInstall').classList.contains('hide')"))
    chk('Chưa có sự kiện cài: có hướng dẫn thay thế (không im lặng)',len(pg.evaluate("document.getElementById('pwaNote').textContent"))>20)
    ctx.close()
    # --- Chạy ở thư mục con (giống https://user.github.io/repo/)
    ctx,pg,errs=newctx(br); pg.goto(BASE+'/sub/index.html'); pg.wait_for_timeout(500); sw_ready(pg)
    sc=pg.evaluate("navigator.serviceWorker.getRegistration().then(r=>r.scope)"); chk('Thư mục con: phạm vi service worker đúng /sub/',sc.endswith('/sub/'),sc)
    sp=pg.evaluate("(async()=>{const l=document.querySelector('link[rel=manifest]').href;const m=await (await fetch(l)).json();return new URL(m.start_url,l).pathname})()"); chk('Thư mục con: start_url của manifest nằm trong /sub/',sp=='/sub/',sp)
    ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(800); chk('Thư mục con: ngoại tuyến vẫn mở được',pg.evaluate("typeof Lyrics==='object'")); ctx.close()
    # --- App desktop không dùng service worker
    ctx,pg,errs=newctx(br,"window.__TAURI__={}"); pg.goto(BASE+'/index.html'); pg.wait_for_timeout(1500)
    chk('Desktop (Tauri): nhận diện desktop và KHÔNG đăng ký service worker',pg.evaluate("Platform.name")=='desktop' and pg.evaluate("navigator.serviceWorker.getRegistrations().then(r=>r.length)")==0)
    chk('Không lỗi JS (desktop)',not errs,errs); ctx.close()
    br.close()
shutil.rmtree(TMP,ignore_errors=True)
print(f'\n{sum(res)}/{len(res)} PASS'); sys.exit(0 if all(res) else 1)
