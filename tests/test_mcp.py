import asyncio,os,sys,json,tempfile
from pathlib import Path
from mcp import ClientSession,StdioServerParameters
from mcp.client.stdio import stdio_client
async def test(state):
    p=Path(__file__).resolve().parents[1]
    async with stdio_client(StdioServerParameters(command=sys.executable,args=[str(p/'shop_mcp.py')],env={'SHOP_BIND_ID':'demo','SHOP_STATE':state,'SHOP_NO_MODEL':'1'})) as streams:
        async with ClientSession(*streams) as c:
            await c.initialize()
            ts=await c.list_tools()
            assert len(ts.tools)==5 and all('shop' not in t.inputSchema['properties'] for t in ts.tools)
            info=await c.call_tool('coverage_by_source',{})
            end=json.loads(info.content[0].text)['store']['end']
            r=await c.call_tool('review_period',{'end':end})
            assert not r.isError and len(json.loads(r.content[0].text)['plans'])==5
            q=await c.call_tool('investigate',{'question':'直播缺货了吗','end':end})
            assert '85' in json.loads(q.content[0].text)['answer']
            index=await c.call_tool('ad_plan_index',{})
            plan=json.loads(index.content[0].text)['plans'][0]
            pair=await c.call_tool('ad_plan_pair',dict(sku=plan['sku'],plan_id=plan['plan_id'],previous=plan['dates'][-1],current=plan['dates'][0]))
            assert len(json.loads(pair.content[0].text)['rows'])==2
            print('MCP stdio · 5 read tools passed')
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as state:
        os.environ['SHOP_STATE']=state
        sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
        from data_store import init
        init()
        asyncio.run(test(state))
