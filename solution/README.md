# solution/ — 参考成品（星港电台 · 30 秒字幕条程序化视频）

零依赖静态站：原生 HTML + CSS + JavaScript；音频 Web Audio 实时合成、画面 Canvas 逐帧渲染，均只读 `data.js` 中的乐谱（`window.SCORE`）与字幕条调度表（`window.CUES`）以及固定种子。

## 启动

```sh
cd solution && python -m http.server 8080   # 打开 http://127.0.0.1:8080/
```

URL：`?t=21000`（定格毫秒）、`?clean=1`（只留画布）、`?verify=1`（900 帧离线自检，结果在 `#verify-out`）、`?diag=1`。

## 文件与职责

| 文件 | 职责 |
|---|---|
| `index.html` | 顶栏、960×540 画布、控制条（播放/重播/滑杆/时间码/静音/三图层/导出）、页脚、`#verify-out` |
| `styles.css` | 深色主题、控制条布局、`.clean` 模式（隐藏 DOM 控件，仅 960×540 画布）、`:focus-visible`、`prefers-reduced-motion` |
| `visuals.js` | `window.MVVIS`：种子静态场景（`STARS/FAR/NEAR/WINDOWS/GLINTS/MOON_CRATERS`）、包络 `envOf/maxEnv`、`audioRms`、`bandEnv`、`renderFrame(ctx,t,layers)`、`frameStats`（亮度 + FNV）、`sceneIndexAt / barState / karaokeLit / tickerOffset / tickerPeriod`、缓动 `easeOutCubic / easeInOutCubic`、Round 2 美术层 `chapterState / starAlpha / karaokeProgress / onAirAlpha / chipProgress` |
| `audio.js` | `window.MVAUDIO`：`scheduleFrom(tSec)` 按乐谱排程 Web Audio（pad/bass/arp/kick/snare/hat，噪声 buffer 种子 20261231）、`stop`、`setMuted` |
| `app.js` | 状态与 URL、rAF 时钟、播放/暂停/重播、滑杆与键盘、三图层与静音、`exportWebm`（captureStream + MediaRecorder）、`verifyRun`（900 帧自检）、`window.__mv`、诊断块 |
| `data.js` | `window.SCORE` + `window.CUES`：由 `tools/build_data_js.py` 从两个 JSON 生成（完全一致） |

## R1–R11 需求 → 实现位置

| 需求 | 实现位置 |
|---|---|
| R1 画布与布局 | `index.html`（`<canvas width="960" height="540">`、`.hud` 控件与 3 个 `.layer` chip）；`styles.css`（`#stage{max-width:960px}`、`body.clean` 规则） |
| R2 港口夜景与 HUD | `visuals.js` 顶部 LCG(20261231) 生成的 `STARS/FAR/NEAR/WINDOWS/GLINTS/MOON_CRATERS`、`BUOYS`、`ridgeY(x,k)`、`starAlpha(i,t)`、`onAirAlpha(t)`、`drawBackdrop`（天空、闪烁星点、月亮光晕 + 月海、双层山脊、海岸雾、剪影、亮窗、海面、光带、浮标、灯塔光束 + 塔身、无线电塔与信标）、`drawHud`（左上台名、右上时间码 / 幕名 / 拍点圆点、顶部 ON AIR + 5 段章节条 `chapterState`） |
| R3 时钟 | `app.js` `tick / play / pause / stopAtEnd`、`scrub` input、`keydown`（Space / ← / →）、`btn-replay` |
| R4 包络与音频代理 | `visuals.js` `envOf`、`maxEnv`、`levels(t)`、`audioRms(t)` |
| R5 字幕条调度 | `visuals.js` `sceneIndexAt`、`easeOutCubic`、`easeInOutCubic`、`barState`、`chipProgress`；`drawBar` 的 phase→运动映射（wipe-left / slide-left / drop / grow-center / rise / fade / sink）与 `drawTab`（徽标领先入场）；面板内描边 / 顶部高光 / 光泽扫过 / 注册刻度 / 入场生长细线 |
| R6 五条字幕条 | `visuals.js` `drawBar` 的 `ident / host / now / caller / signoff` 五个分支；卡拉 OK 用 `karaokeLit(bar, t)` 逐格点亮、`measureText` 累加宽度，`karaokeProgress(t)` 驱动连续下划条（底轨 + `accent` 填充） |
| R7 刻度滚条 | `visuals.js` `drawTicker`、`tickerPeriod()`（530 px）、`tickerOffset(t)`；96.5 指针带径向光晕 |
| R8 信号层 | `visuals.js` `drawSignal`：`bandEnv` 48 根谱柱、拍点信号环、信标光晕、`lighter` 能量光晕（`mix = clamp01(audioRms/0.9)`） |
| R9 声音 | `audio.js` `scheduleFrom`：pad 三角波、bass 正弦、arp 方波、kick 128→42 Hz、snare/hat 噪声低通；跳过 `ev.t < t−0.02` 的事件；`stop()` 关闭 ctx |
| R10 自检 | `app.js` `verifyRun()`（900 帧、`frameStats`、`audioRms`、Pearson、拍点对齐、`aggHash`、scenes/bars 计数）→ `#verify-out` 与 `window.__verifyResult` |
| R11 导出与边界 | `app.js` `exportWebm()`、`clamp` 夹取 `?t=`、`writeDiag()`（`?diag=1`）、`body.clean` 由 `?clean=1` 切换 |

## 验证

```sh
python tools/verify.py
```

脚本以本目录为 docroot 在 `127.0.0.1:8089` 起服务，共 88 条断言：两次运行 `?verify=1` 断言 900 帧 / 相关系数 / 拍点对齐 / 聚合哈希一致；用独立 Python 复算 `audioRms`、`bandEnv`、`sceneIndexAt`、`barState`、`karaokeLit`、`tickerOffset` 与 Round 2 美术层 `chapterState`、`starAlpha`、`karaokeProgress`、`onAirAlpha`、`chipProgress` 并与页面比对；对 5 张关键帧做 960×540 逐像素比对，另断言两次独立加载截图 SHA-256 相同；在真实页面测播放 0.6 s、暂停冻结、滑杆 12000、三个图层 chip 各自改哈希、静音、Space、←/→、重播、`?t` 夹取、`?clean=1`、音频支持标志，并用 CDP 真实按 8 次 Tab 校验焦点顺序与 2px 焦点环；三档视口截图查溢出与诊断块；最后校验设计资产尺寸与文档 ↔ 实测数值一致。结果写入仓库根 `verification-evidence.json`。

Round 2 打磨的根因、改动与复验对照见仓库根 `IMPROVEMENTS.md`。
