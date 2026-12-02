# 把批量建筑接入地图前端

一张地图由一个 `mapId`、一次输入修订 `revision` 和一套坐标约定标识。建筑方提供对象和依据，地图方提供落位与道路，前端加载同一次导出的整包。宿主继续管理用户、路由、项目权限和正式保存。

## 建筑方与地图方交什么

| 文件 | 内容 | 连接方式 |
| --- | --- | --- |
| `project.json` | `mapId,revision,profileVersion,units` 必填，可附标题、词表、相机和审核模式 | XY 指向东、南，Z 向上。每个轴声明米 `m` 或游戏单位 `U`。混合轴需填 `verticalToHorizontal`，米高转换游戏高需声明 `heightCurve` |
| 一份或多份建筑清单 | JSON 数组或 `{rows:[…]}`。每行有稳定 `id,name`，可附实际用途、现实原型、证据、现有三轴研究、构件、入口及高度 | 同名对象分别用各自 ID。一个地块内多栋或多部件放入 `members[]`，以 `id` 标识构件，`group` 标识所属建筑。重用的店型使用模板 ID，实例另有 ID |
| 同版规划（可选） | `{parcels:[{id,name,rect}],roads,sites}`。边界 `rect=[x,y,宽,深]`，道路和场地也各有 ID、矩形 | 按 ID 与清单关联。共边道路参与路径计算。入口点和几何均使用同一个图面坐标系 |
| 同版场景（可选） | `{scene:{objects:[{id,rect,parts:[{id,n,m,r,group,role}]}]}}`。其中 `r` 为实际多层 XYZ 截面环，`n` 是名称，`m` 是材质 | 实际场景几何优先。几何部件和制作任务分别保留。提供 `group` 可明确哪些部件共属一栋楼 |

没有规划时可用清单自带的边界，或从绝对构件轮廓求包围框。其余对象进入 `unplaced` 并显示在入库清单。希望先看大致排布时，显式加 `--layout grid`。工具按稳定 ID 排列缺位置的对象，在清单和页面标记示意位置。可用 `footprintSize:[宽,深]` 说明示意占地。精确分析前应替换示意落位和尺寸。单栋简模可以提供 `heightM` 或所声明竖轴的 `height`；未知高度继续列入缺项。

工具拒绝重复 ID、互相冲突的规划摘要、单位和未解释的坐标差异。清单独有和规划独有的对象分别写入入库回执。输入文件的 SHA-256 保存在组图 JSON 中。改版时使用新的输入文件和 `revision`，对旧作业使用 `run --expected-revision 上一修订`。同一输出路径可安全重试相同内容。

### 现有建筑地图数据如何接入

| 已有数据 | 工具读法 |
| --- | --- |
| `qianyu.city-production/2` 与 `review-grid-map` | 读 `rows[].id ↔ blocks[].id ↔ scene.objects[].id`。显示编号与名称仅用于查找。以 `planSha256` 核对规划文件原始字节。可通车道路与步行场地分别保留 |
| 只有制作清单、没有场景 | 读取 `massingTasks[].centerXY/envelopeU/baselineU/topU` 生成近似体量，标记 `geometrySource=task-envelopes`。保留 `physicalM`、构件任务 ID 和原始任务。特殊曲面应提供场景截面环 |
| 已有宿主目录和场景 JSON | 可将已有 `catalog.json` 用作规划，按其 `revision` 核对清单的规划摘要；已有报告的 `city-data` 可由数据方导出为 JSON 传给 `--scene`。带道路对象时需保留 `motorRoadIds` 或逐项提供 `roadSurface` |
| 已保存的 `qianyu.map-flat-edit/2` 或带 `document` 的记录 | 按 `item.id` 关联现行实例，必要时按唯一的 `sourceParcel` 回查。绑定边界优先，投影点按 `grid.projection` 逆变换，整数道路格读成 1×1 世界格。排除已删除实例。旧地块的绝对构件随着已保存的矩形边界平移、缩放 XY，Z 沿用原值。此适配读取边界、道路和实例，铺地装饰与精灵图层仍由原编辑器持有 |
| `qianyu.map-building-needs/1` | 将每个 `needs[].instances[]` 展开为独立地块并保留 `templateId`。这是增量需求清单。需要整张城市地图时同时交付规划与其余建筑。不同网格项目合并前由地图方提供坐标配准 |

已有的建筑类型、用途和设计标签继续作为检索线索。缺少现实证据时流程进入研究，整批检索后的疑点集中交人判断。入库平面可先看对象和边界。

## 运行与产物

在仓库根目录运行 README 中的三条命令即可复现两馆示例。已安装发行包的同事可以直接使用 `map-edit-assist`：

```sh
map-edit-assist assemble --project project.json --inventory first.json --inventory second.json --plan plan.json --scene scene.json --out map-r1.json --draft intake-r1.html
map-edit-assist run --input map-r1.json --job jobs/r1 --mode rules
map-edit-assist export --job jobs/r1 --target web --out public/maps/r1
```

