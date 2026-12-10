# Map Edit Assist · 地图编辑辅助

## 地图数据导入与白模分析

v1.8.0 支持导入已有的 OSM 补楼设计提案，按类别核对制作资料，并为每栋建筑分别输出地块、白模、灰模细化、灰模风格化四张制作单。打开分析目录中的 `production-review.html` 可查看来源、缺项、继承材料、实际模型和审查意见。[四阶段使用说明](docs/PRODUCTION-CARDS.md)

v1.7.0 增加可独立运行的 `map-data-import` 与 `map-white-model`。导入 OSM XML/PBF，或上传带网格和色标的规划图，生成同一格式的版本化交接文件。分析端可离线生成灰模、制作单、平面及四图。[安装、两种输入和试排示例](docs/SOURCE-IMPORT.md)

把建筑制作清单编成可复核的地块、白模和分析图。命令行和 stdio MCP 调用同一内核。苏州完整示例包含四处可查证的真实场所，批量示例选取其中两处馆址。两份示例都带苏州城市特色 20 词和全城通用的设计补充 31 词，可直接在预览里查看。地块、道路、入口及白模尺寸采用原创教学示意，模型单位为米。

## 分类筛选、设计词包与地图点选

在「分类筛选」中选建筑类别、空间构成和设计取向。同一栏可多选，再点一次即可取消。展开「设计取向补充项」可查两栏词。「城市特色」随城市切换，分为历史建筑、折衷／改造建筑、现代建筑、景观、功能建筑。「设计补充」按固定顺序列出 31 个跨城可选词，从「容积率高」到「微地形塑造」。每栋可以两栏都留空、只用一栏，或在两栏各选多词。

词包提供备选词。制作人员在输入中给具体对象填选词理由、作用部位和出处，预览中的词按钮即可筛出相符的实例。打开「逐栋筛选」可控制单个实例显隐。点地图中的构件、道路、入口、高点、连线或遮挡区域可查详情。分区口径随功能分区图出现，最近三种功能随空间联通图出现。

[调用城市目录、查全城通用的 31 词和填写逐栋证据](docs/DESIGN-PRESETS.md)

## 在平台内筛选、试排和追加 Skill

建筑与地图数据组可先在同一平台学习资料、对比候选和试排位置。平台保管编辑中的地图，负责保存版本、调度 Skill 和显示待采纳结果。地图助手按稳定实例 ID 读取一版快照。标为“入选”且“已落位”、带有效地块边界的候选进入本轮制作；暂缓项及试排坐标留在平台继续编辑。

平台可在筛选、排布、分类、取证、制作单、白模、预览或分析阶段登记信息 Skill。每次调用限定地图版本、实例和可读写字段。工具返回附有来源和理由的修订草稿，供平台采纳或退回。示例命令 `node examples/platform/demo.mjs demo-r1` 演示完整往返：两个馆址都收到来源覆盖记录，本馆进入成图，西馆保留在试排。

[平台接入协议、可运行示例和两组对接话术](docs/PLATFORM.md) · [地图侧能力描述](skills/map-edit-assist/platform.json)

## 多份建筑清单如何组成一张地图，并嵌入已有前端

建筑同事可以交付一份或多份批量 JSON，地图同事提供同版地块和道路。工具按稳定地块／实例 ID 关联，保留同名的不同建筑。一个地块内的多栋楼和附属构件放在 `members[]`。按模板归并的建筑需求包会先展开为各个实例。宿主前端通过同源 iframe 查看平面、旋转白模、制作单、分类和来源，父子页面可以按相同 ID 互相定位。

下面的公开样例把苏州博物馆本馆和西馆编为同一张教学地图。在仓库根目录安装依赖后运行以下三步。

```sh
node bin/cli.js assemble --project examples/batch/project.json --inventory examples/batch/buildings.json --plan examples/batch/plan.json --out museum-map.json --draft intake.html
node bin/cli.js run --input museum-map.json --job museum-job --mode rules
node bin/cli.js export --job museum-job --target web --out museum-web
```

直接打开 `intake.html` 可查入库数量和待落位对象。将 `museum-web/` 放在静态 HTTP(S) 服务下，打开其 `index.html` 就能试用完整的前端联动。已有网站可引入同目录的 `embed.mjs`。原建筑地图前端还可沿用 `map-edit/catalog.json` 和 `map-edit/report.html` 这两个入口。多份清单可重复传 `--inventory`。资料不足时，`run` 会按下文进入研究与复核，入库平面仍可查看。

[批量输入字段与宿主代码](docs/INTEGRATION.md) · [公开批量样例](examples/batch)

## 安装并出图

需要 **Node.js 22.13 或更高**。在独立仓库根目录或综合库的 `tools/map-edit-assist` 中运行：

```sh
npm ci
npm test
node bin/cli.js run --input examples/quay.json --job quay-job --mode rules
node bin/cli.js export --job quay-job --out quay-export
```

打开 `quay-export/preview/preview.html`，在右栏搜索「苏州博物馆本馆」。可切换平面与旋转白模，点击「检查建筑分类」查看每一项的部位、判断和来源。四张 PNG 及关系表位于 `quay-export/analyze/` 下。`manifest.json` 记录文件哈希、分类证据回执、审核人及版本。

