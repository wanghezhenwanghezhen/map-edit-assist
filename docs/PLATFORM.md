# 在一套建筑地图平台里编辑和追加 Skill

## 苏州示例的用途

完整示例选了苏州的一家书店、一座园林和两处博物馆馆址，供同事核对三轴分类和来源。批量示例只取苏州博物馆本馆和西馆，便于用两个不同实例 ID 试验选区与数据关联。现实场所和分类来源可查；对象之间的图面位置、道路、入口和白模尺寸均为教学设定。“公开”指工具仓库和随包的原创示例可以分享。引用资料保留各自的出处与权利。

## 两组人用同一个编辑器

建筑与地图数据组在平台维护候选资料、试排方案和入选理由。前端与平台组提供编辑、Skill 调度、权限、版本保存与回滚。地图工具读取平台传来的版本，整理已入选并落位的对象，返回可核对的制作单、场景和分析。静态报告继续用作查看器。

| 数据组当前可以交付 | 平台与工具如何使用 |
| --- | --- |
| 稳定实例 ID、现实对象、候选理由、资料出处、适用范围、待补项 | 同名及多落点按实例 ID 区分。模板和学习资料可重复引用 |
| 学习中 `studying`、备选 `shortlisted`、入选 `selected`、剔除 `excluded` | 状态记在 `row.selection.status`。入选或剔除附 `reason` 和 `decidedBy` |
| 未落位 `unplaced`、试排 `trial`、已落位 `placed` | 状态记在 `row.selection.placement`。坐标可供试排，白模尺寸注明米或游戏单位 |
| 地块边界、道路、入口及其来源修订 | 在候选清单模式中，只有入选且已落位、具有图面边界的实例进入正式计算输入。平台继续管理编辑和发布决定 |

候选清单顶层使用 `schema:"map-edit-assist.candidates/1"`、`mapId`、`revision`、`rows`。在同一平台可以先录入两个备选、分别试排，再决定本轮选用哪个。执行 `assemble` 后查看 `selection.held` 与 `selection.planOnly`；只有候选时会返回 `awaiting_selection` 并保留原清单。普通 v1.2 制作清单继续按已提交制作的输入处理。浏览器筛选条件只影响视图。

成图时传入的 `project.revision` 是本轮地图修订号。候选清单各自的 `revision` 和内容摘要随入库回执返回。平台采纳修改并再次出图时，一并更新地图修订号；更新同一作业时传前一版 `expectedRevision`。混合导入时，请把待筛选对象放入带候选协议标识的清单，普通制作清单中的对象视作已提交制作。

## 追加一个信息 Skill

地图侧在 `skills/map-edit-assist/platform.json` 声明自己的协议。接入方可映射成自己框架的 manifest 与生命周期。已知工作台支持固定版本路由和带对象、阶段、参数、输入指纹的作业上下文；新框架的正式协议以维护方交付为准。本包的描述文件和示例不会注册生产路由。

1. **登记。** 将 Skill 的 `id,title,version,stage,reads,fields` 添到当前项目或候选清单的 `informationSkills[]`。阶段可选 selection、layout、classify、research、inventory、massing、preview、analyze。声明字段的 key、label、type（text、number、boolean、json）以及可选 unit。平台控制启停和实际执行方式。同一 ID 的一个版本在一份登记表内生效。
2. **给上下文。** MCP 调用 `platform_skill`，传 `{action:"context",snapshot,skillId,parcels:["实例ID"]}`；脚本也可调用 CLI。返回绑定对象和写入字段，研究数据只含 Skill 声明读取的范围。snapshot 是带 `parcels` 的地图或带 `rows` 的候选清单。平台原生编辑文档先按实例 ID 映射到这个快照。
3. **运行并提议。** 框架自行运行登记的 Skill。它返回如下信息。将原始 `binding` 原样带回。地图工具校验对象范围、字段类型、版本和证据，并生成草稿。

```js
const result = {
  schema: 'map-edit-assist.skill-result/1',
  binding: context.binding,
  runId: jobId,
  actor: executorName,
  records: [{parcelId, key: 'citedAxes', value: 2, reason: observation, source: sourceReference}]
};
const proposal = await callTool('platform_skill', {
  action: 'propose', snapshot: currentSnapshot, result, nextRevision
});
```

