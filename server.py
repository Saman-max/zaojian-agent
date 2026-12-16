"""Loopback-only service. Local read tools, scoped SQLite and explicit task mutations."""
import argparse,webbrowser,base64,secrets,urllib.parse as url,contextlib,os,sys,threading,traceback
from http.server import ThreadingHTTPServer,BaseHTTPRequestHandler
from operations import *
import local_model
PUBLIC={**{'/'+n+'.json':n+'.json' for n in ['routes-new','routes-before','routes-final','routes-unseen']},'/':'index.html','/index.html':'index.html','/classic.html':'classic.html','/app.js':'app.js','/style.css':'style.css','/engine.js':'engine.js','/diagnostics.js':'diagnostics.js','/sample.csv':'sample.csv','/dashboard.js':'dashboard.js','/dashboard.css':'dashboard.css','/eval.json':'eval.json','/routes.json':'routes.json','/routes-baseline.json':'routes-baseline.json','/routes-holdout.json':'routes-holdout.json','/routes-round1.json':'routes-round1.json'}
PUBLIC.update({'/showcase/'+n:'showcase/'+n for n in ('index.html','morning.css','morning.js','brief.css','brief.js','diagnose.html','app.js','inspect.js','look.css','inside.css','type.css','ads.csv','overall.csv','cases.html','cases.js')})
PUBLIC['/showcase/']='showcase/index.html'
TOKEN=secrets.token_hex(24)
def request_period(body):
    return dates(iso(body.get('end') or today()-dt.timedelta(days=1)),body.get('mode','weekday'),body.get('custom'))
def limit(s,n):return str(s).strip()[:n]
def recheck_import(db,shop,records):
    changed={}
    for _,k,date,_,doc,_,_ in records:
        x=json.loads(doc)
        changed.setdefault(k,set()).add((date,x.get('sku'),x.get('plan_id')))
    count=0
    for t in tasks(db,shop):
        if t['status'] in ('完成','驳回'):continue
        b=t['end']
        if t['key']=='stock' and t.get('confidence') in ('待核验','时长冲突'):
            if not any(date==t['check_day'] and sku==t['sku'] for k in ('live','stock') for date,sku,_ in changed.get(k,[])):continue
        elif t['key'] in ('pending','gap'):
            a,b,c,d=t.get('period',[t['start'],b,t['start'],b])
            if not any(a<=date<=b or c<=date<=d for src,rows in changed.items() if src=='ads' or t['key']=='gap' for date,_,_ in rows):continue
        else:
            k=t['metric']
            src='stock' if k in ('overlap','stock','out_minutes') else next((v for v in ['ads','store','live'] if k in agg([],v)),None)
            ds=[date for date,sku,plan in changed.get(src,[]) if date>b and (not t.get('sku') or t['sku']==sku) and (not t.get('plan') or t['plan']==plan)]
            if not ds:continue
            b=max(ds)
        text=verify(db,shop,t,b)
        if t.get('review')==text:continue
        t['review']=text
        t['log'].append(str(today())+' 补录后自动复查 · '+text)
        task_save(db,shop,t);count+=1
    return count
