"""Optional read-only local MCP stdio endpoint, fixed to one explicitly configured workspace."""
from mcp.server.fastmcp import FastMCP
from operations import *
SHOP=os.environ.get('SHOP_BIND_ID','demo')
mcp=FastMCP('经营助手 · 本店只读')
@contextlib.contextmanager
def reader():
    with contextlib.closing(sqlite3.connect(DB.resolve().as_uri()+'?mode=ro',uri=True)) as db:
        db.row_factory=sqlite3.Row
        db.execute('PRAGMA query_only=ON')
        fetch(db,SHOP)
        yield db
@mcp.tool()
def coverage_by_source()->dict:
    """本店按数据来源查询已有日期范围与明细数量。"""
    with reader() as db:return catalog(db,SHOP)
@mcp.tool()
def review_period(end:str,mode:str='weekday')->dict:
    """按日期比较本店指标。mode 可选 weekday、day、7、14、30、90、week、month、monthY、quarter、quarterY、year。"""
    with reader() as db:
        ctx=derive(db,SHOP,dates(iso(end),mode),fetch(db,SHOP))
        return {k:ctx[k] for k in ('period','x','y','gaps','warn','issues','split','plans')}
@mcp.tool()
def investigate(end:str,question:str)->dict:
    """仅在已绑定的本地店铺，按所选日期追查经营问题。不能写入、调价或投放。"""
    with reader() as db:
        return ask(db,SHOP,question_period(question,dates(iso(end),'weekday')),fetch(db,SHOP),question[:240],model=False)
@mcp.tool()
def ad_plan_index()->dict:
    """List plan and SKU pairs with coverage dates for the bound shop only."""
    with reader() as db:
        data = db.execute("""select json_extract(doc,'$.sku'),json_extract(doc,'$.plan_id'),
            json_extract(doc,'$.plan_name'),day from facts
            where shop=? and kind='ads' order by day desc,item""",(SHOP,))
        plans={}
        for sku,pid,name,day in data:
            entry=plans.setdefault((sku,pid),dict(sku=sku,plan_id=pid,name=name or pid,dates=[]))
            if not entry['dates'] or entry['dates'][-1]!=day:
                entry['dates'].append(day)
        return {'plans':list(plans.values())}

@mcp.tool()
def ad_plan_pair(sku:str,plan_id:str,previous:str,current:str)->dict:
    """Read two complete daily advertising rows, masking unconfirmed payments."""
    if iso(previous)!=previous or iso(current)!=current or previous>=current:
        return {'error':'上期必须早于本期。'}
    rows=[]
    with reader() as db:
        db.execute('begin')
        for day in (previous,current):
            records=db.execute("""select doc from facts where shop=? and kind='ads' and day=?
               and json_extract(doc,'$.sku')=? and json_extract(doc,'$.plan_id')=? limit 2""",
               (SHOP,day,sku,plan_id)).fetchall()
            if len(records)!=1:
                return {'error':'所选日期没有唯一的同商品、同计划记录。请换一个有数据的日期。'}
            r=json.loads(records[0][0])
            ready=r.get('attribution_status')=='complete' and all(r.get(k) is not None for k in ('paid_orders','paid_revenue'))
            rows.append(dict(date=day,impressions=r['impressions'],clicks=r['clicks'],spend=r['spend'],
                paid_orders=r['paid_orders'] if ready else None,paid_revenue=r['paid_revenue'] if ready else None,
                status='complete' if ready else 'pending' if r.get('attribution_status')=='pending' else 'unknown'))
    return {'rows':rows}

if __name__=='__main__':mcp.run(transport='stdio')
