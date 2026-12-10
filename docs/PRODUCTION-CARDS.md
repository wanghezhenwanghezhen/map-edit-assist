# 逐栋四阶段制作与补楼审核

## 从两类地图开始

`map-data-import osm` 接 OSM XML/PBF，`plan-image` 接带网格、图例及校准文件的规划图。两个入口生成同一版本化快照。OSM 保存真实对象 ID、原始标签、轮廓及投影；建筑轮廓的空间范围可用于出单。规划图按校准格使用游戏单位 U。要使用真正的用地产权线，应另外提供获准的地块边界资料。见 [双入口与排布脚本](SOURCE-IMPORT.md)。

### 导入已有补楼提案

```sh
map-data-import osm --input area.osm --map-id district --out observed.json
map-data-import osm --input area.osm --map-id district --infill-proposals infill.json --infill-retained retained-ids.json --out candidates.json
map-data-import osm --input area.osm --map-id district --infill-proposals infill.json --infill-retained retained-ids.json --infill-decisions decisions.json --out adopted.json
```

候选文档为数组。每栋有永久 `id`、`kind`（ridge、wing、store）、WGS84 `lonlat`、米制 `w/d/h` 和弧度 `angle`。保留提案原有的 `land/ref/road/design_parcel/basis` 等说明。宽度正向在角度 π/2 时指向地图北方。工具从经纬度在同一投影下定位，使用东西、南北轴旋转出足迹。这里导入上游已选址的实例。自动播种另需上游土地、水系、保护面及净距计算结果。普通网格评分试排由 `--rules` 提供。

上游清退结果使用 JSON 字符串 ID 数组传入 `--infill-retained`，清退项显示为 withdrawn-upstream。工具额外检查触碰建筑、道路中心线、超出观测包围盒及采纳实例间冲突。水域、用地覆盖率、道路实际宽度和地标净距的审核责任保留在上游。缺上游清单时，报告注明 upstreamFiltered=false。原始 OSM、候选提案及人工采纳实例可在不同版本间比较。已观测轮廓的用途、高度等缺项通过 `--claims` 按字段补入。整栋缺失才创建独立提案 ID。

从候选文件的 `infill.batch` 取批次哈希。决定文件使用 `{"batch":"…","decisions":[{"id":"…","decision":"adopt","reviewer":"姓名","reason":"已核对…"}]}`。退回用 `return`。在终端核对名单后输入校验码。可更换决定文件、基于原输入重新计算。MCP 支持生成待审版本。

## 运行自建样例

在源码根目录运行，三个输出目录须为新路径。

```sh
node examples/production/make-demo.mjs stage-demo
map-white-model --input stage-demo/source.json --production stage-demo/production-config.json --out first
map-white-model --input stage-demo/source.json --production stage-demo/adjusted.json --previous first/production.json --out second
```

打开 `second/production-review.html`，可选择建筑、展开共用事实及资料来源、下载单栋平面和白模、查看哪些阶段变化以及记录意见。导出后用 `--decisions production-decisions.json` 传入。每条意见保存审核者自报身份、理由、对象、阶段、地图修订与内容哈希。旧版意见列入历史。人工采纳补楼使用上述终端确认。原有工作流的强制人审沿用其签名或现场确认入口。

| 阶段 | 本阶段字段及资料 | 实际输出 |
|---|---|---|
| 地块 | 用途、源边界、量纲、经营或空间任务 | 对象平面 JSON 和阶段单 |
| 白模 | 整栋高度、屋顶形态、原型或模块及组合参数 | 有可绘制几何时输出单栋 GLB，并标记高度依据 |
| 灰模细化 | 开间、立面细部、上一阶段平面/模型、部位参考 | 含作用部位、前序版本、权重与偏离理由的制作单 |
| 灰模风格化 | 材质、色板、参考图、截面、渲染及批注 | 风格制作单，资产待下游执行 |

