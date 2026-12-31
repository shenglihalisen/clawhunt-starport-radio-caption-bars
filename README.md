# 星港电台 · 30 秒字幕条程序化视频 — Visual Coding 题包（代码生成视频 · 字幕条 · 中等 · #03505）

![首屏截图（1440×900，?t=21000 来电字幕条）](evidence/shot_1440.png)

![768px](evidence/shot_768.png) · ![390px](evidence/shot_390.png)

一道完整的 Visual Coding 创意编程评测题：给定一份 80 BPM、10 小节、158 个事件的合成乐谱与一份 5 幕字幕条调度表（cue-sheet），要求用**原生 Web Audio 实时合成 + Canvas 逐帧渲染**做出 960×540、30 fps、900 帧（30.0 s）的「星港电台 · 深夜频率」字幕条节目包装：台标条 → 主持名牌条 → 正在播出条 → 来电字幕条（卡拉 OK 逐字点亮）→ 收台落版条，每幕 6.0 s（2 小节），并提供定格、三图层开关、WebM 导出与 900 帧离线确定性自检。

四部分齐全：**原始需求**（`task/brief.md`）· **输入素材**（`inputs/`）· **参考成品**（`solution/`）· **验收 rubric**（`rubric.md`）。题号 #03505，场景「代码生成视频 · 字幕条 · 中等」。

## 验收标准 → 文件映射

| 验收标准 | 对应文件 | 说明 |
|---|---|---|
| 1. 四部分齐全，放一个仓库 | `task/brief.md` · `inputs/` · `solution/` · `rubric.md` | 本 README 顶部即入口；`ACCEPTANCE.md` 为逐条自查 |
| 2. 参考成品干净环境可启动运行、与需求逐条对应 | `solution/index.html` + `visuals.js` + `audio.js` + `app.js` + `styles.css` + `solution/README.md` 的 R1–R11 对照表 | 零依赖静态页：`python -m http.server 8080 --directory solution`，或 `file://` 直接打开 |
| 3. rubric 对视觉 / 功能 / 定量各有可判定条件 | `rubric.md` | 视觉 V1–V5、功能 F1–F6、定量 Q1–Q7，全部「是 / 否」+ 复核方法 + 期望值 + 反向检查 |
| 4. 素材来源与授权（覆盖训练并允许改写） | `PROVENANCE.md` · `LICENSE` | 全部自建 / 自生成（合成乐谱、调度表，无采样、无位图素材）；MIT；逐文件来源表 |
| 5. 属指定场景与题型、不与其他单重复 | `task/brief.md` 第 1 行 · 本 README | 台名「星港电台」、5 条字幕条结构、D 小调和弦进行与卡拉 OK 时间格均为本单原创；编号 #03505 |

## 目录结构

```
starport-radio-caption-bars/
├─ README.md                       本文件
├─ ACCEPTANCE.md                   五条验收标准逐条自查
├─ IMPROVEMENTS.md                 迭代打磨记录（Round 2：根因 / 改动 / 复验 / 回滚）
├─ task/brief.md                   原始需求 R1–R11，三轮演进
├─ inputs/
│  ├─ audio/score.json             乐谱：80 BPM、10 小节、40 拍点、158 事件（pad/bass/kick/snare/hat/arp）
│  ├─ audio/synth-spec.md          包络、audioRms/bandEnv、图层与画面公式、?verify=1 自检契约
│  ├─ captions/cue-sheet.json      字幕条调度表：5 幕 × 6.0 s、5 条字幕条的入出场与几何、卡拉 OK 12 字格
│  ├─ captions/caption-spec.md     每条字幕条的版式、文案、入场/退场运动与逐帧规则
│  ├─ design/frames/t_3000.png … t_27000.png   5 张 960×540 参考关键帧（每幕一条）
│  ├─ design/poster.png            海报（= t_21000 来电字幕条）
│  └─ design/reference.png         1440×900 整页参考截图
├─ solution/                       零依赖参考成品
│  ├─ index.html                   顶栏 + 960×540 画布 + 控制条（播放/重播/滑杆/时间码/静音/三图层/导出/状态）
│  ├─ styles.css                   深色主题、.clean 模式
│  ├─ visuals.js                   renderFrame(ctx,t,layers) 纯函数渲染 + 包络/audioRms/bandEnv/调度逻辑/frameStats + Round 2 美术层纯函数
│  ├─ audio.js                     Web Audio 排程合成（无采样；噪声 buffer 种子 20261231）
│  ├─ app.js                       rAF 时钟、控件、verifyRun（900 帧离线）、exportWebm、window.__mv、diag
│  ├─ data.js                      由 inputs/ 的 score.json + cue-sheet.json 生成
│  └─ README.md                    R1–R11 对照表 + 启动说明
├─ tools/
│  ├─ gen_score.py                 乐谱 + 字幕条调度表生成器
│  ├─ build_data_js.py             两个 JSON → solution/data.js
│  ├─ capture_frames.py            重拍 5 张参考关键帧、海报与整页参考图（CDP，960×540）
│  └─ verify.py                    验收脚本（独立复算 + 两次 900 帧自检 + 关键帧像素比对 + 交互 + 键盘 + 三档视口 + 文档一致性）
├─ evidence/                       三档视口截图与关键帧复验图
├─ rubric.md                       评分器（V / F / Q 三表 + 反向检查）
├─ PROVENANCE.md · LICENSE         来源、授权、MIT
└─ verification-evidence.json      自动验收实测输出
```

