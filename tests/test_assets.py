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


with sync_playwright() as p:
    br=p.chromium.launch(); ctx=br.new_context(service_workers='block', viewport={'width':1280,'height':800}); pg=ctx.new_page()
    errs=[]; bad=[]; hosts=set(); ok_urls=[]
    pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.on('request',lambda r:hosts.add(r.url.split('/')[2]))
    pg.on('response',lambda r:(bad.append((r.status,r.url)) if r.status>=400 and r.url.startswith(BASE) else ok_urls.append(r.url)))
    pg.route(re.compile(r'https?://[^/]*supabase\.co/.*'),lambda r:r.abort())
    pg.goto(BASE+'/index.html'); pg.wait_for_timeout(1500)
    chk('Tải trang với thư viện Supabase NHÚNG SẴN (không dùng bản giả)',pg.evaluate("typeof supabase!=='undefined' && typeof supabase.createClient==='function'"))
    chk('Không còn phụ thuộc CDN: chỉ gọi tới máy chủ app và Supabase',all(h.startswith('127.0.0.1') or h.endswith('supabase.co') for h in hosts),sorted(hosts))
    chk('Không có tệp nào bị 404 (CSS/JS/ảnh đều đúng đường dẫn)',not bad,bad)
    chk('Ảnh con trỏ trong CSS tải được (đường dẫn ../ đúng)',any(u.endswith('cursor-cat.png?v=3') for u in ok_urls) and 'cursor-cat.png' in pg.evaluate("getComputedStyle(document.body).cursor"),pg.evaluate("getComputedStyle(document.body).cursor"))
    chk('Giao diện áp dụng CSS (nền tối của app, không phải trắng mặc định)',pg.evaluate("getComputedStyle(document.body).backgroundColor")!='rgba(0, 0, 0, 0)' and pg.evaluate("getComputedStyle(document.body).backgroundColor")!='rgb(255, 255, 255)',pg.evaluate("getComputedStyle(document.body).backgroundColor"))
    chk('Platform: nhận diện web',pg.evaluate("Platform.name")=='web' and pg.evaluate("document.documentElement.classList.contains('is-web')"))
    chk('Chưa đăng nhập: app ẩn, màn đăng nhập hiện',pg.evaluate("document.getElementById('app').classList.contains('hide')"))
    chk('Đủ module: Lyrics, PlayerTools, MediaKeys đã nạp',pg.evaluate("[typeof Lyrics,typeof PlayerTools,typeof MediaKeys].join()")=='object,object,object')
    chk('Không lỗi JS khi tải',not errs,errs)
    br.close()
print(f'\n{sum(res)}/{len(res)} PASS'); sys.exit(0 if all(res) else 1)
