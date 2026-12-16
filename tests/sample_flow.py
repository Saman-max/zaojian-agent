"""Run packaged sample handoff end-to-end in a fresh database."""
import sys,tempfile,os,contextlib
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
with tempfile.TemporaryDirectory() as tmp:
    os.environ['SHOP_STATE']=tmp
    from server import *
    out=BASE/'样例'
    init()
    with contextlib.closing(connect()) as db,db:
        sh=create(db,'样板店')
        def call(op,**v):return handle_api(db,dict(op=op,shop=sh,end='2026-12-15',mode='weekday',**v))
        def upload(fs):
            files=[dict(name=file.name,data=base64.b64encode(file.read_bytes()).decode()) for file in fs]
            assert files
            prev=call('preview',files=files)
            assert all('error' not in i for i in prev)
            return call('import',files=files,confirmed=True,replace=True)
        first=upload(sorted((out/'01_初次导入').glob('*.csv')))
        assert len(call('state')['catalog'])==6
        def start(key):return call('task',key=key,action='核对',owner='本人',due='2026-12-16')
        start('stock')
        second=upload((out/'02_次日补录').glob('*.csv'))
        assert second['reviewed']==1 and '改善' in tasks(db,sh)[0]['review']
        f,g=sorted((out/'03_成交回填').glob('*.csv'))
        upload([f]);assert call('report')['x']['roas'] is None
        start('pending');r=upload([g])
        assert r['reviewed']==1 and '清零' in tasks(db,sh)[0]['review']
        assert call('report')['x']['roas']>0
        print('模拟文件验证通过，首次导入',first['rows'],'行，库存、回填自动复查均通过')