## 五条字幕条（每幕 6.0 s）

| 幕 | 时间 | 字幕条 | 入场 → 退场 | 内容 |
|---|---|---|---|---|
| 1 | 0–6 s | 台标条 | 0.45 s 左擦除 → 5.55 s 淡出 | 徽标「台标」·「星港电台」· `STAR HARBOR RADIO · 96.5 MHz` · 右侧 `FM 96.5` |
| 2 | 6–12 s | 主持名牌条 | 6.45 s 左滑入 → 11.55 s 淡出 | 圆形头像「林」·「林听澜」· `主持人 · HOST · 23:00–01:00` |
| 3 | 12–18 s | 正在播出条 | 12.45 s 下沉入场 → 17.55 s 淡出 | 「星港夜航 · 第 42 期」· `STAR HARBOR NIGHT FLIGHT · EP.42` · 底部进度线 |
| 4 | 18–24 s | 来电字幕条 | 18.45 s 居中展开 → 23.55 s 淡出 | 卡拉 OK 逐字点亮「今晚的港口，风有一点大。」（12 字格，19.5 s 起每 0.375 s 一格）·「听众 07 · 直播来电」 |
| 5 | 24–30 s | 收台落版条 | 24.45 s 上浮 → 29.35 s 下沉淡出 | 「晚安，星港」· `GOOD NIGHT, STAR HARBOR · 明晚 23:00 再见` |

## 启动（参考成品）

```sh
cd solution && python -m http.server 8080     # http://127.0.0.1:8080/
```

URL 参数：`?t=21000` 定格、`?clean=1` 只留画布、`?verify=1` 900 帧离线自检、`?diag=1` 诊断 JSON。

## 验收（一键复现）

```sh
python tools/verify.py          # 全量（含两次 900 帧自检，约 45–90 s，视机器而定）
python tools/verify.py --layout # 只检查必需路径
python tools/capture_frames.py  # 可选：重拍 5 张参考关键帧、海报与整页参考图
```

依赖：Python 3.10+、`pillow`、`websocket-client`、本机 Chromium 内核浏览器（Edge / Chrome，可用 `VERIFY_BROWSER` 指定路径）。
成功时末行打印 `ALL CHECKS PASSED (88/88)`，并覆盖写入 `verification-evidence.json`。

最近一次结果：**88 / 88 通过**（见 `verification-evidence.json` 的 `summary` 字段）。

## 关键实测数字