4. **在平台里处理。** 前端按实例显示新增字段、来源、理由及 Skill 版本。用户可以采纳、退回，或在平台中编辑并另存一版。保存时由平台原有接口比对基线修订与内容摘要后原子写入；并发修改后重新取得上下文。若宿主同时保存原生地图文档，只把本次附加信息和回执映射到对应实例，保留原有几何、道路、装饰、任务和审批。地图侧返回的 `draft` 是工具快照；它不能替代原生编辑文档。用户对观察的修改应在宿主记录编辑者和修订，保留 Skill 原回执。
5. **重算或停用。** 对采纳后的快照运行原有流程。附加信息从指定阶段起随产物传播；分类前的信息还可供研究 Agent 读取，预览显示出处，分析 JSON 保留适用对象的说明。Skill 记录放在 `skillNotes` 命名空间。若要把建议高度、坐标或分类升级成业务字段，由编辑者经对应流程采纳。停用时在新修订中设 `enabled:false` 或移除登记，再重算。原输入、回执和历史导出仍可追溯。若同一运行结果已保存在该快照，重复提交只返回 `already-applied`；复用同一 runId 提交不同内容会报冲突。

**可复现示例。** 在仓库根目录运行 `node examples/platform/demo.mjs demo-r1`（输出到新目录）。示例平台调用可独立追加的“来源覆盖”Skill，读出每个馆有来源记录的分类项数。本馆被示例编辑选入并落位，西馆保留在试排。查看 `accepted-candidates.json` 可见两处记录，`map.json` 中只有本馆。运行下列命令可在查看器中检查已采纳的字段。

```sh
node bin/cli.js run --input demo-r1/map.json --job demo-job --mode rules
node bin/cli.js export --target web --job demo-job --out demo-web
```

接平台前先用 `map-edit-assist platform_skill --action describe` 回读协议。CLI 的 `--input` 读取本地快照，`--result` 读取 Skill 结果文件；MCP 支持原样传 JSON 对象。平台可将自己的 taskId/jobId 或其他稳定运行标识用于关联回执；宿主的鉴权、产物验证和任务完成状态由平台负责。

## 新版对接话术清单

**发给双方**

> 大家后续都在同一套建筑地图平台里工作。数据组在里面学习、筛选、试排和确认入选，平台组提供编辑保存与可插拔的 Skill。地图助手读取这一次确认的版本，把入选实例整理成图，并把可追溯的信息回给平台。苏州示例只用来让大家先跑通流程，项目城市、建筑和布局由我们自己选。

**发给建筑与地图数据组**

> 现阶段请先拿一小批有代表性的对象做对照。每个对象给一个稳定 ID，记下为什么值得研究、依据出自哪里、还缺什么，以及为什么保留或暂缓。可以把候选放到图上试排；请在平台里分别标出“是否入选”和“位置是否确定”。选入本轮的实例再补地块边界、入口、道路关系、单位和来源版本。请回我一份带入选项和暂缓项的脱敏样例，我们用它核对哪些对象应该出现在本轮地图。

**发给前端与平台组**

> 我们希望直接接你们正在做的 Skill 插槽，大家继续在你们的平台里编辑。请给我一份当前的 Skill 登记样例、一个带地图版本／实例 ID／流程阶段的调用上下文，以及结果回传、编辑保存和版本冲突的例子。我这边可以提供地图侧描述文件和一个可运行的信息 Skill。我们先试“补充分类来源覆盖”这个字段：只读指定实例，把结果、依据和版本回给前端，由用户决定是否采纳。请同时对齐启用、停用、失败重试和已经打开的旧版本怎么处理。

**发给联测负责人**

> 请用两个实例走一遍：A 已入选并落位，B 有坐标但还在试排。追加 Skill 后能看到两者的建议和来源；采纳并保存后，正式地图只出现 A。另一位同事先修改同一记录时，旧结果要提示刷新。再停用 Skill 重算，确认新增信息退出当前产物，历史版本和原有编辑仍能查回。请把修订号、实例 ID 和一次保存回执发回，方便双方复核。

[批量输入与报告嵌入](INTEGRATION.md) · [可运行的附加 Skill 示例](../examples/platform/map-source-coverage) · [地图侧描述文件](../skills/map-edit-assist/platform.json)
