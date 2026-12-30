# SmarTer · 平板膜洗车废水回用

双工位洗车间与水处理站在同一地坪。格栅拦截大块杂物，调节池缓冲水量和水质波动，提升泵将池水送入混凝池。投药搅拌后，细颗粒聚成絮团，沿斜板沉入泥斗。残留絮体和油滴随微气泡上浮，刮渣机将浮渣推入独立槽。气浮出水作为原水进入单模块四层碳化硅平板膜池，透过水经紫外消毒后进入回用箱，供喷淋泵取用。污泥经叠螺机脱水。化洗废液单独收集外运。管线和阀组用于工艺讲解，布置和尺寸未按施工图校核。

## 启动

使用 Node.js 22 或更高版本，无需额外安装依赖。运行 `npm run dev`，然后访问 http://127.0.0.1:5173/ 。直接部署时发布 dist/web/ 目录。两个 bin 文件由浏览器解压，服务器须按原文件提供，不要额外标注 gzip 内容编码。

- `npm run check` 检查两个项目，包含洗车回用、膜塔安装及柱状膜测试。
- `npm run build` 生成 dist/SmarTer-offline.html，下载后直接用浏览器打开。该单文件内嵌配置、引擎、两套模型及渲染图。
- 主页面可切换站区全景、洗车间、预处理、四层膜池和自由 3D。四个固定视角采用 Blender 渲染和同机位投影的动态示意，支持无 WebGL 环境。自由视角可拖动、滚轮缩放，需 WebGL 2 和 DecompressionStream。
- 点击「膜塔安装实训」进入原独立训练场景，使用 WebGL 2。通过「平板膜监控」返回膜池视角。安装训练有独立进度，不读写监控数据。

## [Issue #13](https://github.com/akinowild/SmarTer_Blender_3Drendering/issues/13) 验收

- 站区全景可看到同一地坪上的两个车位和处理站。选「格栅调节」「混凝沉淀」「溶气气浮」分别查看前排水槽的流向、沉降和刮渣，再选「膜过滤」检查单塔四层。
- 预处理动画共用进水流量，模拟时关闭 V1 后停止。搅拌、颗粒、微气泡、刮渣是工艺示意，现场只读接入时也不代表独立设备反馈。现有测算按案例处理能力计算，不从膜片数推算额定产能。
- Blender 的 geometry.json 同步记录相机、流路及阀位。网页固定机位叠加动态刮板，Blender 文件内保留实体刮板及其动画。

## 演示方法

1. 点击「流程演示」自动切换八段工况，每段约 7 秒。可暂停或点选阶段。化洗仅展示维护流程，实际频率按膜状态确定。
2. 点击阀名并调节目标开度，或单击开、关。模拟阀位每秒变化 55 个百分点。选择运行工况重设阀组。默认参考流量 4.5 m³/h，在 42 Hz 下将 V2 设为 50% 后约为 2.25 m³/h。关闭 V4 会停止喷淋，产水可继续。气水反洗和生产状态互斥。
3. 「修改数据」调整传感器参考值和阀位，支持导入、导出及恢复默认。修改应用到本浏览器本地存储，刷新后优先使用。修改服务器默认值需更新 web/telemetry.json 并重新生成离线文件。
4. 「液位推演」以 60 倍时间更新库存，流程演示为 120 倍。演示假设膜池 20 m³、回用箱 8 m³，每用去 200 L 回用水折算一辆车。今日计数是模拟起始值加本次推演，不自动跨日清零。净水累计扣除反洗取水。独立工况可由暂存水供给，动画没有建立全厂水力模型。
5. 顶部「用水测算」可修改参数，采用监控车次，并导出 CSV。计算参数独立于监控回放，不向设备写入。

## 资料与水量口径

依据用户提供的《Car Wash Wastewater Recycling System》第 1 页洗车专用流程和深圳车厂案例。图中 V1 进水、V2 产水、V3 反洗、V4 喷淋、V5 进气、V6 排污、V7 排气。V8 为演示增加的清洗隔离阀。P1 抽吸、P2 反洗、P3 喷淋、P4 排污，C1 曝气。第 2 页通用水处理特性未作为洗车新增设备。

