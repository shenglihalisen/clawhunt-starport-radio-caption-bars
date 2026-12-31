# 原始需求 · 星港电台 · 深夜频率（字幕条 · 30 秒程序化视频）

> Visual Coding 题包 · 场景「代码生成视频 · 字幕条」· 难度：中等 · 编号 #03505
>
> 本题是一道**评测题**：给定一份固定乐谱 `score.json`（80 BPM、10 小节、158 个事件）与一份字幕条调度表 `cue-sheet.json`（5 幕 × 6.0 s、5 条字幕条、卡拉 OK 12 字格）以及两份规格文档，要求解题者用原生 Web Audio 实时合成音频、用 Canvas 逐帧渲染 960×540、30 fps、30.0 s（900 帧）的「星港电台 · 深夜频率」字幕条节目包装，并能离线复算确定性；`solution/` 为通过全部 rubric 的标准答案，`rubric.md` 为评分器。需求分三轮（R1–R11）。

## 背景（委托方口吻）

一座海港小城的深夜电台「星港电台 · 96.5 MHz」想做一支 30 秒的节目包装片，主角是**字幕条**：五条不同用途的字幕条在 30 秒里依次上场——台标条、主持名牌条、正在播出条、来电字幕条（卡拉 OK 逐字点亮）、收台落版条。每条字幕条出现 6 秒（2 小节），配上港口夜景、频率刻度滚条与随音乐起伏的信号谱柱。做成「代码生成视频」：画面与声音读同一份乐谱，字幕条的入出场、文案与卡拉 OK 字格读同一份调度表；随时能定格、能重放，同一毫秒永远给出同一帧；能导出 WebM，还能离线自检「每一帧亮度是不是跟着音频能量走」。

输入：`inputs/audio/score.json`（元信息 + 40 个拍点 + 158 个事件：pad/bass/kick/snare/hat/arp）、`inputs/audio/synth-spec.md`（包络与画面公式）、`inputs/captions/cue-sheet.json`（5 幕场景、5 条字幕条、卡拉 OK 字格）、`inputs/captions/caption-spec.md`（版式与运动规格）、`inputs/design/frames/` 5 张关键帧（每幕一张）+ `poster.png` + `reference.png`；考生只用参考图与规格文档。

## 第一轮需求（v1 · 画布、夜景与时间轴）

- **R1 画布与布局**：960×540 `<canvas>`（CSS 自适应、上限 960px）；顶栏（「FM」品牌块 + 标题「星港电台 · 30 秒字幕条程序化视频」+ 规格副标 + 徽章「合成乐谱 · 无采样素材」）；底部控制条：播放/暂停、重播、时间滑杆（0–30000 ms，step 10）、时间码（`12.000s`）、静音、三个图层开关（字幕条 / 刻度滚条 / 信号层）、导出 WebM、状态行；页脚声明合成乐谱。`?clean=1` 时只留画布（参考帧即该模式）；`?t=毫秒` 定格任意时刻。
- **R2 港口夜景与 HUD**：夜空纵向渐变 `#050915 → #0c1730 (55%) → #162a4c` + 90 颗星（种子 20261231，alpha 0.15–0.60）；右上月亮（(806,92) 外晕半径 86 + 淡黄圆盘半径 27 `#f6e7c4`）；两排剪影（远 `#101d38` 底边 y=392、近 `#081226` 底边 y=396）；亮窗（种子概率 0.30，4×6，`rgba(255,196,120, 0.50+0.34·L.pad)`）；海面（y≥396 `#050a16`，地平线 y=396）上 24 条倒影光带；x=150 处一座无线电塔剪影（塔身 134/166 → 147/153 收至 y=170，5 道横撑 y=184+42i，天线伸到 y=148），塔顶信标半径 4 `rgba(255,107,95, 0.55+0.45·L.kick)`。画布内 HUD：左上「星港电台 · 深夜频率」+「96.5 MHz · 80 BPM · D minor」；右上 `T+{t:.3f}s · 第 {幕}/5 条` + 当前幕名（取该幕强调色）；其下 4 个拍点圆点（当前拍取幕强调色，其余 `rgba(255,255,255,0.22)`）。
- **R3 时钟**：播放时 `t += Δt`（毫秒，`Δt` 上限 250 ms）到 30000 自动停；滑杆拖动即暂停并定格；`Space` 播放/暂停，`←/→` 步进 ∓100 ms；重播回到 0 并播放；暂停/拖动时释放音频。

## 第二轮需求（v2 · 乐谱与字幕条）