| 项 | 实测 |
|---|---|
| 乐谱 | 80 BPM · 10 小节（Dm Bb F C ×2 + Gm A）· 40 拍（k×0.75 s）· 158 事件（pad 10 / bass 20 / kick 20 / snare 20 / hat 40 / arp 48）· 总长 30.0 s |
| 字幕条调度表 | 5 幕 × 6.0 s · 5 条字幕条（入 0.45 s，出 0.35 s，落版出 0.45 s）· 卡拉 OK 12 字格（19.5 s 起，0.375 s/格）· 刻度滚条周期 530 px、64 px/s |
| 离线自检（`?verify=1`） | 900 帧 / 30 fps / `corr = 0.9609`（阈值 ≥ 0.85）/ `maxPeakOffsetMs = 16.67`（≤ 33.34）/ `aggHash = 153cecdf` / `lumMean 0.1373`、`rmsMean 0.4288`、`lumMin 0.0849`、`lumMax 0.1842` |
| 确定性 | 两次完整 900 帧运行 `aggHash = 153cecdf` 完全相同；两次独立加载 `?clean=1&t=9000` 截图 SHA-256 相同 |
| 关键帧逐像素 | `t=3000 / 9000 / 15000 / 21000 / 27000 ms` 与参考帧相似度 **1.00000**（960×540，0 像素不匹配） |
| 交互与键盘 | 播放 0.6 s → t ≈ 600.0 ms；暂停冻结；滑杆 12000 → `12.000s`；三图层开关各自改变帧哈希；静音 / Space / ←→ / 重播 / `?t` 夹取 / `?clean=1` 全过；真实按 Tab 顺序 `播放 → 重播 → 滑杆 → 静音 → 字幕条 → 刻度滚条 → 信号层 → 导出`，首个焦点 `outline: solid 2px`（offset 2px） |
| 视口 | 1440 / 768 / 390 无横向溢出（scrollWidth == innerWidth）、截图非空（灰度标准差 32.25 / 32.98 / 38.91） |
| 文档一致性 | README / ACCEPTANCE 中的 `aggHash / corr / lumMean` 与本次实测逐项相等；`IMPROVEMENTS.md` 记录 Round 2 根因与改动 |

## 打磨记录

- **Round 2（当前）**：见 [IMPROVEMENTS.md](IMPROVEMENTS.md)。根因是初版美术层偏平、字幕条缺「正在播出」语义与连续进度、验收未覆盖新美术层与键盘可达性；本轮新增港口中景层次（山脊 / 海岸雾 / 灯塔光束 / 浮标 / 月海 / 星点闪烁）、HUD 的 ON AIR 灯与 5 段章节条、面板内描边 / 高光 / 光泽扫过 / 注册刻度、卡拉 OK 连续下划条、徽标领先入场（`chipProgress`），断言 73 → 88 条；乐谱、音频、时间轴与 R1–R11 契约未变。

## 几个取舍

- 调度表独立于乐谱：`score.json` 只管声音（158 事件），`cue-sheet.json` 只管 5 条字幕条的入出场、几何与卡拉 OK 字格；两者都只由固定规则生成，没有随机数。
- 字幕条是「可复算的契约」：每条字幕条的 `rect`、`t_in/t_out`、`enter/exit`、文案与强调色都写在 `cue-sheet.json`，`tools/verify.py` 用 Python 独立复算 `barState / karaokeLit / sceneIndexAt / tickerOffset` 与页面结果逐项比对；Round 2 美术层的 `chapterState / starAlpha / karaokeProgress / onAirAlpha / chipProgress` 同样由 Python 独立复算。
- 卡拉 OK 的标点不单独占格：`，` 与 `口` 同刻、`。` 与 `大` 同刻（12 字格、10 个汉字各占 0.375 s）。
- 台名、频率、主持人、节目与听众均为虚构示例，不对应任何真实电台、频率或人物。

## 已知边界

- 导出 WebM 为浏览器端 `captureStream + MediaRecorder` 尽力而为：不支持的环境只在状态行提示，不抛错；无头验证只断言入口存在与可调用。
- 画面文字使用系统字体栈（Segoe UI / PingFang SC / Microsoft YaHei / Consolas）：跨平台字形宽度可能略有差异，关键帧参考图为 Windows + Chromium 截图。
- `?verify=1` 的 `corr / aggHash` 依赖浏览器绘制结果；同一浏览器两次一致（已验证），不同浏览器内核可能有末位差异。

## 说明

- 5 幕由 `cue-sheet.json` 的 `scenes` 决定：`sceneIndexAt(t) = min(4, ⌊t/6⌋)`；每条字幕条只在所属幕内出现。
- 图层：`bars`（字幕条）、`ticker`（顶部频率刻度 + 底部滚动字幕带）、`signal`（48 根信号谱柱 + 塔顶拍点信号环 + 能量光晕）；HUD（含 ON AIR 灯与 5 段章节条）与港口夜景（含山脊 / 灯塔 / 浮标 / 月海 / 闪烁星点）始终绘制。
- 缓动只有 `easeOutCubic`（入场）和 `easeInOutCubic`（退场）两条。
- 全部文案与时间见 `inputs/captions/cue-sheet.json`。

> 逐条验收自查：[ACCEPTANCE.md](ACCEPTANCE.md)
