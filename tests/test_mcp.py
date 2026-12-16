import asyncio,os,sys,json
from pathlib import Path
from mcp import ClientSession,StdioServerParameters
from mcp.client.stdio import stdio_client
async def test():
    p=Path(__file__).resolve().parents[1]
    async with stdio_client(StdioServerParameters(command=sys.executable,args=[str(p/'shop_mcp.py')],env={'SHOP_BIND_ID':'demo'})) as streams:
        async with ClientSession(*streams) as c:
            await c.initialize()
            ts=await c.list_tools()
            assert len(ts.tools)==3 and all('shop' not in t.inputSchema['properties'] for t in ts.tools)
            info=await c.call_tool('coverage_by_source',{})
            end=json.loads(info.content[0].text)['store']['end']
            r=await c.call_tool('review_period',{'end':end})
            assert not r.isError and len(json.loads(r.content[0].text)['plans'])==5
            q=await c.call_tool('investigate',{'question':'直播缺货了吗','end':end})
            assert '85' in json.loads(q.content[0].text)['answer']
            print('MCP stdio · 3 read tools passed')
asyncio.run(test())