def handle_api(db,req):
    op=req['op'];shop=req.get('shop','demo')
    p=fetch(db,shop)
    if op=='mcp_sources':
        import importlib.util
        return {'available':importlib.util.find_spec('mcp') is not None,
                'shops':[dict(id=i,name=json.loads(v)['name']) for i,v in db.execute('select * from shops order by rowid')]}
    if op in ('mcp_plans','mcp_pair'):
        from mcp_bridge import ad_query
        return ad_query(shop,DB,req)
    if op=='state':
        return dict(shops=[dict(id=i,name=json.loads(v)['name']) for i,v in db.execute('select * from shops order by rowid')],profile=p,catalog=catalog(db,shop),tasks=tasks(db,shop),batches=[json.loads(v[0]) for v in db.execute('select doc from batches where shop=? order by rowid desc limit 10',(shop,))],types=TYPES,schemas=SCHEMAS,required=REQUIRED,labels={k:v.split('|')[0] for k,v in FIELDS.items()},today=str(today()),model=bool((local_model.ROOT/'model.safetensors').exists() and not os.environ.get('SHOP_NO_MODEL')),excel=__import__('importlib.util').util.find_spec('openpyxl') is not None)
    if op=='create':
        name=limit(req['name'],36)
        if not name or name in [json.loads(r[0])['name'] for r in db.execute('select profile from shops')]:raise ValueError('店铺名称为空或已存在')
        return {'id':create(db,name)}
    if op=='save':
        goal=req['goal']
        if goal not in ['投产效率','成交增长','售后体验']:raise ValueError('经营目标无效')
        n=[float(req[x]) for x in ('target','percent','amount')]
        if not all(0<=v<=1e9 for v in n) or n[1]>100:raise ValueError('请检查目标与门槛')
        p['history']=(p.get('history',[])+[{'date':str(today()),**{k:p[k] for k in ['target','goal','notes']}}])[-30:]
        p.update(goal=goal,target=n[0],percent=n[1],amount=n[2],notes=limit(req.get('notes',''),480))
        save(db,shop,p);return {}
    if op=='memory':
        m=limit(req['text'],480)
        if not m:raise ValueError('请输入复盘记录')
        p['memory'].append(dict(date=str(today()),text=m));save(db,shop,p);return {}
    if op in ('preview','import'):
        if op=='import' and shop=='demo':raise ValueError('演示与自有报表分开存储。请先新建本地店铺。')
        if not 1<=len(req['files'])<=12:raise ValueError('一次最多 12 份文件')
        allrows=[];seen=set();result=[];overlap=0
        for f in req['files']:
            name=limit(f['name'],120)
            if not name.lower().endswith(('.csv','.xlsx','.tsv')):raise ValueError('仅支持 CSV、TSV 或 XLSX')
            data=base64.b64decode(f['data'],validate=True)
            if len(data)>10000000:raise ValueError('单文件上限 10 MB')
            headers,rows=readfile(name,data)
            sig=hashlib.sha256(dump(headers).encode()).hexdigest()
            mem=p['maps'].get(sig,{})
            kind,m=preview(headers,f.get('kind') or mem.get('kind'),f.get('mapping') or (mem.get('map') if not f.get('kind') else None))
            info=dict(name=name,headers=headers,kind=kind,mapping=m,n=len(rows),remembered=bool(mem))
            try:
                records=parse(kind,m,rows,f.get('fill','unknown'))
                same=0
                for k,day,i,doc,line in records:
                    if (k,day,i) in seen:raise ValueError('文件之间有重复记录，请分批核对')
                    seen.add((k,day,i))
                    if db.execute('select 1 from facts where shop=? and kind=? and day=? and item=?',(shop,k,day,i)).fetchone():same+=1
                    allrows.append((shop,k,day,i,doc,name,line))
                info.update(overlap=same,start=min(t[1] for t in records),end=max(t[1] for t in records));overlap+=same
            except ValueError as e:
                if op=='import':raise ValueError(name+' · '+str(e))
                info['error']=str(e)
            p['maps'][sig]=dict(kind=kind,map=dict(zip(headers,m)))
            result.append(info)
        if op=='preview':return result
        if not req.get('confirmed'):raise ValueError('请确认所有文件来自本店且口径一致')
        if overlap and not req.get('replace'):raise ValueError('发现已有记录，请确认是否覆盖。')
        db.executemany('insert or replace into facts values(?,?,?,?,?,?,?)',allrows)
        save(db,shop,p)
        rec=dict(date=str(today()),files=[r['name'] for r in result],rows=len(allrows),overlap=overlap,reviewed=recheck_import(db,shop,allrows))
        db.execute('insert into batches values(?,?,?)',(shop,new_id(),dump(rec)))
        return rec
    if op=='report':return report(derive(db,shop,request_period(req),p))
    if op=='ask':
        q=limit(req['q'],260)
        if not q:raise ValueError('请输入问题')
        prior=limit(req.get('prior',''),180)
        if prior and re.search('那它|这款|该款|这个商品|刚才|这条计划',q):
            prev=ask(db,shop,request_period(req),p,prior,model=False)
            if prev.get('issue') and prev['issue'].get('sku'):q+=' '+prev['issue']['sku']
        return ask(db,shop,question_period(q,request_period(req)),p,q,model=req.get('model',True))
    if op=='task':
        ctx=derive(db,shop,request_period(req),p)
        t=next((i.copy() for i in ctx['issues'] if i['key']==req['key']),None)
        if not t:raise ValueError('报表已更新，请刷新后重新选择')
        if any(i['key']==t['key'] and i['sku']==t['sku'] and i.get('plan')==t.get('plan') and i['status'] not in ('完成','驳回') for i in tasks(db,shop)):raise ValueError('已有同一问题的未结行动，请到行动跟踪查看。')
        t.update(id=new_id(),status='待处理',owner=limit(req['owner'],48),due=iso(req['due']),action=limit(req['action'],500),start=ctx['a'],end=ctx['b'],period=ctx['period'],baseline=measured(t,ctx['cur']),log=[str(today())+' 确认创建'])
        if not t['action'] or not t['owner']:raise ValueError('请填写动作和负责人')
        task_save(db,shop,t);return t
    if op=='update':
        t=next((r for r in tasks(db,shop) if r['id']==req['id']),None)
        if not t:raise ValueError('未找到本店行动')
        status=req['status'];note=limit(req.get('note',''),400)
        if status not in ['执行中','待复查','完成','驳回','待处理','复查']:raise ValueError('无效状态')
        if status=='复查':
            note=verify(db,shop,t,iso(req['end']));t['review']=note;status='待复查'
        if status in ('完成','驳回'):
            if not note:raise ValueError('请补充结果或驳回原因')
            p['memory'].append(dict(date=str(today()),text=t['title']+' '+status+' · '+note));save(db,shop,p)
        t['status']=status;t['log'].append(str(today())+' '+status+' '+note);task_save(db,shop,t);return t
    raise ValueError('未知操作')
