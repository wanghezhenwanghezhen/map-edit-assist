# Map Edit Assist · 地图编辑辅助

把建筑制作清单编成可复核的地块、白模和分析图。命令行和 stdio MCP 调用同一内核。每份离线预览都包含项目数据、几何、交互代码和可下载的 GLB。内置示例「青汀街区」含 8 个虚构地块，以米为单位。

## 安装并出图

需要 **Node.js 22.13 或更高**。在独立仓库根目录或综合库的 `tools/map-edit-assist` 中运行：

```sh
npm ci
npm test
node bin/cli.js run --input examples/quay.json --job quay-job --mode rules
node bin/cli.js export --job quay-job --out quay-export
```

打开 `quay-export/preview/preview.html`。在右栏输入「水尺院」，可在平面与旋转白模之间切换，查看三栋构件及其高程。选择空间联通，可查看登记入口和沿路路径。清空筛选恢复全图。四张 PNG 及对应的 `result.json` 位于 `quay-export/analyze/` 的四个子目录。导出清单 `manifest.json` 提供 SHA-256、计算版本、审核状态和历史记录。

如需从任意工作目录启动，在已经检出的工具目录执行 `npm install -g .`，或用 `npm install -g ./map-edit-assist-1.0.1.tgz` 安装发行文件。之后运行：

```sh
map-edit-assist example --out quay.json
map-edit-assist run --input quay.json --job quay-job --mode rules
map-edit-assist export --job quay-job --out quay-export
```

## 阶段与审核

| 阶段 | 可检查的产物 |
| --- | --- |
| classify | 每块的原始值、大类、空间构成、主辅设计取向、planningAction、缺项 |
| research | 按构件组织的事实、单位、出处、时间、冲突及待补字段 |
| inventory | 逐地块制作单，含宿主、成员、角色、几何、用途、入口和检查项 |
| massing | 同源场景 JSON、逐块构件索引、Y 向上的 GLB |
| preview | 离线 HTML、相机状态及固定机位 PNG |
| analyze | 四项可分别导出和决定的 PNG、关系表、可见集合和复算参数 |

首次调用默认手审。查看阶段汇总和实际产物后，把当前 `groups.<阶段>.artifactHash` 代入 `--hash`。审核人和理由由调用者提供。

```sh
map-edit-assist run --input quay.json --job manual-job
map-edit-assist status --job manual-job --stage classify
map-edit-assist review --job manual-job --revision design-01 --stage classify --hash HASH --decision approve --actor-type human --evidence observations.json --reviewer designer --reason "已核对当前分类表"
map-edit-assist run --input quay.json --job manual-job
```

可用决定为 `approve`、`revise`、`defer`。也可使用 `--id N3` 和对应 `items[].artifactHash` 对一个地块写决定。单项分析阶段名例如 `analyze/occlusion`。使用 `status --history` 查看审核身份、时间、依据和产物版本。手审暂停时可先 `export --stage massing` 打开 GLB。再次运行相同请求从已审核阶段继续。

三种模式使用相同产物。**manual** 等待人审。**ai_managed** 停在 `awaiting_agent_review`，等待调用方的 Codex 或平台 Agent 检查产物并提交决定。**rules** 由字段和几何规则自检后自动续跑。三者分别记录 human、agent、rule。各阶段可覆盖默认值，托管运行无需内置模型账号。部分资料缺失会标为 partial。

### Agent 审核通道

1. 用 `run --mode ai_managed` 生成当前阶段，`status --stage classify` 返回审核角色、组哈希、逐块哈希、检查项与真实文件引用。
2. 用 `inspect --job JOB --stage classify --hash FILE_SHA` 查看 JSON 行。可用 field、offset、limit 分页。MCP inspect 还可以返回 PNG 图像和 GLB 节点摘要。查看页面可打开当前离线 HTML。
3. 写入 observations.json，例如 `[{"artifactSha256":"实际文件的 SHA-256","finding":"逐块核对的具体结论"}]`。传文件哈希给 inspect 和 evidence，传组哈希（或单块哈希）给 review。每个证据文件必须属于这次审核的当前产物。
4. 调用 `review --job JOB --stage classify --revision REV --hash GROUP_SHA --actor-type agent --reviewer "Agent 名称" --decision approve --reason "判断依据" --evidence observations.json`。MCP 的 evidence 直接传 JSON 数组。再次 run 推进下一阶段。四张分析图分别决定。
5. 登记为 requiresHuman 的事项、明确请求物件同构原型，以及已证实值冲突会要求 human。托管 MCP 只能提交 agent 身份。强制人审用交互终端输入当前哈希末八位确认，或由人审平台签发离线 Ed25519 回执。同一组含不同角色时使用逐地块 ID。操作者应保护本地 job 文件及人审通道。

