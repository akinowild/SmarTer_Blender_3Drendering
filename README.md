# SmarTer · 碳化硅陶瓷膜三维交互实训

仓库包含平板膜安装、洗车废水回用和 X200 柱式膜三套 Blender 场景，提供两个 Web 项目。使用 Node.js 22 或更高版本，在仓库根目录执行 `npm ci`，然后按下表启动。两个服务可以分别在两个终端运行。

| 演示 | 启动命令 | 本机访问 | 可编辑场景 |
| --- | --- | --- | --- |
| [洗车废水回用](docs/wash.md) | `npm run dev` | [5173](http://127.0.0.1:5173/) | [SmarTer_Wash.blend](blender/SmarTer_Wash.blend) |
| [平板膜池](#平板膜池) | `npm run dev` | [5173/training.html](http://127.0.0.1:5173/training.html) | [SiC_Membrane_Hall.blend](blender/SiC_Membrane_Hall.blend) |
| [X200 柱式膜车间](column-x200/README.md) | `npm run dev:column` | [5174](http://127.0.0.1:5174/) | [SiC_X200.blend](column-x200/blender/SiC_X200.blend) |

在根目录运行 `npm run check` 校验两个项目，执行 `npm run build` 生成两份可直接打开的离线 HTML。两个项目默认使用教学模拟数据，未预设现场地址。

## 洗车废水回用

平板膜项目默认进入双工位洗车回用监控。点击「流程演示」查看洗车间、地下收集调节池和地上处理设备，包括格栅调节、混凝沉淀、溶气气浮、四层平板膜过滤、紫外消毒与清洗。「地下池」展示 P0 通过立管向混凝搅拌池送水。「光影」可调窗光、曝光、对比度及自由 3D 主光方位，详见[光影配置](docs/wash.md#地下池与车间光影)。点击「膜塔安装实训」返回原 15 步实训。洗车膜池仅布置一座四层膜塔，安装实训保留原模型，训练进度与监控数据相互独立。

[![双工位洗车平台和相邻处理站](web/assets/views/all.webp)](docs/wash.md)

- 「修改数据」可编辑 16 个数值和 8 个阀位，支持导入、导出[配置](web/telemetry.json)。外部数据使用只读 HTTPS 接口，不向 PLC 写入。
- 「用水测算」可比较每日净产水、可供车次及补水缺口，支持 CSV 导出。大屏支持全屏、收起控制和纯净视图。测算默认按 4 个工位、每工位 200 L/h、单车 20 分钟、每日营业 10 小时计算。90 辆合计用水 6 m³，预计净产水 5.13 m³，补水 0.87 m³。可切换六种洗车方式，并对照 80、90、100 辆。
- [工艺、假设、数据接口与 Blender 重建说明](docs/wash.md) · [监控代码](web/src/wash.js) · [模拟和测算](web/src/process.js)

## X200 柱式膜车间

默认打开运行监控。点击「修改数据」可编辑 14 项运行数据和 7 个阀位，或导入[模拟配置](column-x200/web/telemetry.json)。点击「模拟数据」可接入只读 HTTPS 数据源。外部模式禁止操阀，不向设备写入。点击「流程演示」进入安装、过滤与清洗实训。

在 M01 的第 4 个工位完成双吊索挂接、行车对位、膜柱下放与接管。启动加压过滤后，切换到膜芯剖面，观察过滤和反洗时的流向变化。还可以操作 CIP 循环清洗，演练膜面污染、回流受阻和原水不足。

[![X200 柱式膜车间 Blender 全景](column-x200/web/assets/hall.webp)](column-x200/README.md)

[操作指南与开发说明](column-x200/README.md) · [Web 源码](column-x200/web/) · [模型导出脚本](column-x200/tools/export_blender.py)

## 平板膜池

在浏览器中操作一座碳化硅平板膜池。从挂接四根钢索、移动行车、安装 A21 膜塔，到注水、抽吸过滤和清洗恢复，整个流程有 15 个步骤。01 号池可操作，02 号池用于展示曝气效果。

![SmarTer 实训界面，左侧为膜池与吊装设备，右侧为操作控制台](docs/preview.jpg)

### 快速开始

安装 Node.js 22 或更高版本。运行网页不需要安装 Blender，也不依赖外部 CDN。

```bash
git clone https://github.com/akinowild/SmarTer_Blender_3Drendering.git
cd SmarTer_Blender_3Drendering
npm ci
npm run dev
```

打开[平板膜安装实训](http://127.0.0.1:5173/training.html)，点左下角的 **自动演示**。默认倍速下全程约 93 秒。再次点击可暂停，保留现场画面和监测读数。按 `Ctrl+C` 停止服务。

使用支持 WebGL 2 和 `DecompressionStream` 的现代浏览器，并开启硬件加速。开发服务器只监听本机，可用环境变量 `PORT` 更改端口。

### 手动体验

| 章节 | 可以操作的内容 | 建议观察 |
| --- | --- | --- |
| 膜塔安装 | 安装定位支架，依次挂接四根吊索，控制起升、小车横移、桥架纵移和下放，锁定、脱钩并接管 | 用「行车」看桥架，用「膜塔」看吊耳。两轴靠近目标后会自动吸附 |
| 膜池注水 | 调节进水阀开度、暂停注水、开启排水 | 用「剖面」看水位变化。演示水深达到 1.92 m 后关阀 |
| 抽吸过滤 | 启动产水泵、调整负压、切换曝气和补水 | 青色粒子表示产水方向。关闭补水，观察水深降至 1.76 m 时停泵 |
| 膜清洗 | 停泵隔离、曝气擦洗、清水反洗、排水喷淋、排污补水、恢复过滤 | 橙色粒子表示反洗或排污。结束时可比较模拟流量 |

- **切换章节** 会载入该章节的预设起点，重置当前模拟数据。手动过滤会持续运行，点击「进入清洗」继续。
- **观察现场** 时拖动旋转，滚轮缩放，右键或按住 Shift 拖动平移。触屏支持单指旋转和双指缩放。右上工具栏可开关标注、复位相机。
- **调节节奏** 时点击倍速按钮，在 0.5×、1×、2×、4× 之间切换。

### 构建、交付与部署

```bash
npm run check
npm run build
```

| 构建结果 | 用途 |
| --- | --- |
| `dist/web/` | 将目录内的全部文件按原有层级部署到静态服务器。支持网站子目录 |
| `dist/SmarTer-offline.html` | 用浏览器直接打开。脚本、样式、Three.js 与场景均内嵌，适合断网演示 |
| `column-x200/build/X200-offline.html` | 柱式膜车间离线演示。在线部署可直接使用 `column-x200/web/` 目录 |

直接双击 `web/index.html` 可能触发浏览器的本地模块限制。请用开发服务器或生成的离线文件。部署时应将 `.js` 作为 JavaScript 返回，`hall.bin` 作为二进制文件返回。该文件自身已有 gzip 封装，切勿将其内部压缩直接声明为 HTTP 的 `Content-Encoding: gzip`，否则浏览器会先行解压。

### 目录与职责

| 路径 | 说明 |
| --- | --- |
| [blender/SiC_Membrane_Hall.blend](blender/SiC_Membrane_Hall.blend) | Blender 可编辑源场景，包含膜塔、厂房、吊具、池体、管道及内嵌字体 |
| [tools/export_blender.py](tools/export_blender.py) | 从 Blender 场景抽取分组网格、量化顶点并压缩 |
| [web/assets/hall.bin](web/assets/hall.bin) | 已导出的运行时场景，随仓库提交 |
| [web/src/scene.js](web/src/scene.js) | 三维渲染、相机、钢索、膜塔实例、进水立管、泵和粒子 |
| [web/src/sim.js](web/src/sim.js) | 步骤状态、联动、液位、产水和污染程度的演示模型 |
| [web/src/app.js](web/src/app.js) | 控制台、输入事件、状态反馈和动画循环 |
| [web/training.html](web/training.html) 与 [web/src/app.css](web/src/app.css) | 页面结构与响应式布局 |
| [tools/serve.mjs](tools/serve.mjs) 与 [tools/build.mjs](tools/build.mjs) | 本地开发服务与离线打包 |
| [tests/](tests/) | Node.js 内置测试框架运行的流程和资源校验 |

### 修改 Blender 场景

1. 使用 Blender 5.3.1 打开 `blender/SiC_Membrane_Hall.blend`。模型已内嵌中文字体，公开副本清除了原电脑的用户目录信息。
2. 编辑并保存场景。导出器依赖集合名称前缀和对象坐标。调整膜塔位置、池体尺寸或管道时，同步检查 `scene.js` 中的吊索挂点、目标工位和流线。
3. 将 Blender 可执行文件加入 `PATH`，在项目根目录运行下列命令。

```bash
npm run export:scene
npm run check
npm run build
```

导出脚本读取源文件，更新 `web/assets/hall.bin`。它会检查七个必需分组及坐标量化范围。网格按材质合批，膜塔在网页中复用实例。水面、气泡、可伸缩钢索和部分管件由网页动态创建。静态渲染与实时画面存在差异。

**模型变更请同时提交 `.blend` 与 `hall.bin`**，并在浏览器里复查挂接、对位、脱钩、剖面、水流和反洗。构建产物和 Blender 自动备份由 Git 忽略。

### 验证

- `npm test` 运行仿真和场景资源测试。覆盖四档倍速、低水位停泵、手动吊装、排水、暂停续播、网格长度及分组。
- `npm run check` 先检查 JavaScript 语法，再运行全部测试。
- 修改模型后，请按上节运行导出命令。仅通过前端测试无法验证 Blender 内的吊点与管路位置。

### 模拟边界

原平板膜安装实训用于工艺讲解和操作演示，未连接 PLC 或现场设备。水处理段的模拟时间按 120 倍压缩，播放倍速在此基础上生效。过滤流量根据表压幅值与模拟污染程度估算，累计量为毛产水量。注水、排污与清洗采用分段动画，未计算完整物料衡算。演示阈值、吊装路径及清洗强度均不可作为设备选型、施工校核、现场控制或安全作业依据。

### 第三方资源

- Three.js r180 以本地模块随项目提供，见 [MIT 许可](web/vendor/three/LICENSE.txt)。
- 模型内嵌 Source Han Sans CN Bold 1.000，Copyright © 2014 Adobe Systems Incorporated。随附该版本字体声明的 [Apache License 2.0](blender/Apache-2.0.txt)。

以上许可分别适用于对应的第三方资源。本仓库未另行指定项目源码或场景的开源许可。