CLI 的 `--inventory` 可重复；MCP 的 `assemble.inventory` 可传路径数组。地图只有一份清单时传一个路径即可。只做普通离线出图时，默认的 `export` 继续生成原格式。`--target web` 要求已生成预览，审核状态可从 `manifest.json` 回读；接收方按项目约定决定发布。仅导出一个完整新目录，避免将上次的目录和本次报告混装。

| 文件 | 接收方用途 |
| --- | --- |
| `index.html`、`embed.mjs`、`map.json` | 可运行的最小宿主、浏览器接入函数、项目身份和稳定入口。map.json 给出模块、对象列表、单位和本次可用的各项分析 |
| `map-edit/report.html`、`map-edit/catalog.json` | 兼容原建筑地图工作区的同源报告和目录。两者绑定同一 `sceneHash`。目录只纳入有边界的对象，完整清单含待落位对象 |
| `inventory/inventory.json`、`massing/scene.json`、`massing/city.glb`、`analyze/` | 自建前端读取制作单、三维几何、规范 GLB、关系 JSON 或 PNG。路径以 `map.json` 登记为准 |
| `manifest.json` | 校验文件 SHA-256、输入修订、阶段状态与审批记录。可核验 `map.json.sceneHash` 是否等于场景文件的 SHA-256 |

## 前端怎样搭载

把整个导出目录挂在与前端**同源**的静态 HTTP(S) 路径下。支持任意子目录。要本机试用，进入导出目录执行 `python -m http.server 8080 --bind 127.0.0.1`，然后用浏览器打开本机 8080 端口。离线双击 `preview/preview.html` 也能看图；父子页面联动需要 HTTP(S)。

```html
<div id="building-map"></div>
<script type="module">
  import {mountMap} from '/maps/r1/embed.mjs';
  const map = await mountMap(document.querySelector('#building-map'), {
    url: '/maps/r1/map.json',
    onSelection(id, version) {
      // 用实际实例 ID 和当前地图修订更新宿主选区或建筑列表。
      console.log(version.mapId, version.revision, id);
    },
    onError(error) { console.error(error.message); }
  });
  map.select('N4');  // 示例中的西馆。可在 iframe 就绪前调用。
  map.show('city');  // city、atlas、rules、workflow、evidence
  // 页面卸载或切换批次前调用 map.destroy()。
</script>
```

**原建筑地图前端。** 已有地图工作区经同源 iframe 加载报告，父页面拥有导航和选区。为新地图注册一对版本化的报告 URL 和目录 URL，在宿主的地图版本选择器切换这一对资源。已有固定路径的集成环境也可在独立挂载点把 `/map-edit/report.html`、`/map-edit/catalog.json` 映射到同一批次。需要保留宿主工序、技能或接口面板时，导出时显式传 `--catalog-base 原目录清单.json`；工具只继承 `profiles,skills,skillRevision,contracts`。宿主须把导航、任务上下文里的地图标题和摘要改为当前项目值，保留自己原有的鉴权与保存流程。已存布局的原生编辑器可以继续作为编辑入口。

**选择协议。** 子页就绪发 `{kind:"qianyu-map-selection",ready:true}`，父页发 `{kind:"qianyu-map-command",module:"city",parcel:"N4"}`，子页回传 `{kind:"qianyu-map-selection",parcel:"N4"}`。新版接入函数同时校验 `mapId,revision,sceneHash`。两端校验消息来源窗口和同源。原宿主使用旧握手时，需要由宿主保证成对装载。批次切换时销毁旧 iframe，再挂载新包。读图与选区消息不产生任务或保存编辑。

**接收验收。** 用两个不同 ID（可同名）核对入库数量。父列表选中 B，子页应显示 B 的制作单；子页选 A，父页应定位 A。再检查平面／旋转白模、四图和来源。用支持持久选区的原宿主刷新一次，确认还在 A。测试业务写请求应为零。正式编辑、建单或上传由宿主在自己的操作入口另行执行。

## 可直接转发

**发给建筑／地图数据方**

> 我们要把这批建筑组织成一张可查看的地图。请提供地图 ID、修订号、XY/Z 单位，以及带稳定实例 ID 的建筑清单。每栋附名称、用途、现实依据和已有尺寸；同一地块多栋请保留成员 ID。另请提供同版地块边界、道路与入口，有白模就一起给。缺的位置或高度可以留空，游戏格与实测米请分栏。我会回传入库平面、未匹配清单和正式预览，请按 ID 核对。

**发给前端／平台方**

> 我会交付一个版本化静态目录，含 map.json、embed.mjs、报告页、目录清单和校验清单。请把它挂到你们前端同源路径，并在地图版本选择器中登记。通用页面调用 mountMap；已有建筑地图工作区可以接同一批 catalog.json 和 report.html。我们用两个建筑 ID 联测父页选中、子页回传和刷新恢复，再一起核对平面、白模与四图。任务创建和编辑保存继续走你们现有接口。请回我挂载前缀、对接人和一份脱敏样例。

[返回工具说明](../README.md) · [公开批量样例](../examples/batch)