启用签名时，在新项目的 review.trustedHumanKeys 中填入“审核人名称 → Ed25519 公钥 PEM”映射。该映射在 job 首次运行时固定。人审平台对 UTF-8 紧凑 JSON 签名，所有对象键递归升序，数组顺序保持原样。载荷包含 jobId、revision、stage、id（整组为 null）、hash、decision、reviewer、reason、evidence。用 CLI 的 `--signature BASE64` 提交签名；私钥由人审平台自行保管。

在输入 JSON 中可以覆盖各阶段的模式：

```json
{"review":{"default":"ai_managed","stageOverrides":{"research":"manual","analyze/occlusion":"manual"}}}
```

## 编写输入

用 `examples/quay.json` 作为带几何的模板，`examples/names-only.json` 演示清单缺少坐标时的结果。

| 字段 | 口径 |
| --- | --- |
| mapId / revision / profileVersion | 项目身份、输入修订、规则版本。地块使用稳定的 id 连接制作单、白模和关系表 |
| units | horizontal 与 vertical 分别为 m 或 U。不同坐标单位须提供正的 verticalToHorizontal，使投影共用水平坐标尺度 |
| profile | defaults、byUse 和 aliases 可指定三轴默认标签、按用途分类及别名；逐块显式分类优先。原值保存在 raw |
| parcels | 至少有 id 与 name。rect 用向东 x、向南 y、宽、深表示轴对齐矩形。重复名称用不同 id 区分 |
| classification | category、space、design、aux 数组。未判定的主标签写 unknown 并列入缺口 |
| planningAction | building 建筑、resolve_use 核用途、landscape 场地或 reserve 留白。reserve 跳过建筑体量 |
| entrance / entryHint | 前者登记门点，后者给出入口构件参考点。无法接入共边马路的地块单列。可用 entranceSource 保存源推定说明 |
| members | id、name、group、role、material 等。独立栋使用独立 group，附属体使用宿主的 group。role 可为 building、terrain、ground、water、site 或 embedded |
| 几何 | 使用 `rect + height`（高度用竖向单位），或 `heightM` 与显式曲线。primitive 可用 box 或 cylinder。精确几何用 rings，逐环写绝对 [x,y,z] 顶点。各环对应顶点数一致，面按三角扇剖分，凹平面先拆分 |
| roads / sites | roads 为可通行的矩形道路段，正长度共边连通。立交需按实际连接关系拆成单层规划输入。步行场地和独立景物可以放入 sites |
| facts / needs | 逐事实的 field、value、status，加 unit、source、url、part、observedAt。status 有 confirmed、design、inferred、unknown；needs 列待补字段 |
| productionMembers / arrangement / acceptance | 可保留制作成员、相邻或排布说明和验收要求。制作单另可填写 host、neighbors、checks、priority、publicUse、landscape |

测得的米值保存在 `heightM` 或带 `unit:"m"` 的事实中。游戏竖向坐标使用所选 `height` 或 `units.heightCurve` 分段插值，例如 `[[0,0],[12,3],[30,5]]`。缺曲线或超范围则报告缺项。同一个 GLB 的数值尺度记在 glTF `extras.units` 中。游戏白模在查看器中应按项目的 U 解释。

### 按需取证

工具先复用地块已有事实。仍有缺口时，按地块读取 `providers` 列表，例如 `[{"file":"field-notes.json","fields":["height"]}]`。文件路径相对输入文件。提供方的格式示例：