- **R4 包络（`synth-spec.md` §2）**：`pad` 用 `vel·min(min(1, u/0.18), min(1, (dur−u)/0.28))` 梯形窗；`bass/kick/snare/hat/arp` 用 `vel·e^(−3x)·(1−x)`（x = 时效/时长）；各类型取当前时刻所有事件的最大值 `L.pad…L.arp`；`audioRms(t) = sqrt((0.9·L.pad)² + (0.6·L.bass)² + (0.8·L.kick)² + (0.55·L.snare)² + (0.25·L.hat)² + (0.4·L.arp)²)`。
- **R5 字幕条调度（`caption-spec.md` §2）**：`sceneIndexAt(t) = min(4, ⌊t/6⌋)`；每条字幕条有 `t_in / t_out / enter / exit`：`barState(t,b)` 分 `hidden / in / hold / out` 四相，入场 `p=(t−t_in)/enter` 取 `easeOutCubic`，退场 `p=(t−t_out)/exit` 取 `easeInOutCubic`，`t ≥ t_out+exit` 回到 `hidden`。五条字幕条都只在自己的 6 s 幕内出现（`t_out + exit ≤ 幕末`）。
- **R6 五条字幕条（逐条见 `caption-spec.md` §3–§5）**：
  1. 台标条（0–6 s）：`rect [64,364,640,96]`，左擦除入场（`clip` 宽 `w·e`）、淡出；徽标「台标」、标题「星港电台」40 px、副标 `STAR HARBOR RADIO · 96.5 MHz`、右侧 `FM 96.5` 等宽 30 px。
  2. 主持名牌条（6–12 s）：`rect [64,356,500,110]`，左滑入（`dx=−46(1−e)`、`alpha=e`）、淡出；珊瑚色圆形头像「林」、标题「林听澜」36 px、副标 `主持人 · HOST · 23:00–01:00`。
  3. 正在播出条（12–18 s）：`rect [64,360,760,100]`，下沉入场（`dy=−20(1−e)`）、淡出；标题「星港夜航 · 第 42 期」34 px、副标 `STAR HARBOR NIGHT FLIGHT · EP.42`、右侧 `EP.42`、底部节目进度线（填充比 `(t−t_in)/(t_out−t_in)`，青色）。
  4. 来电字幕条（18–24 s）：`rect [64,346,800,124]`，居中展开（`clip` 以条中心向两侧展开）、淡出；卡拉 OK 标题「今晚的港口，风有一点大。」40 px 共 12 字格，第 i 格在 `karaoke[i].t` 时刻点亮为强调色（未亮 `rgba(244,239,226,0.38)`）；副标「听众 07 · 直播来电」。
  5. 收台落版条（24–30 s）：`rect [170,364,620,100]`，上浮入场（`dy=16(1−e)`）、下沉淡出（`alpha=1−e`、`dy=10·e`）；居中标题「晚安，星港」40 px、副标 `GOOD NIGHT, STAR HARBOR · 明晚 23:00 再见`、底部 92 px 强调色短线；无左侧竖条。
- **R7 刻度滚条（图层 `ticker`）**：顶部频率刻度（y=100，x 40→920 映射 88–108 MHz）：滚动细刻度（步距 11 px、`offset=(18t) mod 11`）、每 4 MHz 主刻度与标签、96.5 处琥珀色三角指针与标签；底部滚动字幕带（y 506–540，`rgba(4,8,18,0.90)` 底 + 顶边线，文本 `星港电台 · 深夜频率 96.5 MHz · 正在直播 · 星港夜航 第 42 期 · 来电 07 · 晚安，星港 · ` 以 64 px/s 左移，周期 `P = round(measureText(文本).width + 40)` = 530 px，`tickerOffset(t) = (64t) mod P`，平铺 3 份实现无缝）。
- **R8 信号层（图层 `signal`）**：48 根信号谱柱（x=54+18k，宽 6，底 y=500，高 `2+30·bandEnv(k,t)`，`bandEnv` 见 `synth-spec.md` §3，>0.55 转琥珀色否则青色）；每个拍点从塔顶 (150,148) 扩散信号环（`age∈[0,0.85]`，`r=8+92p`，alpha `0.50(1−p)`）；信标光晕（半径 34，`0.50·L.kick+0.10`）；最后叠加「能量光晕」（`lighter` 合成，径向渐变心 (480,300) 半径 600：`rgba(255,196,120, 0.30·mix)` → 55% `rgba(255,150,90, 0.12·mix)` → 透明，`mix=clamp01(audioRms/0.9)`），使画面整体亮度跟随音频能量。
- **R9 声音（Web Audio，无采样）**：`audio.js` 按 `score.json` 实时排程：pad=三角波 + 0.16 s 起音 + 梯形窗（每音 0.055 增益）；bass=正弦 0.20；arp=方波短促（起音 5 ms，0.05）；kick=正弦 128→42 Hz 指数下滑 0.30 s（0.42）；snare/hat=种子 20261231 噪声 buffer 经低通（截频 2200/6500）与指数衰减；主增益 0.5，静音置 0。从暂停/拖动位置继续时只排程 `t ≥ 当前` 的事件。浏览器缺 AudioContext 时不报错。