在检出的工具目录执行 `npm install -g .`。使用发行包时，把下载的 `.tgz` 文件路径传给 `npm install -g`。安装后可从任意目录运行以下命令。

```sh
map-edit-assist example --out quay.json
map-edit-assist run --input quay.json --job quay-job --mode rules
map-edit-assist export --job quay-job --out quay-export
```

## 建筑怎样分类

示例和真实清单共用同一套判定流程。先确定现实对象、地点和取样范围。同一机构的本馆与西馆分别取证。故事名或游戏内代称可用 `realWorldSubject` 指向现实原型。原型仍有歧义时，保留未知并记录需要人补充的具体信息。

| 判读顺序 | 同级字段 | 需要核对的事实 |
| --- | --- | --- |
| 1 | 建筑类别 `category` | 确认对象和主要用途。选择地标建筑还要填写识别范围、被用作参照的现实依据和出处。 |
| 2 | 空间构成 `space` | 沿用第一步确认的对象边界，查总平、建筑之间的连接、庭院与入口。馆名相同的多栋楼可以组成一个组团。 |
| 3 | 设计取向 `design` | 对照前两步的实体及部位，查建造、改造记录与建筑师说明，解释哪些构造或空间组织支撑判断。 |

默认筛选按项目词表依次列出全部选项，当前地图没有实例的类别也可点选。每轴的“全部”清除该轴限制。设计取向匹配主取向及有部位证据的辅助取向。

默认设计取向与城市特色菜单共用五个组名。设计取向描述这个对象的主体或有独立证据的部位。城市特色列出本城可进一步查证的词。建筑类别仍回答对象在地图里承担的角色。例如市政厅的实际用途可记作行政办公，要归入「地标建筑」还需提供在指定范围内用作参照的证据。如何按城市功能定位选出有代表性的设施，见[词包与实例说明](docs/DESIGN-PRESETS.md)。

| 设计字段 | 填写方法 |
| --- | --- |
| `design.value`、`design.detail` | 主体确属「历史建筑」时，细分可注明已核实的中国朝代，或海外建筑所在国家／地区、历史时期和具体风格。写明资料指向的建筑及建造、重建或修缮阶段。 |
| `design.secondary[]` | 整体属「折衷／改造建筑」且资料证实保留旧殿时，可将「历史建筑」另记在该殿，填写具体部位、细分、判断理由和来源。 |
| `design.influences[]` | 现当代建筑借用传统园林、屋面或色彩语言时，在相应部位记录影响元素。辅助取向只用于有独立设计依据的实体或部位。 |

