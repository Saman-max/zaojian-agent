"""Start a per-login macOS job. No system installation or login item."""
import os, sys, plistlib, subprocess, time, socket
from pathlib import Path
from urllib.request import build_opener, ProxyHandler
ROOT = Path(__file__).resolve().parent
URL = 'http://127.0.0.1:8766/'
DATA = ROOT / '.local-data'
LOG = DATA / 'service.log'
LABEL = 'local.zaojian.shop-assistant'
DOMAIN = 'gui/' + str(os.getuid())
JOB = DOMAIN + '/' + LABEL
OPENER = build_opener(ProxyHandler({}))

def launch(*args):
    return subprocess.run(['/bin/launchctl',*args],capture_output=True,text=True)

def check():
    try:
        with OPENER.open(URL,timeout=2) as resp:
            return resp.status == 200 and '经营助手 · 电商工作台' in resp.read(4096).decode('utf-8','replace')
    except Exception:
        return False

def stop():
    if launch('print',JOB).returncode == 0:
        r = launch('bootout',JOB)
        if r.returncode and launch('print',JOB).returncode == 0:
            raise SystemExit(r.stderr)
        for _ in range(30):
            if not check():break
            time.sleep(.15)
    if check():raise SystemExit('仍有其他方式启动的助手实例，请在原启动窗口停止。')
    print('本地经营助手已停止，数据保留。')

def start():
    if check():return
    with socket.socket() as sock:
        if sock.connect_ex(('127.0.0.1',8766)) == 0:
            raise SystemExit('8766 正被其他程序使用或服务未响应，未关闭其他程序。')
    os.umask(0o077)
    DATA.mkdir(mode=0o700,exist_ok=True)
    spec = DATA / (LABEL+'.plist')
    props = dict(Label=LABEL, ProgramArguments=[sys.executable,'-u',str(ROOT/'server.py')],
                 WorkingDirectory=str(ROOT),RunAtLoad=True,StandardErrorPath=str(LOG),
                 StandardOutPath=str(LOG),EnvironmentVariables={'HOME':str(Path.home()),'PATH':'/usr/bin:/bin:/usr/sbin:/sbin'})
    if launch('print',JOB).returncode == 0:
        result = launch('kickstart',JOB)
    else:
        spec.write_bytes(plistlib.dumps(props))
        result = launch('bootstrap',DOMAIN,str(spec))
    if result.returncode:
        raise SystemExit('本地服务启动失败 '+result.stderr)
    for _ in range(150):
        if check():return
        time.sleep(.2)
    raise SystemExit('未能验证经营助手，详见 '+str(LOG))

if __name__=='__main__':
    if '--stop' in sys.argv:stop()
    else:
        start()
        print('经营助手已就绪 '+URL)
        if '--no-open' not in sys.argv:subprocess.run(['/usr/bin/open',URL],check=True)
