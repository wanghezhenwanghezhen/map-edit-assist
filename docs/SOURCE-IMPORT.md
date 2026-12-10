# OSM 和规划图的双入口

v1.7.0 提供两个可单独调用的命令，共用现有发布包。地图数据导入输出候选交接 JSON，白模分析只需读取该 JSON。首次安装 Node ≥22.13、Python ≥3.11，再运行 `python -m pip install -r scripts/requirements.txt` 和 `npm ci`。Windows 可设置 `MAP_IMPORT_PYTHON` 指向 Python 可执行文件。仓库内使用下列命令，安装 npm 包后两个 bin 也可直接调用。

```sh
node bin/map-data-import.js osm --input study.osm.pbf --map-id city-study --city 北京 --draft-height 6 --floor-height 3 --out batch.json
node bin/map-white-model.js --input batch.json --out review-dir
node bin/map-data-import.js plan-image --input drawing.png --calibration calibration.json --map-id game-study --draft-height 1 --out image-batch.json
node bin/map-white-model.js --input image-batch.json --out image-review
```

**OSM。** 先用有界区域快照或 osmium extract 截取研究范围，然后读 XML 或 PBF。记录输入 SHA、类型／ID、原始要素版本和标签。保留洞和多部件，生成 GLB 前按凸面拆分，重复覆在整栋上的部件登记入资料待细化。使用实际米制投影，默认按首节点选 UTM。跨投影区请显式给适用的 `--crs`。世界坐标为东、南、上，投影原点保存在 source.transform。保留随完整道路延伸出请求框的几何。来源网址可用 `--source-url` 传入；公开展示保留 © OpenStreetMap contributors 及 ODbL 1.0 归属。[OSM 数据许可](https://www.openstreetmap.org/copyright)

每个观察到的建筑面可直接生成一个候选单，OSM 面不代表法定宗地。未指定层高时不把层数乘成米；未指定占位高度且缺值时，该栋进入缺项。使用 `--draft-height` 表示明确同意在本次草模使用该占位值。原始 height、层数换算及占位都有独立来源码。基础版按外轮廓出体量；屋顶、悬空部位和复杂的多层构件需要进一步取证细化。

**规划图片。** 支持带图框、规则网格及色标的 PNG/JPEG。校准样例如下。frame 为像素的左、上、右、下；grid 为列、行。unitsPerCell 是每格游戏单位 U；图片入口的高度也是 U。每格用五个内点判色，至少三票才采用；无清晰多数时记录问题。相邻同色连成候选，需区分相邻同色地块或还原已标注名称时传 annotations。已有项目可绑定 sourceImageSHA256。色块检查未达 minAgreement 时把对象退回。任意卫星图、透视草图或无图例图要先取得标框及校准。原有规划 JSON、flat-edit、CSV 转换和场景交接仍可走 assemble。
```json
{"frame":[0,0,400,200],"grid":[4,2],"unitsPerCell":1,
 "palette":{"blank":[255,255,255],"single":[200,220,232],"road":[90,90,90]},
 "annotations":[{"id":"p1","name":"示例建筑","kind":"single","rect":[0,0,1,1]}]}
```

**试排。** 默认保留所有现实建筑的位置。可传 `--rules rules.json`，字段如示例。单位为同一局部坐标系的米，footprint 和 buildable 均为 GeoJSON Polygon 或 MultiPolygon。目标按数组优先序处理，先剔除越界、与既有面、排除区或前一栋占地相交的选项；对其余候选计算 `w × walkM + (1-w) × 相对锚点的质心位移`，同分按候选 ID 排序。walkM 和 walkSource 由上游路由或经说明的设计值提供。layout 记录各候选分数、排除原因和未安置项。试算对象新增到草稿，原始建筑继续锁定。替换自定义计算方式从 scripts/map_layout.py 的 propose 进入，规则、优先序及输入快照留档。
```json
{"revision":"rules-r1","unit":"m","reference":"项目排布试验","walkWeight":0.5,
 "targets":[{"id":"trial-a","anchor":[5,5],"buildable":{"type":"Polygon","coordinates":[[[0,0],[30,0],[30,30],[0,30],[0,0]]]},
 "candidates":[{"id":"A","walkM":20,"walkSource":"示例设计路程","footprint":{"type":"Polygon","coordinates":[[[3,3],[7,3],[7,7],[3,7],[3,3]]]}}]}]}
```

**取证、回写和出图。** 每个交接对象列出 needs，分析目录含排布前与制作后两类 research-queue。已有 research_intake 可直接读同一份快照，传地块及成员稳定 ID 发起 Gemini 搜索。将已核对原文的观察保存为 `{"revision":"交接修订","records":[{"entityId":"way/…","field":"roofForm","value":"已核屋顶类型","scope":"城楼","url":"https://来源","quote":"原文片段","reviewer":"核对者"}]}`，在分析命令添加 `--claims FILE`。事实附到制作单；若写整栋高度或用途，用 scope=whole-building、field=height 或 use，高度另需 unit=m。冲突会阻止输出。资料性屋顶描述留作制作要求。校验交接修订可传 `--expected-revision`。

结果含平面、可旋转 preview.html、scene.glb、逐栋清单和四图的 PNG 与 JSON。OSM 道路按共用节点建立步行图；边界上的入口节点需实际接到可通行网络，缺失时返回缺项。路宽、路面遮挡和功能分区应结合实测或后续制作资料复核。规划图类型记录在 planKind，功能字段另行核实。草模输出不代替正式人审，原有 run/review/export 流程仍可接受同一版本化地图，平台采纳后才写正式数据。MCP 入口为 source_import 和 source_analysis。