苏州博物馆本馆以地标建筑身份入图。空间由院落组织，主体属现代建筑，主庭院及墙面屋面的地方传统影响分别保存在 `influences`。上海三联书店苏州平江路店采用既有办公楼改作书店的证据，支持「折衷／改造建筑」的判断。每个结论都可以在示例里查到对象、部位和出处。[本馆设计方](https://pei-architects.com/projects/suzhou-museum/) · [书店设计者访谈](https://www.thepaper.cn/newsDetail_forward_29708721) · [示例数据](examples/quay.json)

### 大模型取证与一个人工复核窗口

已有证据齐全时可离线运行。只有名称、用途默认值或旧三轴标签时，任务停在 `awaiting_research`。宿主 Agent 调用 MCP 的 `classification`（`action: "list"`），自行检索并逐项判断，再用 `action: "submit"` 交回查询、结果、引用、理由和剩余疑点。可分批提交。服务不可用时保留研究请求，待恢复后续查。[研究记录格式与步骤](skills/map-edit-assist/SKILL.md)

已安装且登录 Codex CLI、可使用实时搜索的用户，也可用以下入口直接运行。该选项会将待查对象与其研究上下文送交本机配置的 Codex。其他项目资料保存在本地作业中。

```sh
map-edit-assist run --input list.json --job project-job --mode rules --research-with codex
map-edit-assist classification --job project-job --serve --open
```

全批检索结束后，仍未解决的对象和轴统一进入一个窗口。交互终端自动打开，MCP 宿主在 `awaiting_human` 时调用一次 `classification` 的 `open`。人可逐项填写判断、现实依据和理由，也可保留未知并说明原因。已完成分类可随时在窗口内抽查。保存后按原请求重算受影响的制作单、白模和分析图。人工签名项目需通过签名回执导入。仅需显示本地地址时使用 `--serve`。

导出的 `classify/classification-review.html` 和预览里的「检查建筑分类」支持离线检查和下载决定。在交互终端执行 `map-edit-assist classification --job JOB --packet classification-decisions.json` 导入当前批次。回执绑定输入修订和批次哈希，旧窗口提交会要求重新载入。分类人审的签名对象为 `{jobId,action:"human",revision,hash,reviewer,records}`，签名编码见下文。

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
map-edit-assist review --job manual-job --revision suzhou-studies-2026-12-03.2 --stage classify --hash HASH --decision approve --actor-type human --evidence observations.json --reviewer designer --reason "已核对当前分类表"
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
| profile | vocabulary 给出三轴允许值。defaults、byUse、aliases 只给出候选，供检索定位。原值保存在 raw |
| parcels | 至少有 id 与 name。rect 用向东 x、向南 y、宽、深表示轴对齐矩形。重复名称用不同 id 区分 |
| classification / classificationStudy | 前者保留旧标签供参考。后者提供 subject、researcher、sources、axes 与 uncertainty。每项结论关联理由及 sourceIds。待核写入 gaps |
| planningAction | building 建筑、resolve_use 核用途、landscape 场地或 reserve 留白。reserve 跳过建筑体量 |
| entrance / entryHint | 前者登记门点，后者给出入口构件参考点。无法接入共边马路的地块单列。可用 entranceSource 保存源推定说明 |
| members | id、name、group、role、material 等。独立栋使用独立 group，附属体使用宿主的 group。role 可为 building、terrain、ground、water、site 或 embedded |
| 几何 | 使用 `rect + height`（高度用竖向单位），或 `heightM` 与显式曲线。primitive 可用 box 或 cylinder。精确几何用 rings，逐环写绝对 [x,y,z] 顶点。各环对应顶点数一致，面按三角扇剖分，凹平面先拆分 |
| roads / sites | roads 为可通行的矩形道路段，正长度共边连通。立交需按实际连接关系拆成单层规划输入。步行场地和独立景物可以放入 sites |
| facts / needs | 逐事实的 field、value、status，加 unit、source、url、part、observedAt。status 有 confirmed、design、inferred、unknown；needs 列待补字段 |
| productionMembers / arrangement / acceptance | 可保留制作成员、相邻或排布说明和验收要求。制作单另可填写 host、neighbors、checks、priority、publicUse、landscape |

测得的米值保存在 `heightM` 或带 `unit:"m"` 的事实中。游戏竖向坐标使用所选 `height` 或 `units.heightCurve` 分段插值，例如 `[[0,0],[12,3],[30,5]]`。缺曲线或超范围则报告缺项。同一个 GLB 的数值尺度记在 glTF `extras.units` 中。游戏白模在查看器中应按项目的 U 解释。

### 按需取证

#### 用 Gemini 对一栋建筑连续提问

CLI 与 MCP 的入口都叫 `research_intake`。默认推理档为 `high`，可显式选 `medium` 或 `xhigh`。遇到 HTTP 504，先原档重试当前问题一次，再遇 504 则用中档作最后一次尝试。下一轮默认恢复高档。成功轮保留来源与尝试记录；全部失败只登记失败回执，既有依据仍可导出。其他错误直接返回。显式选择中档时，504 只在中档重试一次。

在运行工具的进程中配置 `GPTSAPI_API_KEY`。资料入口使用 GPTsAPI 的 Gemini 4 Neon、高推理档、原生流式协议和 Google 搜索，需要系统提供 curl。支持普通地图输入与 5313 的 `qianyu.city-production/2` 清单。每次指定地块和具体成员，沿用同一个会话文件即可根据上一轮发现的缺项追问。

```sh
map-edit-assist research_intake --input map.json --parcel P1 --member B1 --session research.json --question "搜索馆方资料，核对殿身和屋顶。"
map-edit-assist research_intake --input map.json --parcel P1 --member B1 --session research.json --question "上轮的通高是否包含基座？请回查原文。"
map-edit-assist research_intake --input map.json --parcel P1 --member B1 --session research.json --claims claims.json --source-host www.dpm.org.cn --out evidence.json
```

会话记录输入文件摘要、对象、模型回复、搜索词和逐句引用。每次导出由人或研究 Agent 先判断来源能否支持具体数值和适用范围。`claims.json` 填写会话中的 `parcelId, memberId, revision`、`reviewer` 和 `claims` 数组。每条包含 `round`（从 1 起）、`supportIndex, chunkIndex`（从 0 起）、`url, title, quote, field, value, interpretation, scope, scopeKind`，可附 `unit`。工具检查引用对应的 HTTPS 原页、原文片段，并记录页面摘要。当前原文自动核对支持 UTF-8 HTML；需读图、PDF 或测绘底图的字段保留待核。

将输出作为对应地块的 `providers: [{"file":"evidence.json"}]`，把需要的字段列入 `needs`，再运行正常资料流程。单栋候选事实按 `scopeKind: "member"` 交付；`"shared-context"` 进入同一资料回执的共享说明。5313 清单对接时用 `planSha256` 作为来源修订，并保留 `componentId` 作为成员 ID。来源核对通过的资料仍保留待审状态，公制测量与游戏尺寸分别保存。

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

MCP 暴露 attach_presets、platform_skill、assemble、run、classification、status、inspect、review、export。参数使用 camelCase，数组直接传 JSON，`view` 为对象。CLI 在 stdout 写 JSON，失败时用 stderr 和非零退出码。工具在选定的本地 job 和导出目录工作，地图宿主可读回 manifest。[Agent 操作指引](skills/map-edit-assist/SKILL.md)

## 许可

本项目的原创代码、文档和随包示例统一采用 [Apache License 2.0](LICENSE)。第三方组件的许可见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。