class Handler(BaseHTTPRequestHandler):
    def ok(self):
        host=self.headers.get('Host','');origin=self.headers.get('Origin')
        return host in ['localhost:'+str(self.server.server_port),'127.0.0.1:'+str(self.server.server_port)] and (not origin or origin=='http://'+host) and self.headers.get('Sec-Fetch-Site','none') in ('same-origin','none')
    def send(self,content,kind='application/json',code=200):
        body=content if isinstance(content,bytes) else dump(content).encode()
        self.send_response(code);self.send_header('Content-Type',kind+'; charset=utf-8');self.send_header('Content-Length',str(len(body)));self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");self.end_headers();self.wfile.write(body)
    def do_GET(self):
        if not self.ok():return self.send({},code=403)
        path=url.urlparse(self.path).path
        if path=='/session':return self.send({'token':TOKEN})
        if path.startswith('/templates/'):
            k=path.split('/')[-1].split('.')[0]
            if k in TYPES:
                with contextlib.closing(connect()) as db:
                    end=catalog(db,'demo')[k]['end']
                    rows=ledger(db,'demo',shift(end,-13),end,[k])[k]
                buf=io.StringIO();w=csv.writer(buf);w.writerow(SCHEMAS[k])
                for r in rows:w.writerow([r.get(z,'') for z in SCHEMAS[k]])
                return self.send(('\ufeff'+buf.getvalue()).encode(),'text/csv')
        if path not in PUBLIC or not (BASE/PUBLIC[path]).is_file():return self.send({},code=404)
        f=BASE/PUBLIC[path]
        if path=='/showcase/diagnose.html':
            page=f.read_text().replace('lang="zh-CN"','lang="zh-CN" data-workspace="local"',1)
            page=page.replace("connect-src 'none'", "connect-src 'self'",1)
            return self.send(page.encode(),'text/html')
        return self.send(f.read_bytes(),{'.js':'text/javascript','.html':'text/html','.css':'text/css','.csv':'text/csv','.json':'application/json'}[f.suffix])
    def do_POST(self):
        if self.path!='/api' or not self.ok() or self.headers.get('X-Local-Session')!=TOKEN:return self.send({},code=403)
        try:
            size=int(self.headers.get('Content-Length',0))
            if not 0<size<36000000:raise ValueError('单次总文件过大，请分批导入')
            req=json.loads(self.rfile.read(size))
            with contextlib.closing(connect()) as db,db:
                if req.get('op') in ('import','create','save','memory','task','update'):db.execute('begin immediate')
                else:db.execute('begin')
                result=handle_api(db,req)
            self.send(result)
        except (ValueError,KeyError,TypeError,OverflowError,csv.Error,IndexError) as e:self.send({'error':str(e)[:230]},code=400)
        except Exception as e:
            print('request error',type(e).__name__,flush=True);self.send({'error':'无法处理，请核对报表格式后重试。'},code=500)
    def log_message(self,*args):pass
if __name__=='__main__':
    os.umask(0o077)
    parser=argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8766);parser.add_argument('--open',action='store_true')
    args=parser.parse_args()
    init()
    host=('127.0.0.1',args.port)
    try:server=ThreadingHTTPServer(host,Handler)
    except OSError:
        if args.open:
            import urllib.request
            if 'token' in json.load(urllib.request.urlopen(f'http://127.0.0.1:{args.port}/session',timeout=2)):
                webbrowser.open(f'http://127.0.0.1:{args.port}/');sys.exit(0)
        raise
    print(f'http://127.0.0.1:{args.port}/',flush=True)
    if args.open:webbrowser.open(f'http://127.0.0.1:{args.port}/')
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close()
