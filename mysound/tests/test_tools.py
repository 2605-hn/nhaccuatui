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
    br=p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    pg,errs=mk_page(br,'huunghiaz2605@gmail.com'); pg.on('dialog',lambda d:d.accept())
    pg.goto(BASE+'/index.html'); pg.wait_for_selector('#list > *',timeout=8000)
    chk('Nút công cụ có trong player',pg.locator('#toolsBtn').is_visible())
    # --- Âm lượng logarit
    g=lambda v:(pg.evaluate(f"(()=>{{const e=document.getElementById('vol');e.value={v};e.dispatchEvent(new Event('input'));return au.volume}})()"))
    chk('Mặc định bật logarit: 0.8 -> ~0.50',abs(g(0.8)-0.5012)<0.01,g(0.8))
    chk('Logarit: 0.5 -> ~0.178, 1 -> 1, 0 -> 0 (tắt tiếng thật)',abs(g(0.5)-0.1778)<0.01 and abs(g(1)-1)<1e-6 and g(0)==0)
    pg.click('#toolsBtn'); chk('Mở bảng công cụ',pg.locator('#toolsPop.open').count()==1)
    pg.uncheck('#tpLog'); chk('Tắt logarit: trở lại tuyến tính (0.8 -> 0.8) và lưu lựa chọn',abs(g(0.8)-0.8)<1e-6 and pg.evaluate("localStorage.getItem('mysound_logvol')")=='0')
    pg.check('#tpLog'); g(0.8)
    pg.keyboard.press('Escape'); chk('Esc đóng bảng',pg.locator('#toolsPop.open').count()==0)
    pg.click('#toolsBtn'); pg.mouse.click(100,300); chk('Bấm ra ngoài đóng bảng',pg.locator('#toolsPop.open').count()==0)
    pg.click('#tpA') if False else None
    # --- Phát bài A + lời để kiểm tra A-B cùng lời
    pg.locator('#list > *').nth(0).click(); pg.wait_for_function("au.dataset.tid==='tA' && au.currentTime>0.3",timeout=8000)
    pg.click('#lyricsBtn'); pg.wait_for_function("Lyrics.state().lines===7",timeout=5000)
    pg.click('#toolsBtn'); pg.evaluate("au.pause()")
    chk('A-B: đặt B trước A bị chặn',(pg.click('#tpB'),'Hãy đặt điểm A' in pg.inner_text('#tpABStat'))[1])
    seek(pg,3.0); pg.click('#tpA'); seek(pg,5.4); pg.click('#tpB'); st=pg.evaluate("PlayerTools.state()")
    chk('A-B: ghi nhận A≈3.0, B≈5.4',abs(st['A']-3.0)<0.15 and abs(st['B']-5.4)<0.15,st)
    pg.evaluate("au.currentTime=4.5;au.play()"); samples=[]; 
    for _ in range(40):
        pg.wait_for_timeout(100); samples.append(pg.evaluate("[au.currentTime,[...document.querySelectorAll('#lyLines .ly-line')].findIndex(e=>e.classList.contains('on'))]"))
    ts=[x[0] for x in samples]
    chk('A-B: luôn nằm trong [A,B] khi lặp (4s phát)',min(ts)>=2.85 and max(ts)<=5.7,(min(ts),max(ts)))
    chk('A-B: có ít nhất 1 lần nhảy từ B về A',any(ts[i]-ts[i+1]>1 for i in range(len(ts)-1)),ts[:12])
    chk('A-B: lời bài hát bám theo khi nhảy lặp (dòng 0 hoặc 1, không lệch)',all(x[1] in (0,1) for x in samples),[x[1] for x in samples][:20])
    pg.click('#tpAB0'); st=pg.evaluate("PlayerTools.state()"); chk('A-B: xoá đoạn lặp',st['A'] is None and st['B'] is None)
    seek(pg,3.0); pg.click('#tpA'); seek(pg,5.0); pg.click('#tpB'); pg.keyboard.press('Escape')
    pg.evaluate("document.getElementById('next').click()"); pg.wait_for_function("au.dataset.tid==='tB'",timeout=8000); pg.wait_for_timeout(400)
    st=pg.evaluate("PlayerTools.state()"); chk('A-B: đổi bài thì tự bỏ đoạn lặp',st['A'] is None and st['B'] is None,st)
    # --- Hẹn giờ
    pg.evaluate("au.play()"); pg.evaluate("PlayerTools.setSleep(0.04)")   # ~2.4s + 3s giảm dần
    t0=pg.evaluate("Date.now()"); pg.wait_for_function("au.paused",timeout=9000); dt=(pg.evaluate("Date.now()")-t0)/1000
    chk('Hẹn giờ: tự dừng sau ~5.4s (2.4s + 3s giảm dần)',4.5<dt<7.5,dt)
    chk('Hẹn giờ: sau khi dừng âm lượng được khôi phục (không bị kẹt ở 0)',abs(pg.evaluate("au.volume")-pg.evaluate("PlayerTools.gain(Number(document.getElementById('vol').value))"))<1e-6,pg.evaluate("au.volume"))
    pg.evaluate("au.play()"); pg.evaluate("PlayerTools.setSleep(0.04)"); pg.click('#toolsBtn'); pg.click('#tpSleep [data-m="0"]'); pg.wait_for_timeout(6500)
    chk('Hẹn giờ: bấm "Tắt hẹn giờ" thì nhạc vẫn phát tiếp',not pg.evaluate("au.paused") and pg.evaluate("au.volume")>0.1)
    pg.click('#tpSleep [data-m="30"]'); stat=pg.inner_text('#tpSleepStat'); chk('Hẹn giờ 30 phút: hiển thị đếm ngược',stat.startswith('Sẽ tắt nhạc sau 29:') or stat.startswith('Sẽ tắt nhạc sau 30:'),stat)
    pg.click('#tpSleep [data-m="0"]')
    # "Hết bài này": không chuyển sang bài kế
    pg.keyboard.press('Escape'); qid=pg.evaluate("queue[qi]"); pg.click('#tpSleep [data-m="track"]') if False else None
    pg.click('#toolsBtn'); pg.click('#tpSleep [data-m="track"]'); pg.keyboard.press('Escape')
    d=pg.evaluate("au.duration"); seek(pg,d-0.7,200); pg.wait_for_timeout(2000); 
    chk('"Hết bài này": hết bài thì DỪNG, không tự sang bài kế',pg.evaluate("au.dataset.tid")==qid and pg.evaluate("au.ended||au.paused"),(pg.evaluate("au.dataset.tid"),qid))
    chk('"Hết bài này": hẹn giờ tự xoá sau khi dừng',pg.evaluate("PlayerTools.state().afterTrack")==False)
    # Không hẹn giờ: hết bài (không phải bài cuối hàng đợi) vẫn tự sang bài kế như cũ
    pg.evaluate("au.currentTime=0"); pg.wait_for_timeout(200); pg.evaluate("document.getElementById('prev').click()"); pg.wait_for_function("au.dataset.tid==='tA'",timeout=8000)
    pg.wait_for_function("au.currentTime>0.3 && au.duration>0"); d=pg.evaluate("au.duration"); seek(pg,d-0.7,200); pg.wait_for_function("au.dataset.tid==='tB'",timeout=6000)
    chk('Không hẹn giờ: hết bài A vẫn tự sang bài B như cũ',True)
    chk('Không lỗi JS (desktop)',not errs,errs)
    pg.context.close()
    # --- Điện thoại
    ctx=br.new_context(service_workers='block', viewport={'width':390,'height':800},has_touch=True,is_mobile=True); m=ctx.new_page(); errs3=[]; m.on('pageerror',lambda e:errs3.append(str(e)))
    m.route('**/supabase.js',lambda r:r.fulfill(body=stub('huunghiaz2605@gmail.com'),content_type='application/javascript'))
    m.goto(BASE+'/index.html'); m.wait_for_selector('#list > *',timeout=8000)
    vis=m.locator('#toolsBtn').is_visible(); chk('Điện thoại: nút công cụ hiển thị',vis)
    if vis:
        m.click('#toolsBtn'); box=m.evaluate("(()=>{const r=document.getElementById('toolsPop').getBoundingClientRect();return [r.left,r.right,r.top,r.bottom,innerWidth,innerHeight]})()")
        chk('Điện thoại: bảng công cụ nằm trọn trong màn hình',box[0]>=0 and box[1]<=box[4]+1 and box[2]>=0 and box[3]<=box[5],box)
        m.screenshot(path=os.path.join(HERE,'shot_tools_mobile.png'))
    chk('Không lỗi JS (điện thoại)',not errs3,errs3)
    br.close()
print(f'\n{sum(res)}/{len(res)} PASS'); sys.exit(0 if all(res) else 1)
