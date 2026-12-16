# 早检 · 电商经营 Agent

**全店成交涨了 5.6%，广告投产却跌了 24.6%。早会上，今天先查什么？**

[打开交互演示](https://saman-max.github.io/qianchuan-agent/#try) · [下载完整源码](https://github.com/Saman-max/zaojian-agent/archive/refs/heads/main.zip) · [运行与验证](#本地运行)

早检帮助抖店运营把经营数据整理成一份能分工的早会简报。先看最值得处理的问题，再按需展开依据，最后把行动、负责人和复查项交给同事。

[![早检首页，成交涨了，投产怎么跌了](docs/cover.png)](https://saman-max.github.io/qianchuan-agent/#try)

**想试用？** 点上方链接进入公开演示。**想看完整工作台？** 下载源码，解压后在项目根目录执行 `python3 server.py --open`。建议使用 Python 3.12，基础功能只需标准库，首次启动自动创建模拟店铺。

## 两次早会，不同的第一步

在演示里点「开始早检」，再点「生成早会简报」。关闭简报，保持缺货记录为 **85 分钟**，把开播时长从 **180 分钟**改成 **40 分钟**，再生成一次。

| 开播 180 分钟 | 开播 40 分钟，且广告成交待回填 |
| :--- | :--- |
| <img src="docs/brief.png" width="310" alt="简报先核对白啤库存，并提示缺货影响仍需核实"> | <img src="docs/conflict.png" width="310" alt="两张表相差 45 分钟，简报改为先核对场次，投产显示待回填"> |
| 时间上可能重叠。核对讲解时段、可售量与分时订单，暂不能认定缺货造成成交下降。 | 缺货重叠时长超过开播时长。先查场次、日期和商品编号。将广告成交另切至「回填中」，投产也会暂停计算。 |

早会只复制结论、核心数字和行动。竞品价格、类目走势等依据可以展开后单独复制，待办需人工确认。

## 投产比减半，先查哪一步？

[打开投放诊断](https://saman-max.github.io/qianchuan-agent/diagnose.html) · [查看诊断逻辑](showcase/inspect.js)

![点击成本翻倍，点击转化率与客单价保持不变](docs/diagnose.png)

切换前三个案例，同样从 3.00 降到 1.50，主要变化分别出现在点击成本、转化率和客单价。第四个案例会暂停投产计算，先检查成交回填。图表显示能从数据算出的变化，下一步提示仍需查证的业务原因。

## 为什么从早会开始

一位有啤酒品牌抖店运营经验的受访者提到，上班后要依次核对店铺、直播和广告数据，最费时间的是整理数据。受访者优先看投产，也关心成交。全店与广告的统计范围不同，因此不能把全店增长直接理解为广告更有效。

基于这次访谈，原型把数据核对放在归因之前。演示中的品牌、商品、金额和异常情景均为模拟，尚未验证真实商家的节省时间或经营收益。

## 本地运行

### 完整工作台

```sh
git clone https://github.com/Saman-max/zaojian-agent.git
cd zaojian-agent
python3 server.py --open
```

访问 `http://127.0.0.1:8766/`。在「经营晨报」打开白啤的「查依据」，确认行动后进入「行动跟踪」。也可新建练习店，导入 [六张模拟报表](样例/01_初次导入)，将日期选为 2026-12-15，建立缺货待办后导入 [次日库存](样例/02_次日补录)，查看系统复查结果。完成状态由人确认。按 Ctrl+C 停止。

| 模块 | 实现 |
| --- | --- |
| 报表与历史 | [导入与存储](data_store.py) 处理字段映射、按店铺保存数据及历史查询 |
| 经营诊断 | [计算与对比](analysis_core.py) 以及 [排查与优先级](operations.py) 处理周期、可比计划、库存和回填 |
| 交互与复查 | [本机服务](server.py) 与 [工作台](dashboard.js) 支持追问、早会简报、手动确认行动和补录复查 |
| 可选的模型和工具 | [本机模型](local_model.py) 辅助选择工具，[MCP](shop_mcp.py) 提供五个只读查询，数值由代码计算 |

运行中生成的 SQLite 数据保存在 `.local-data/`。仅供单机使用，不提供多人权限管理或数据库加密。请使用脱敏的汇总报表。Excel 读取需安装 `openpyxl`。可选的 MLX 模型路线面向 Apple Silicon，运行方式和数据字段详见 [使用说明](使用说明.txt)。仓库不包含模型权重、用户账本或登录凭据。

<a id="local-mcp"></a>

### 本机 MCP 接入

临时比较两天的投放时，直接打开[分析我的数据](https://saman-max.github.io/qianchuan-agent/diagnose.html#data)。可以拖入模板 CSV、从 Excel 或飞书粘贴两行，或手动填写。粘贴顺序为日期、曝光、点击、消耗、订单数、成交额。请核对成交口径、回填状态，再确认生成诊断。公开版在浏览器内计算，不读取本机账本。点击示例中的[核对流量成本](https://saman-max.github.io/qianchuan-agent/diagnose.html#cost/traffic)可以查看两期明细。

反复分析同一家店时，使用本机工作台保存报表。请在仓库根目录用 Python 3.12 运行以下命令。已启动旧服务时先停止旧服务。

```sh
python3 -m venv .local-env
source .local-env/bin/activate
python -m pip install 'mcp>=1.30,<2'
python server.py --open
```

1. 先用模拟店试跑。使用自己的报表时，在工作台新建店铺并导入脱敏广告日汇总。
2. 打开[本机投放诊断](http://127.0.0.1:8766/showcase/diagnose.html#data)，选择「本机店铺」、商品与计划。默认比较最新记录和上周同日，缺少上周同日时会注明改用最近两个有记录的日期。
3. 点击「读取这两天」，核对预览后生成诊断。缺少成交回填时，只比较已确认的指标。点击原因查看计算依据。外部链接只打开官方入口，登录后需自行选择账号和报表。

[本机桥接服务](mcp_bridge.py)通过 stdio 启动 [MCP 服务](shop_mcp.py)，每次读取限定一家店。网页只调用 `ad_plan_index` 和 `ad_plan_pair`，其余三个工具供本机客户端查询数据覆盖范围、经营周期及问题。无须另启 MCP 进程或配置模型。数据来自本机已导入的报表，尚未通过平台授权同步千川。仅在可信单用户电脑运行，任何能使用该工作台的人都能在界面中选择店铺。

在同一 Python 环境执行 `python tests/test_mcp.py` 和 `python tests/test_mcp_bridge.py` 验证五个工具、店铺隔离和回填保护。已安装 Playwright 与 Chromium 后，可执行 `PYTHON=python node tests/sources.mjs` 验证浏览器到 MCP 的完整流程，测试使用临时数据库和 8772 端口。

### 静态交互演示

只想看公开网页时，执行以下命令。无需启动完整工作台。

```sh
python3 -m http.server 8080 --bind 127.0.0.1 --directory showcase
```

在运行命令的电脑上访问 `http://127.0.0.1:8080/`，按 Ctrl+C 停止。也可以直接打开 `showcase/index.html`。若浏览器不允许自动复制，页面会提供可手动复制的文本。

| 入口 | 可以验证什么 |
| --- | --- |
| [早检](showcase/index.html) | 改变时长、库存、回填状态、类目和竞品价格，观察优先事项变化 |
| [调查案例](showcase/cases.html) | 查看首投、退款、缺货等模拟案例的取数与判断过程 |
| [投放试算](showcase/diagnose.html) | 在浏览器内按广告归因或全域口径试算，附 [广告样例](showcase/ads.csv) 和 [全域样例](showcase/overall.csv) |

## 验证方式

在仓库根目录复跑核心检查。使用 Python 3.12 和 Node.js 22 或以上，无需下载模型或安装 npm 依赖。

```sh
python3 evaluate.py
python3 tests/check_stock.py
python3 tests/sample_flow.py
npm test
```

- 经营回归集有 139 个手写检查。执行后会更新 [评测记录](eval.json)。
- 库存核验覆盖直播时长缺失、0、40、85 和 180 分钟。
- 样表回放在临时数据库中验证首次导入、次日补录、成交回填和待办复查。
- 经典投放工具有 49 项 Node.js 测试。

单独验证线上演示逻辑时，执行下面的命令。

```sh
node tests/showcase.cjs
```

[测试脚本](tests/showcase.cjs) 遍历 6 个条件的 324 种组合，检查冲突拦截、待回填处理、简报与行动的一致性，并覆盖两份 CSV 示例。这是规则回归测试，不能用于估计真实场景的诊断准确率。

线上演示在浏览器内计算。它不会登录商家后台、自动调预算或向同事发消息。


<details>
<summary>可选的浏览器回归测试</summary>

以下命令适用于 macOS 或 Linux，需在项目根目录执行。浏览器测试使用独立的 Chromium。将 `CHROME_CHANNEL` 设为 `chrome` 时可使用本机 Chrome。

```sh
python3 -m venv .venv
source .venv/bin/activate
python3 -m pip install openpyxl
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/flow.mjs
node tests/cover.mjs
node tests/diagnose.mjs
```

`flow.mjs` 使用独立的临时数据库和本地 8771 端口。若已在 8766 端口启动工作台，还可运行 `node tests/brief.mjs` 核验简报，截图写入 `test-results/`。

</details>
