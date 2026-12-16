"""Run the real MCP subprocess with an isolated, two-store ledger."""
import os, sys, tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
with tempfile.TemporaryDirectory() as state:
    os.environ['SHOP_STATE']=state
    from server import *
    init()
    with contextlib.closing(connect()) as db:
        def query(op,shop='demo',**kwargs):
            return handle_api(db,dict(op=op,shop=shop,**kwargs))
        assert query('mcp_sources')['available']
        plans=query('mcp_plans')['plans']
        assert len(plans)==5
        a=next(t for t in plans if t['plan_id']=='A')
        other=create(db,'空白测试');db.commit()
        assert not query('mcp_plans',other)['plans']
        key=dict(sku=a['sku'],plan_id='A',previous=a['dates'][7],current=a['dates'][0])
        pair=query('mcp_pair',**key)['rows']
        assert len(pair)==2 and all(u['status']=='complete' for u in pair)
        try:query('mcp_pair',other,**key)
        except ValueError:pass
        else:raise AssertionError('shop boundary failed')
        db.execute("update facts set doc=json_set(doc,'$.attribution_status','pending') where kind='ads' and day=?",(key['current'],))
        db.commit()
        row=query('mcp_pair',**key)['rows'][1]
        assert row['status']=='pending' and row['paid_revenue'] is None and row['paid_orders'] is None
        print('MCP plan pair, no cross-store fallback and pending payment masking passed')