`production.json` 存储共用事实与四张逐阶段单。经核验出处、范围和未知字段可独立查询。输入 `source/1` 保留原始几何，每张单固定源足迹和量纲。自建或推断资料保留设计状态。建筑类别、已有三轴标签及补充词可沿阶段单读取。

## 配置资料路由

配置文件以 `revision` 固定地图修订。`bindings[]` 按 `entityId` 指定 `category`、`basis` 和 `references`。每个引用填写 `id/version`。`catalog[]` 指定同名种类的 `kind/id/version/file/sha256`。文件路径相对于配置目录，内容还需声明相符的种类、ID、版本及下表字段。保留前导零。示例生成器提供完整可运行的字段值。只有确定的 OSM 商店、住区或公园标签会自动建议对应路由；地标、装饰和歧义对象可填写分类依据。冲突时由人选择，记录 `categoryDecision` 的 `actorType:human/actor/selected/reason`。

| 建筑类别 | 资料入口与必要内容 |
|---|---|
| 地标建筑 | Gemini 按阶段缺项搜索并存证。已核资料可通过 claims 单独导入 |
| 商店建筑 | shop-profile 的 name/program；prototype 的 form/parts 及 assets 数组（role、file、sha256）。工具读取并核对原型文件的实际字节 |
| 装饰建筑 | module 的 moduleType/dimensions 和 arrangement 的 pattern/parameters |
| 居民区 | residential-profile 的 housingType/access/spacing |
| 公共景观 | landscape-program 的 zones/paths 和 landscape-preset 的 elements/spacing |

资料缺版本、重复命中、身份或哈希冲突会显示 needs-review。工具仍可由源轮廓生成审核白模，后续资料路线保留未解项。获得新库资料后用同一实体重新运行。

对已有中文商店总表可运行 `map-data-import shop-catalog --input 商店原型清单.csv --id 05 --version "清单中的完整版本" --out shop-local`。适配器按原编号和有效版本唯一匹配，校验并复制参考图、实渲图和模型，写入两条资料记录及 CSV 哈希。将 bindings 配置放在该目录，catalog 使用生成的 catalog.json 数组。返回项保持原编号的前导零。保留原始资料的分享范围。

## 建模前的信息获取与输入

导入地块后运行 `map-data-import intake --input observed.json --production bindings.json --claims reviewed.json --out intake.json`。此步核对分类资料、共用事实与各阶段缺项，可在任何模型生成前运行。`--claims` 与 `--production` 均可选。地标通过 `map-data-import research --input observed.json --report intake.json --parcel way/123 --stage white --session private-session.json` 提问。核对出处后更新已核字段，输出新的 intake 文件。

白模工具用 `map-white-model --input observed.json --intake intake.json --production bindings.json --out result` 读回同一版清单，并再次校验使用中的资料文件。每版都保留来源范围、候选与正式采纳状态。输入已更换时重新执行 intake。

## 阶段取证与返修

```sh
map-edit-assist stage_research --input observed.json --report first/production.json --parcel way/123 --stage white --session private-session.json
```

可用阶段名为 parcel、white、detail、style。同一对象同一会话复用每轮结果，默认高推理流式联网搜索；遇 HTTP 504 重试当前轮，再次 504 降为中档。缺项已经核实则跳过联网。实际来源核对及引文导出沿用 research_intake；将已核、对应范围的字段作为 `--claims` 传给下一次分析。会话文件可能含第三方资料，应由项目私下保存。

材料在 binding.materials 中绑定 `id/entityId/revision/stage/kind/file/sha256/scope/strength/weight`。kind 支持 plan、reference、model、section、render、annotation。权重范围为 0–1，strength 为 preference 或 reference。源边界和量纲为 required。后续调整在 adjustments 中给出 stage、id、weight、reason，可用 replaceWith 指向已绑定、同种类及部位的替代材料。审核页显示每阶段新加入、继承、替换和调权项。参考权重控制下游制作单的指令，具体造型由执行方产出。用 --previous 检查逐栋阶段哈希；几何输入相同的单栋白模从上一版验哈希复用。
