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


INIT='(()=>{const ms=navigator.mediaSession;window.__ms={h:{},pos:[]};\nconst a=ms.setActionHandler.bind(ms);ms.setActionHandler=(n,f)=>{window.__ms.h[n]=f;return a(n,f)};\nconst b=ms.setPositionState.bind(ms);ms.setPositionState=s=>{window.__ms.pos.push(s);return b(s)}})();'
with sync_playwright() as p:
    br=p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    pg,errs=mk_page(br,'huunghiaz2605@gmail.com'); pg.add_init_script(INIT)
    pg.goto(BASE+'/index.html'); pg.wait_for_selector('#list > *',timeout=8000)
    rows=pg.locator('#list > *'); rows.nth(0).click(); pg.wait_for_function("au.dataset.tid==='tA' && au.currentTime>0.3",timeout=8000); pg.wait_for_timeout(400)
    MS="(()=>{const m=navigator.mediaSession.metadata;return m?{t:m.title,a:m.artist,al:m.album,art:m.artwork[0]&&m.artwork[0].src}:null})()"
    m=pg.evaluate(MS); chk('Media Session: tên bài, nghệ sĩ (playlist), ảnh bìa',m and m['t']=='Bài thử A' and m['a']=='Nghệ sĩ thử' and m['art'].endswith('player-photo.webp'),m)
    chk('Media Session: trạng thái playing khi đang phát',pg.evaluate("navigator.mediaSession.playbackState")=='playing')
    hs=pg.evaluate("Object.keys(__ms.h)"); chk('Media Session: đã đăng ký đủ hành động',all(x in hs for x in ['play','pause','previoustrack','nexttrack','seekto','seekbackward','seekforward']),hs)
    ps=pg.evaluate("__ms.pos[__ms.pos.length-1]"); chk('Media Session: có vị trí/thời lượng cho màn hình khoá',ps and 23<ps['duration']<25 and 0<=ps['position']<=ps['duration'],ps)
    pg.evaluate("__ms.h.pause()"); pg.wait_for_timeout(200); chk('Hành động pause từ phím media: tạm dừng, trạng thái paused',pg.evaluate("au.paused")and pg.evaluate("navigator.mediaSession.playbackState")=='paused')
    pg.evaluate("__ms.h.play()"); pg.wait_for_timeout(200); chk('Hành động play: phát tiếp',not pg.evaluate("au.paused"))
    pg.evaluate("__ms.h.seekto({seekTime:8})"); pg.wait_for_timeout(250); t=pg.evaluate("au.currentTime"); chk('seekto 8s',7.8<t<8.9,t)
    pg.evaluate("__ms.h.pause()"); pg.evaluate("__ms.h.seekforward({seekOffset:5})"); pg.wait_for_timeout(200); t=pg.evaluate("au.currentTime"); chk('seekforward +5s',12.7<t<13.3,t)
    pg.evaluate("__ms.h.seekbackward({})"); pg.wait_for_timeout(200); t=pg.evaluate("au.currentTime"); chk('seekbackward mặc định -10s',2.7<t<3.3,t)
    ps=pg.evaluate("__ms.pos[__ms.pos.length-1]"); chk('Vị trí màn hình khoá cập nhật sau khi tua',abs(ps['position']-t)<0.5,ps)
    pg.evaluate("au.play()"); pg.evaluate("__ms.h.nexttrack()"); pg.wait_for_function("au.dataset.tid==='tB'",timeout=8000); pg.wait_for_timeout(400)
    chk('nexttrack: sang bài B, metadata cập nhật (không còn bài A)',pg.evaluate(MS)['t']=='Bài thử B',pg.evaluate(MS))
    pg.evaluate("document.activeElement&&document.activeElement.blur()")
    paused=lambda:pg.evaluate("au.paused")
    pg.keyboard.press('Space'); pg.wait_for_timeout(200); a=paused(); pg.keyboard.press('Space'); pg.wait_for_timeout(200); b=paused()
    chk('Space: tạm dừng rồi phát tiếp',a is True and b is False,(a,b))
    sh0=pg.evaluate("shuf"); pg.click('#shuf'); pg.wait_for_timeout(100); sh1=pg.evaluate("shuf"); pg.keyboard.press('Space'); pg.wait_for_timeout(250)
    chk('Sau khi CLICK CHUỘT vào nút Ngẫu nhiên, Space vẫn phát/dừng và KHÔNG bấm lại nút',paused() is True and pg.evaluate("shuf")==sh1 and sh1!=sh0,(sh0,sh1,pg.evaluate("shuf")))
    pg.keyboard.press('Space'); pg.wait_for_timeout(200); pg.click('#shuf')
    pg.evaluate("document.getElementById('rep').focus()"); r0=pg.evaluate("rep"); pg.keyboard.press('Space'); pg.wait_for_timeout(250)
    chk('Truy cập bàn phím: Tab tới nút Lặp lại rồi Space bấm nút đó, KHÔNG đụng phát/dừng',pg.evaluate("rep")!=r0 and not paused(),(r0,pg.evaluate("rep"),paused()))
    pg.evaluate("document.activeElement.blur()"); pg.evaluate("if(rep)document.getElementById('rep').click()")
    pg.evaluate("au.currentTime=10"); pg.wait_for_timeout(200); pg.keyboard.press('ArrowRight'); pg.wait_for_timeout(150); t1=pg.evaluate("au.currentTime"); pg.keyboard.press('ArrowLeft'); pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(150); t2=pg.evaluate("au.currentTime")
    chk('Mũi tên phải tua +5s, trái trái tua -10s',14.8<t1<15.8 and 4.8<t2<5.9,(t1,t2))
    pg.evaluate("au.pause();au.currentTime=2"); pg.keyboard.press('ArrowLeft'); pg.wait_for_timeout(120); chk('Mũi tên trái ở đầu bài: không âm, không lỗi',pg.evaluate("au.currentTime")==0)
    pg.evaluate("au.play()"); v0=float(pg.evaluate("document.getElementById('vol').value")); pg.keyboard.press('ArrowUp'); pg.keyboard.press('ArrowUp'); v1=float(pg.evaluate("document.getElementById('vol').value")); pg.keyboard.press('ArrowDown'); v2=float(pg.evaluate("document.getElementById('vol').value"))
    chk('Lên lên +10%, xuống -5% âm lượng, âm thanh thật đổi theo',abs(v1-min(1,v0+.1))<.011 and abs(v2-(v1-.05))<.011 and abs(pg.evaluate("au.volume")-pg.evaluate("PlayerTools.gain("+str(v2)+")"))<1e-6,(v0,v1,v2))
    pg.keyboard.press('m'); pg.wait_for_timeout(100); mu=pg.evaluate("[document.getElementById('vol').value,au.volume]"); pg.keyboard.press('m'); pg.wait_for_timeout(100); un=float(pg.evaluate("document.getElementById('vol').value"))
    chk('M tắt tiếng rồi bật lại đúng mức cũ',float(mu[0])==0 and mu[1]==0 and abs(un-v2)<.011,(mu,un,v2))
    s0=pg.evaluate("shuf"); pg.keyboard.press('s'); a=pg.evaluate("shuf"); pg.keyboard.press('s'); chk('S bật/tắt Ngẫu nhiên',a!=s0 and pg.evaluate("shuf")==s0)
    r0=pg.evaluate("rep"); pg.keyboard.press('r'); a=pg.evaluate("rep"); pg.keyboard.press('r'); chk('R bật/tắt Lặp lại',a!=r0 and pg.evaluate("rep")==r0)
    pg.keyboard.press('l'); pg.wait_for_timeout(150); o1=pg.locator('#lyricsPanel.open').count(); pg.keyboard.press('f'); pg.wait_for_timeout(250); f1=pg.locator('#lyricsPanel.full').count(); pg.keyboard.press('f'); pg.wait_for_timeout(250); f2=pg.locator('#lyricsPanel.full').count(); pg.keyboard.press('l'); pg.wait_for_timeout(150); o2=pg.locator('#lyricsPanel.open').count()
    chk('L mở/đóng lời, F bật/tắt toàn màn hình lời',(o1,f1,f2,o2)==(1,1,0,0),(o1,f1,f2,o2))
    pg.keyboard.press('f'); chk('F khi lời đang đóng: không làm gì',pg.locator('#lyricsPanel.full').count()==0)
    pg.evaluate("au.currentTime=0"); pg.wait_for_timeout(200); pg.keyboard.press('Shift+ArrowLeft'); pg.wait_for_function("au.dataset.tid==='tA'",timeout=8000)
    chk('Shift+trái về bài trước',True); pg.keyboard.press('Shift+ArrowRight'); pg.wait_for_function("au.dataset.tid==='tB'",timeout=8000); chk('Shift+phải sang bài sau',True)
    pg.evaluate("au.play()"); pg.wait_for_timeout(200)
    st="[shuf,rep,au.paused,document.getElementById('vol').value]"; q0=pg.evaluate(st)
    pg.click('#searchInput'); pg.keyboard.type('m s r l f  '); pg.keyboard.press('ArrowLeft'); pg.keyboard.press('ArrowUp')
    chk('Đang gõ ở ô tìm kiếm: phím tắt KHÔNG kích hoạt, chữ được gõ vào ô',pg.evaluate(st)==q0 and pg.input_value('#searchInput').startswith('m s r l f'),(q0,pg.input_value('#searchInput')))
    pg.fill('#searchInput',''); pg.evaluate("document.activeElement.blur()")
    pg.evaluate("['s','r','m',' '].forEach(k=>document.dispatchEvent(new KeyboardEvent('keydown',{key:k,ctrlKey:true,bubbles:true,cancelable:true})))")
    chk('Ctrl+phím: bỏ qua (không ghi đè phím tắt trình duyệt)',pg.evaluate(st)==q0)
    pg.evaluate("document.getElementById('smartImportModal').classList.add('open')"); pg.keyboard.press('Space'); pg.wait_for_timeout(150)
    chk('Đang mở hộp thoại Nhập nhạc: phím tắt bị khoá',pg.evaluate("au.paused")==False); pg.evaluate("document.getElementById('smartImportModal').classList.remove('open')")
    pg.evaluate("document.getElementById('app').classList.add('hide')"); pg.keyboard.press('Space'); pg.wait_for_timeout(150); chk('Chưa đăng nhập (app ẩn): phím tắt vô hiệu',pg.evaluate("au.paused")==False); pg.evaluate("document.getElementById('app').classList.remove('hide')")
    pg.evaluate("au.removeAttribute('src');au.load()"); pg.wait_for_timeout(300)
    chk('Khi bỏ nhạc (đăng xuất): xoá metadata, trạng thái none',pg.evaluate("navigator.mediaSession.metadata")is None and pg.evaluate("navigator.mediaSession.playbackState")=='none')
    chk('Không lỗi JS',not errs,errs)
    br.close()
print(f'\n{sum(res)}/{len(res)} PASS'); sys.exit(0 if all(res) else 1)
