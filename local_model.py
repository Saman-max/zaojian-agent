"""On-device MLX routing. Only tool identifiers can leave the model boundary."""
import os,threading,math,re,concurrent.futures
from pathlib import Path
os.environ['HF_HUB_OFFLINE']='1'
os.environ['TOKENIZERS_PARALLELISM']='false'
ROOT=Path(__file__).resolve().parent/'.local-model'
POOL=concurrent.futures.ThreadPoolExecutor(max_workers=1)
MODEL=None
INDEX=None
NAMES=['overview','product','ads','live','stock','market','care','history','action','compare']
LABELS=['销售额和经营概况','商品销量排名、哪个商品下滑','投产比、广告成本、点击出价','直播场次、主播、观看停留','缺货、库存、补货、活动券','天气、淡旺季、行业与竞品价格','退货、投诉、破损、评价和物流','新建广告计划、往期记录及历史案例','今天最优先该做哪件事','直播和投放联合对比']
def infer(q):
    global MODEL
    if MODEL is None:
        from mlx_lm import load
        MODEL=load(str(ROOT))
    import mlx.core as mx
    model,tok=MODEL
    # Tool selection by nearest exemplars in the local Qwen hidden space.
    # Numeric conclusions never come from free text generation.
    global INDEX
    import numpy as np
    def embed(text):
        tokens=tok.encode(text,add_special_tokens=False)[:160]
        h=model.model(mx.array([tokens]))[0].astype(mx.float32)
        z=mx.mean(h,axis=0)
        return np.array(z.tolist(),dtype='float32')
    if INDEX is None:
        prompts=[
          ['总的经营情况怎么样','帮我看下销售总额和利润','为什么生意变差了','今天的日报'],
          ['产品里哪一款销售额最低','哪种单品卖得差','商品销量变动排行','爆款下滑谁的影响最大'],
          ['花费越来越高投放效果差','广告费花了多少','广告转化如何','为什么买流量贵了'],
          ['直播间没什么人了','直播时观看时长是多少','主播表现怎么样','这场直播卖了多少'],
          ['仓库会不会断货','还剩多少件商品','存货够不够','可售量能卖多久'],
          ['对比同行价格','别家卖得比我贵吗','竞争对手促销了没','行情转凉了吗'],
          ['客户说收到的东西坏了','物流配送损坏了','退单比例有变化吗','买家投诉原因'],
          ['新广告怎么找历史基准','找相似的推广计划','查看过去的广告表现','以前怎么处理的'],
          ['哪件事要赶紧处理','请告诉我最重要的问题','接下来应该干嘛','安排今天的工作'],
          ['直播间和付费推广哪个更差','是主播还是投手导致的','比较直播和广告','直播与投流分别有多少成交']]
        samples=[(i,t) for i,terms in enumerate(prompts) for t in terms+[LABELS[i]]]
        vecs=np.stack([embed(t) for i,t in samples])
        center=vecs.mean(axis=0);vecs-=center
        INDEX=(vecs/np.maximum(np.linalg.norm(vecs,axis=1,keepdims=True),1e-6),center,[i for i,t in samples])
    vecs,center,indices=INDEX
    z=embed(q)-center
    similarities=vecs@z/max(np.linalg.norm(z),1e-6)
    return NAMES[indices[int(np.argmax(similarities))]]
def suggest(q):
    if os.environ.get('SHOP_NO_MODEL') or not (ROOT/'model.safetensors').exists():return None
    try:return POOL.submit(infer,q).result(20)
    except Exception as e:
        print('MLX unavailable',type(e).__name__,str(e)[:120],flush=True);return None
if __name__=='__main__':print(suggest('主推款昨天还有货吗'))