案例双工位合计 5 m³/h，每天间歇运行，70–90 辆/日，改造前用新水 220–260 L/辆，回用后补水 35–45 L/辆。测算按中值 80、240、40 起算，假设改造前后单车总需求相同。4 小时有效运行、95% 收集率、90% 净产水率为可调假设。净产水率已扣除水处理损耗。

- 日需水量 = 车次 × 单车总用水 ÷ 1000。回用目标 = 车次 × (单车总用水 − 目标新水) ÷ 1000。
- 净产水上限分别按设计处理能力 × 有效运行小时 × 净产水率，以及日需水量 × 收集率 × 净产水率计算。
- 预计日净产水取两个上限与回用目标中的最小值，假设日初、日末储量相同，按需供水。补水为总需求减预计日净产水。缺水会自动计入补水。
- 设备车次上限按处理能力和每车回用份额折算，假设水源充足。可供车次仅表示可完整覆盖回用份额的辆数，不限制新水补充后实际能洗的数量。所需小时为供水充足时满足目标的理论值，不计工位排队和峰值缓冲。

## 只读数据接入

点击「模拟数据」，输入浏览器可直接访问的 HTTPS JSON 接口。禁止 URL 凭据、查询参数及重定向。接口需允许本站跨域 GET，不发送登录凭据。前端每次请求结束约 3 秒后重读，超时 5.5 秒。只读时禁止工况切换、改数和操阀。断线、数据异常或时间回退会保留最后一次有效值并暂停动画，数据恢复时自动更新。可手动切回本机模拟。首次接入失败保留原工况。

以 web/telemetry.json 为模板，在线时另需 timestamp（带时区 ISO 8601，最多滞后 15 秒或超前 5 秒）和 quality（good）。所有数值填 JSON 数字，实测模式各支路填写实测流量，未运行的支路填 0，不按模拟阀位再次折算。今日实测累计由上游维护。现场地址、认证和数据映射由项目方在自己的数据网关配置。

| 字段 | 含义 |
| --- | --- |
| version / mode | 1，reuse、fill、filter、backwash、cip、drain 或 stop |
| feedLevel / cleanLevel / fouling | 膜池液位、回用箱液位、污染程度，% |
| frequency / tmp / turbidity | 抽吸泵 Hz、跨膜压差 kPa、产水浊度 NTU |
| productFlow / feedFlow / sprayFlow | 产水、预处理进水、回用喷淋，m³/h |
| backwashFlow / cipFlow / drainFlow / airFlow | 反洗、清洗、排污、曝气，m³/h |
| uv / cars / total | 紫外灯状态 0 或 1、今日车辆数、今日净产水 m³ |
| valves | inlet、product、backwash、spray、air、drain、vent、cip，阀位反馈 0–100% |

## 开发和模型

web/src/process.js 管理数据校验、状态、推演和水量核算。web/src/visual.js 负责网格加载、投影和动画。web/src/wash.js 负责页面和轮询。原实训入口是 web/training.html。

使用 Blender 5.3.1 打开 blender/SmarTer_Wash.blend，主相机 all，另有 bay、plant、film。播放 1–240 帧可查看喷淋、搅拌、沉降、气浮、刮渣和液位关键帧。完整工况由网页驱动。保留原安装模型 SiC_Membrane_Hall.blend。

如需从原模型重建，在副本中执行以下命令。在仓库根目录运行命令。重建将覆盖派生模型和几何配置，改过模型时应先备份。需 Blender 5.3.1、NumPy 和 ImageMagick。

```sh
mkdir -p renders
SHOTS=all,bay,plant,film blender --background --python tools/wash.py
blender --background --python tools/export_wash.py
for k in all bay plant film; do convert renders/$k.png -quality 91 web/assets/views/$k.webp; done
npm run check
npm run build
```

如修改原始膜塔，另行运行 `blender --background blender/SiC_Membrane_Hall.blend --python tools/export_blender.py`。洗车模型用原库每层 34 片组件，层间距 160 mm，四层共 136 片。wash.bin 独立包含四层几何，hall.bin 仅供原安装实训使用。更改结构后需同步管线、机位和阀位标记。Three.js 许可见 web/vendor/three/LICENSE.txt，源模型内嵌 Source Han Sans CN Bold，许可见 blender/Apache-2.0.txt。
