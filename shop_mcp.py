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
if __name__=='__main__':mcp.run(transport='stdio')