## 第三轮需求（v3 · 确定性、导出与边界）

- **R10 离线确定性自检（`?verify=1`）**：不依赖真实时钟，同步循环 900 帧（`t = i/30 s`），逐帧 `renderFrame → frameStats`（每 11 个像素采样：平均亮度 0–1 + FNV-1a 8 位哈希），聚合哈希与亮度、RMS 序列；输出 JSON 到 `#verify-out` 与 `window.__verifyResult`：`{frames:900, fps:30, durationMs:30000, bpm:80, beats:40, scenes:5, bars:5, corr, maxPeakOffsetMs, aggHash, lumMean, rmsMean, lumMin, lumMax}`。`corr` = 亮度序列与 `audioRms(t)` 序列的 Pearson 相关系数（要求 ≥ 0.85）；`maxPeakOffsetMs` = 每拍（除第 0 拍）±60 ms 窗口内亮度峰值与拍点的最大偏差（要求 ≤ 33.34 ms，即 1 帧内）。两次运行 `aggHash` 必须相同。
- **R11 导出与边界**：导出 WebM 用 `canvas.captureStream(30)` + `MediaRecorder`（vp9→vp8→webm 取首个支持；结束时下载 `starport-radio-captions.webm` 并在状态行显示大小；不支持时状态行提示，不抛错）；`?t=` 超界夹到 [0,30000]；`?diag=1` 输出诊断块（state / resourceHosts / counts / texts / frameHash / lum / canvas / errors）；`?clean=1` 隐藏顶栏、控制条与页脚。

## 环境与约束

1. 零依赖：原生 HTML/CSS/JS；无 npm、无音频库、无采样、无位图、无 CDN、无外部字体；`file://` 与 `python -m http.server` 都能跑。
2. 不得修改 `inputs/`；`solution/data.js` 由 `tools/build_data_js.py` 从 `score.json` + `cue-sheet.json` 生成且完全一致。
3. 画面和音频都必须只由 `score.json` + `cue-sheet.json` + 固定种子决定，不允许 `Math.random()` / `Date.now()` 参与渲染。

## 打磨记录（Round 2 · 参考成品美术层与验收扩充）

> 详见仓库根 `IMPROVEMENTS.md`；此处只列对 R1–R11 的**增补**，不改变任何既有契约。

- **R2 增补（夜景细节）**：星点闪烁 `starAlpha(i,t)`、月亮 6 处月海 `MOON_CRATERS`、双层山脊 `ridgeY(x,k)`、海岸雾、2 个浮标红灯、x=880 灯塔（塔身 + 摆动光束）；HUD 顶部新增 `ON AIR` 灯（`onAirAlpha(t) = 0.45 + 0.55·L.kick`）与 5 段章节条（`chapterState(t)`）。
- **R5 / R6 增补（字幕条细节）**：面板内描边、顶部高光、斜向光泽扫过、右上注册刻度、主持头像外圈、入场生长细线；顶部徽标（tab）按 `chipProgress(t,b)` 领先面板入场（72% 入场进度到位）；卡拉 OK 字下新增连续下划条（`karaokeProgress(t)`，每字 0.375 s）。
- **R10 增补（验收）**：`tools/verify.py` 断言 73 → 88 条，新增 5 个美术层纯函数的 Python 独立复算、`visuals.js` / `audio.js` 无随机源、Tab 焦点顺序与 2px 焦点环、两次加载截图 SHA-256 一致、设计资产尺寸、曝光范围与「文档 ↔ 实测」一致性；参考帧 / 海报 / 参考图已同步重拍。
- **未变**：`score.json`、`cue-sheet.json`、`data.js`、`audio.js`、`app.js`、`index.html`、`styles.css`；`tickerPeriod = 530 px`。
