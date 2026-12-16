import os,sys,tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
with tempfile.TemporaryDirectory() as temp:
    os.environ['SHOP_STATE']=temp
    from server import *
    init()
    with connect() as db:
        day=catalog(db,'demo')['stock']['end']
        profile=fetch(db,'demo');period=dates(day,'weekday')
        def load(m):
            db.execute("update facts set doc=json_set(doc,'$.duration',?) where kind='live' and day=? and json_extract(doc,'$.sku')='W01'",(m,day))
            return derive(db,'demo',period,profile)
        for m,expected in [(40,'时长冲突'),(None,'待核验'),(0,'时长冲突'),(85,'时长可容纳'),(180,'时长可容纳')]:
            ctx=load(m)
            i=next(t for t in ctx['issues'] if t['key']=='stock')
            print(m,i['confidence'])
            assert i['confidence']==expected
            if m==40:
                assert '40' in i['proof'] and '85' in i['proof']
                assert '冲突' in ask(db,'demo',period,profile,'W01 直播是否缺货',model=False)['answer']
                assert '冲突' in report(ctx)['summary']
                assert measured(i,ctx['cur']) is None
        db.execute("delete from facts where kind='live' and day=? and json_extract(doc,'$.sku')='W01'",(day,))
        assert load(0)['issues'][0]['confidence']=='待核验'
        print('stock evidence passed')