```json
{"parcelId":"N1","observedAt":"2026-11-01","facts":[{"field":"height","part":"shop","value":6,"unit":"m","status":"confirmed","source":"fictional sample survey"}]}
```

第三方脚本或研究 Agent 可以写入此格式。联网需显式传 `--online`。使用 `{"url":"https://…","fields":["height"]}` 可读取相同结构的 HTTPS JSON；对实际网页可另指定 `field, quote, value, unit, part`，工具核对正文片段，保存抓取时间及文档哈希，建议值进入推定状态。取证范围由输入的来源决定。需刷新已固定的资料时加 `--refresh-evidence`。网络失败、对象 ID 不符或引文缺失会在 `evidence` 回执中显示。多个已证实的不同值或单位进入人工审核。

### 分析与预览

| 分析 | 算法和复核入口 |
| --- | --- |
| roofElevation | 同栋取实际最高屋面；全图 Delaunay 网固定；可见高点按 XY 距离连最小生成树，箭头指向较高端。重复 XY 保留较高者，共线时退为折线 |
| streetConnectivity | 门点沿临街边投向道路中线，经正长度共边路口做最短路，在每种建筑大类的可达分量内连树。可切换所选地块与沿路最近三种不同功能。等长路可有多个最优解 |
| functionalZones | 用途、风貌或组合属性相同且有正长度共边的地块归片，角接分开。筛选后重新计算片数。点击图例可聚焦属性 |
| occlusion | 逐栋三角面作正交投影并比较采样深度。输出前后栋、成员、遮挡比例和道路片段。参与 15%、道路 30%、遮一栋 45%、遮多栋 60%、后栋被挡至少 90% 用 75% 对比色。默认每水平单位 3 个样点，超过 1024 像素长边时降低采样率并写入 sampling.rate |

预览支持按 ID、编号、名称、构件检索，三轴多选、批量显隐、图例选取、轴向剖面和相机恢复。平面定位与白模共用选区。白模按方向键调整角度，拖动旋转，Shift 拖动平移。界面可直接保存当前 PNG、视图 JSON、关系 JSON、GLB 和制作单。服务端 PNG 使用固定版本的 resvg 和系统字体。不同机器的字体可能改变文字像素。

### 局部返修和重新计算

- 改动输入时递增 revision。使用 `run --expected-revision design-01` 提交基线更新；同一修订号下改数据会被拒绝。每个地块按阶段内容、规则、上游产物和内核源码摘要复用已有决定。汇总页、白模和分析文件同时包含多地块时，受影响的页面或图会生成新版本。
- `--until inventory` 可在指定阶段停止。对固定的一组地块可用 `--parcels N1,N3` 和单独的 job 目录。全图屋顶参照需保留完整项目，使用 `--view` 文件内的 visible 过滤。
- 选择 `--analyses functionalZones` 可只计算一项。可用 `run --view saved-view.json` 复用网页导出的视角及显隐。关系表保存实际视图参数；未变的内容可复用原计算修订，导出清单同时记录当前修订和 computedRevision。
- SQLite 事务串行更新本地状态，产物按内容哈希寻址。导出写到新目录；相同内容可安全重试。把整个 job 目录交给同事可继续审核与恢复。

## Codex、脚本与 MCP

安装后可将以下条目加入支持 stdio MCP 的宿主配置。Windows 上用 `node` 和实际安装的 `bin/mcp.js` 路径也可启动。

```json
{"mcpServers":{"map-edit-assist":{"command":"map-edit-assist-mcp","args":[]}}}
```

MCP 暴露 run、status、inspect、review、export。参数与 CLI 对应，使用 camelCase，数组直接传 JSON，`view` 为对象。CLI 在 stdout 写 JSON，失败时用 stderr 和非零退出码。Agent 的操作指引在 [SKILL.md](skills/map-edit-assist/SKILL.md)。工具在选定的本地 job 和导出目录工作，地图宿主可自行读回 manifest 决定是否接入。

## 许可

本项目的原创代码、文档和随包示例统一采用 [Apache License 2.0](LICENSE)。第三方组件的许可见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。
