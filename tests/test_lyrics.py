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
    pg,errs=mk_page(br,'huunghiaz2605@gmail.com')
    pg.on('dialog',lambda d:d.accept())
    pg.goto(BASE+'/index.html'); pg.wait_for_selector('#list .track-row, #list > *',timeout=8000)
    rows=pg.locator('#list > *'); chk('thư viện hiện 2 bài',rows.count()==2,rows.count())
    chk('nút Lời có trong player',pg.locator('#lyricsBtn').is_visible())
    pg.click('#lyricsBtn'); chk('Chưa phát bài nào: không mở panel (không che danh sách), có nhắc',pg.locator('#lyricsPanel.open').count()==0 and 'phát một bài' in pg.inner_text('#msg'))
    # --- Bài A: lời từ DB, theo dòng
    rows.nth(0).click(); pg.wait_for_function("au.dataset.tid==='tA' && au.currentTime>0.3",timeout=8000); pg.click('#lyricsBtn')
    pg.wait_for_function("Lyrics.state().lines===7",timeout=5000); s=S(pg)
    chk('A: nạp lời từ Supabase (7 dòng, type sync)',s['ly']['type']=='sync' and s['texts'][0]=='Dòng A1',s)
    chk('A: nhãn chỉ "Đồng bộ theo dòng", KHÔNG nhận karaoke','Đồng bộ theo dòng' in s['badge'] and 'Karaoke' not in s['badge'],s['badge'])
    pg.evaluate("au.pause()")
    for t,exp in [(1,-1),(3.5,0),(6,1),(9.5,2),(15,4),(21,6),(3.5,0),(6,1)]:
        seek(pg,t); s=S(pg); chk(f'A: tua tới {t}s -> dòng {exp} (khi tạm dừng)',s['on']==exp,s['on'])
    pg.evaluate("au.currentTime=4.7;au.play()"); pg.wait_for_timeout(250)
    chk('A: resume đang phát',not S(pg)['paused'])
    pg.wait_for_function("document.querySelectorAll('#lyLines .ly-line')[1].classList.contains('on')",timeout=3000)
    chk('A: chạy tự động qua mốc 5s -> dòng 1',True)
    pg.evaluate("au.pause()"); t0=S(pg)['t']; pg.wait_for_timeout(800); chk('A: pause giữ nguyên dòng',abs(S(pg)['t']-t0)<0.05 and S(pg)['on']==1)
    pg.evaluate("au.play()"); pg.wait_for_timeout(300)
    # cuộn: dòng active nằm gần giữa khung
    r=pg.evaluate("""()=>{const sc=document.getElementById('lyScroll'),e=document.querySelector('#lyLines .ly-line.on');const a=sc.getBoundingClientRect(),b=e.getBoundingClientRect();return [Math.abs((b.top+b.height/2)-(a.top+a.height/2)),a.height]}""")
    chk('A: tự cuộn đưa dòng hiện tại về giữa khung',r[0]<r[1]*0.2,r)
    # --- Next: lyrics bài trước không được lọt vào bài mới
    pg.click('#next')
    s=S(pg); chk('Next: lời bài A bị xoá NGAY, không còn dòng A',not any('A' in x and 'Dòng A' in x for x in s['texts']),s['texts'][:2])
    pg.wait_for_function("au.dataset.tid==='tB' && au.currentTime>0.2",timeout=8000)
    pg.wait_for_function("Lyrics.state().id==='tB'")
    pg.wait_for_timeout(1500); s=S(pg)
    chk('B: không có bản khớp ở LRCLIB trong 3s? (mock độ dài khớp) -> tìm được và nạp',s['ly']['lines']==6 and s['texts'][0]=='Dòng B1',s)
    chk('B: nguồn hiển thị LRCLIB',s['ly']['source']=='LRCLIB',s['ly'])
    chk('B: owner -> tự lưu vào bảng lyrics',any(w['op']=='upsert' and w['pl']['track_id']=='tB' for w in pg.evaluate('__log.lw')))
    chk('B: không có dòng của bài A',not any('Dòng A' in x for x in S(pg)['texts']))
    # --- prev/next spam, race
    for _ in range(4): pg.click('#prev'); pg.click('#next')
    pg.wait_for_timeout(2500); s=S(pg); qid=pg.evaluate("queue[qi]")
    exp_txt='Dòng A1' if qid=='tA' else 'Dòng B1'
    chk('Spam prev/next: audio đúng bài trong hàng đợi',s['tid']==qid,(s['tid'],qid))
    chk('Spam prev/next: lời đúng bài đang phát',s['ly']['id']==qid and s['texts'] and s['texts'][0]==exp_txt,(s['ly'],s['texts'][:1]))
    # Prev khi > 3s: về 0 không đổi bài
    pg.evaluate("au.pause()"); seek(pg,9); id0=S(pg)['tid']; pg.click('#prev'); pg.wait_for_timeout(300); s=S(pg)
    chk('Prev (>3s) về đầu bài, không đổi bài, lời về đầu',s['tid']==id0 and s['t']<1 and s['on']<=0,(s['tid'],s['t'],s['on']))
    # --- Shuffle / Repeat / hàng đợi
    q0=pg.evaluate("queue.slice()"); pg.click('#shuf'); pg.click('#rep')
    chk('Shuffle/Repeat bật được, hàng đợi không đổi',pg.evaluate("shuf&&rep") and pg.evaluate("queue")==q0)
    pg.evaluate("au.play()"); pg.wait_for_timeout(300); d=pg.evaluate("au.duration"); seek(pg,d-0.6,300)
    pg.wait_for_function("au.currentTime<2",timeout=5000); pg.wait_for_timeout(300); s=S(pg)
    chk('Repeat: hết bài tua lại đầu, cùng bài, lời quay về đầu',s['tid']==id0 and s['on']<=0,(s['tid'],id0,s['on']))
    pg.click('#shuf'); pg.click('#rep')
    # --- Karaoke thật vs theo dòng
    pg.evaluate("au.pause()"); pg.click('#lyPaste'); pg.fill('#lyText',ENH); pg.click('#lySave'); pg.wait_for_timeout(300)
    s=S(pg); chk('Enhanced LRC: nhãn "Karaoke từng từ"','Karaoke từng từ' in s['badge'],s['badge'])
    seek(pg,3.5)
    w=pg.evaluate("[...document.querySelectorAll('#lyLines .ly-line.on .ly-w')].map(e=>parseFloat(e.style.getPropertyValue('--p')))")
    chk('Karaoke: từ đã hát 100%, từ đang hát ~50%, từ chưa hát 0%',len(w)==3 and w[0]==100 and 40<w[1]<60 and w[2]==0,w)
    seek(pg,6.5); w2=pg.evaluate("[...document.querySelectorAll('#lyLines .ly-line.on .ly-w')].map(e=>parseFloat(e.style.getPropertyValue('--p')))")
    chk('Karaoke: sang dòng 2 -> tô theo từng từ của dòng mới',len(w2)==2 and 40<w2[0]<60 and w2[1]==0,w2)
    pg.click('#lyPaste'); pg.fill('#lyText','[00:02.00]<00:02.00>Chỉ <00:03.00>dòng\n[00:06.00]Dòng không có mốc từ'); pg.click('#lySave'); pg.wait_for_timeout(300)
    chk('Dữ liệu từng từ chỉ một phần -> nhãn nói đúng "một phần"','một phần' in S(pg)['badge'],S(pg)['badge'])
    pg.click('#lyPaste'); pg.fill('#lyText','[00:02.00]<00:02.00>Chỉ <00:03.00>dòng'); pg.click('#lySave'); pg.wait_for_timeout(200)
    pg.click('#lyPaste'); pg.fill('#lyText','[00:02.00]Một\n[00:05.00]Hai'); pg.click('#lySave'); pg.wait_for_timeout(300)
    chk('Chỉ timestamp theo dòng -> KHÔNG gắn nhãn karaoke, ghi rõ "ước lượng"',('Karaoke' not in S(pg)['badge']) and 'ước lượng' in S(pg)['badge'],S(pg)['badge'])
    pg.evaluate("au.pause()")
    pr=lambda tt:(seek(pg,tt,400),pg.evaluate("parseFloat(document.querySelector('#lyLines .ly-line.on .ly-w').style.getPropertyValue('--p'))"))[1]
    a,b,c=pr(2.0),pr(2.6),pr(4.0)
    chk('Tô màu theo dòng: 0% đầu dòng, giữa chừng ở 2.6s, 100% khi hát xong',a<5 and 25<b<75 and c==100,(a,b,c))
    # --- Lời thường & upload .lrc
    pg.click('#lyPaste'); pg.fill('#lyText','Dòng thường 1\nDòng thường 2'); pg.click('#lySave'); pg.wait_for_timeout(300); seek(pg,5); s=S(pg)
    chk('Lời thường: nhãn "chưa đồng bộ", không có dòng nào bị tô',s['ly']['type']=='plain' and s['on']==-1 and 'chưa đồng bộ' in s['badge'],s)
    open('/tmp/up.lrc','w',encoding='utf-8').write('\ufeff[ti:x]\n[00:01.00]Tệp 1\n[00:03.00]Tệp 2\n'); pg.set_input_files('#lyFile','/tmp/up.lrc'); pg.wait_for_timeout(400); seek(pg,4)
    s=S(pg); chk('Tải file .lrc (có BOM): đồng bộ và lưu',s['ly']['type']=='sync' and s['on']==1 and s['ly']['source'].startswith('File'),s)
    # --- Offset
    off0=pg.evaluate("[...__db.lyrics].find(x=>x.track_id===Lyrics.state().id).content")
    pg.click('#lyEarly'); pg.wait_for_timeout(300)
    off1=pg.evaluate("[...__db.lyrics].find(x=>x.track_id===Lyrics.state().id).content")
    chk('Offset +0,5s được ghi vào nội dung lời',off1.startswith('[offset:500]') and 'Tệp 1' in off1,off1[:30])
    seek(pg,2.6); chk('Offset: lời hiện sớm hơn 0,5s (2.6s -> dòng 2)',S(pg)['on']==1,S(pg)['on'])
    # --- Không tìm thấy / sai độ dài
    # --- Ảnh chụp: karaoke + toàn màn hình
    pg.click('#lyPaste'); pg.fill('#lyText',ENH); pg.click('#lySave'); pg.wait_for_timeout(300); pg.evaluate("au.pause()"); seek(pg,3.5,700)
    pg.screenshot(path=os.path.join(HERE,'shot_panel.png'))
    pg.click('#lyFull'); pg.wait_for_timeout(500)
    chk('Toàn màn hình: panel có class full + thanh điều khiển riêng',pg.locator('#lyricsPanel.full').count()==1 and pg.locator('.ly-foot').is_visible())
    pg.click('#lyPP'); pg.wait_for_timeout(300); chk('Toàn màn hình: nút phát/tạm dừng trong panel hoạt động',not S(pg)['paused'])
    pg.click('#lyPP'); pg.screenshot(path=os.path.join(HERE,'shot_full.png'))
    pg.click('#lyFull'); pg.wait_for_timeout(300); chk('Thoát toàn màn hình',pg.locator('#lyricsPanel.full').count()==0)
    # --- Xoá, tìm lại: sai độ dài thì từ chối
    pg.click('#lyDel'); pg.wait_for_timeout(400); s=S(pg)
    chk('Xoá lời: panel trống + bản ghi trong DB mất',s['ly']['type'] is None and not pg.evaluate("__db.lyrics.some(x=>x.track_id===Lyrics.state().id)"),s['ly'])
    lr_mode['dur']=200; n=len(calls); pg.click('#lyFind'); pg.wait_for_timeout(1200); s=S(pg)
    chk('Tìm lời: kết quả sai độ dài (200s vs bài ngắn) bị TỪ CHỐI, không tự gán',s['ly']['type'] is None and 'Chưa tìm thấy' in s['msg'],s['msg'])
    lr_mode['dur']=None; pg.click('#lyFind'); pg.wait_for_timeout(1200); s=S(pg)
    chk('Tìm lời: kết quả khớp độ dài được nhận',s['ly']['type']=='sync' and s['ly']['source']=='LRCLIB',s['ly'])
    chk('Owner: không ghi gì vào bảng playlists/tracks',pg.evaluate("__log.writes.length")==0,pg.evaluate("__log.writes"))
    pg.click('#lyClose'); chk('Tắt lời bài hát',pg.locator('#lyricsPanel.open').count()==0)
    chk('Không có lỗi JS trong trang',not errs,errs)
    pg.context.close()
    # --- Người nghe (không phải owner)
    pg2,errs2=mk_page(br,'friend@example.com'); pg2.goto(BASE+'/index.html'); pg2.wait_for_selector('#list > *',timeout=8000)
    pg2.locator('#list > *').nth(0).click(); pg2.wait_for_function("au.dataset.tid==='tA'",timeout=8000); pg2.click('#lyricsBtn'); pg2.wait_for_function("Lyrics.state().lines===7",timeout=5000)
    vis=pg2.evaluate("['lyUpload','lyPaste','lyDel','lyEarly','lyLate'].map(i=>getComputedStyle(document.getElementById(i)).display)")
    chk('Người nghe: thấy lời nhưng KHÔNG thấy nút sửa/xoá/tải lên',all(v=='none' for v in vis),vis)
    pg2.click('#next'); pg2.wait_for_function("au.dataset.tid==='tB'",timeout=8000); lr_mode['dur']=None; pg2.wait_for_timeout(2000)
    chk('Người nghe: tìm lời được nhưng không ghi DB',pg2.evaluate("Lyrics.state().lines")==6 and pg2.evaluate("__log.lw.length")==0,pg2.evaluate("__log.lw"))
    chk('Người nghe: không lỗi JS',not errs2,errs2)
    br.close()
print(f'\n{sum(res)}/{len(res)} PASS')
sys.exit(0 if all(res) else 1)
