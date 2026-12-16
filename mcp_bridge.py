"""Only the fixed local, read-only advertising tools are callable from the web UI."""
import asyncio
import json
import sys
import threading
from pathlib import Path

_slots = threading.BoundedSemaphore(2)


async def read(shop, db_path, name, args):
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client
    server = StdioServerParameters(
        command=sys.executable, args=[str(Path(__file__).with_name('shop_mcp.py').resolve())],
        env={'SHOP_BIND_ID':shop, 'SHOP_STATE':str(db_path.resolve().parent), 'SHOP_NO_MODEL':'1'}
    )
    async with stdio_client(server) as streams:
        async with ClientSession(*streams) as client:
            await client.initialize()
            result = await client.call_tool(name, args)
            if result.isError:
                return {'error':'无法读取该计划，请重新选择店铺和日期。'}
            return json.loads(result.content[0].text)


def ad_query(shop, db_path, request):
    op = request.get('op')
    if op == 'mcp_plans':
        tool, args = 'ad_plan_index', {}
    elif op == 'mcp_pair':
        tool = 'ad_plan_pair'
        args = {k:request[k] for k in ('sku','plan_id','previous','current')}
        if not all(isinstance(v,str) and 0<len(v)<=160 for v in args.values()):
            raise ValueError('请检查商品、计划和日期。')
    else:
        raise ValueError('不支持的查询。')
    if not _slots.acquire(blocking=False):
        raise ValueError('正在读取其他报表，请稍后再试。')
    try:
        data=asyncio.run(asyncio.wait_for(read(shop, db_path, tool, args), timeout=18))
    except ImportError:
        raise ValueError('当前 Python 环境尚未安装 MCP。请安装 mcp 后重启，或使用 CSV。') from None
    except Exception:
        raise ValueError('本机 MCP 未响应，请检查本机依赖或改用报表导入。') from None
    finally:
        _slots.release()
    if 'error' in data:
        raise ValueError(data['error'])
    return data
