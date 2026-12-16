"""Download only the pinned public model assets. Never reads business data."""
from pathlib import Path
import subprocess,hashlib,json
def download():
    base=Path(__file__).resolve().parent/'.local-model'
    base.mkdir(exist_ok=True)
    sha='a5339a4131f135d0fdc6a5c8b5bbed2753bbe0f3'
    url='https://huggingface.co/mlx-community/Qwen2.5-0.5B-Instruct-4bit/resolve/'+sha+'/'
    for name in ['config.json','tokenizer_config.json','special_tokens_map.json','tokenizer.json','model.safetensors.index.json','model.safetensors']:
        if (base/name).exists():continue
        print(name,flush=True)
        tmp=base/(name+'.part')
        subprocess.run(['curl','-fsSL','--retry','2','--connect-timeout','15','--max-time','360',url+name,'-o',str(tmp)],check=True)
        if name.endswith('.json'):json.loads(tmp.read_text())
        else:assert tmp.stat().st_size>200000000
        tmp.replace(base/name)
if __name__=='__main__':download()
