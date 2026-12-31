# 打磨记录（IMPROVEMENTS）· 星港电台 · 30 秒字幕条程序化视频（#03505）

本文件记录参考成品与验收的迭代打磨：每一轮写清**根因**、**改了什么**、**复验结果**与**回滚方式**。
Round 1 为首个提交；Round 2 为本次提交（`main` 只前进、不改写历史，平台已提交的 v1 交付保留不动）。

## Round 2 · 美术层与验收深度（verify 73/73 → 88/88）

### 1. 根因

1. **画面美术层偏平**：Round 1 的港口夜景只有渐变 + 星点 + 月亮圆盘 + 两排剪影 + 光带，缺中景层次（山脊、灯塔光束、浮标）与月亮表面细节；星点不闪烁，画面有静态贴片感。
2. **字幕条缺少「正在播出」语义与连续进度**：HUD 只有左上台名、右上时间码 / 幕名 / 拍点圆点，看不出「此刻 On Air」与整支片子进行到第几幕；卡拉 OK 只有字色整格跳变（`karaokeLit`），没有逐字连续填充；面板是纯渐变换算，缺内描边 / 高光 / 光泽扫过 / 注册刻度；顶部徽标（tab）与面板同帧出现，入场没有层次。
3. **验收覆盖有缺口**：Round 1 的 73 条断言没有覆盖新增美术层的任何纯函数，也没有实测键盘可达性（Tab 顺序与 `:focus-visible` 焦点环）、截图字节级确定性、设计资产尺寸，以及「文档写的数字 == 本次实测」的一致性——文档里的 `aggHash / corr / lumMean` 可能与代码漂移。

### 2. 改了什么

#### A. 画面美术层（`solution/visuals.js`，全部是 `t` 的纯函数；不改时间轴 / 乐谱 / 调度表 / 音频）

| 元素 | 实现 | 公式 / 参数 |
|---|---|---|
| 星点闪烁 | `starAlpha(i,t)` | `STARS[i].a · 0.78 · (0.72 + 0.28·sin(0.9t + 1.7i))` |
| 月亮月海 | `MOON_CRATERS`（6 个，LCG 尾流生成） | `(806+cosθ·ρ, 92+sinθ·ρ)`，`ρ=√rand·17`，`r=2.2+4.0·rand`；`clip` 在半径 27 圆盘内，`rgba(214,196,158,0.55)`；外圈 1 px `rgba(255,255,255,0.12)` |
| 双层山脊 | `ridgeY(x,k)`（k=0/1，每 16 px 采样） | `392−(20+9sin(0.011x+0.6)+5sin(0.027x+2.1))` 色 `#0e1a36`；`392−(10+6sin(0.016x+3.4)+3sin(0.041x+1.2))` 色 `#0b1528` |
| 海岸雾 | 线性渐变 y 322→396 | `rgba(70,104,160, 0 → 0.16)` |
| 浮标红灯 | `BUOYS=[{612,404,0.4},{318,408,2.2}]` | `a=0.30+0.50·(0.5+0.5sin(1.6t+ph))`，r=2.6，海面倒影 2×10 px `a·0.32` |
| 灯塔光束 | `LIGHT_X=880, LIGHT_Y=326`，`lighter` 合成 | `rotate(π+0.55sin(0.55t))`，渐变三角 `(0,−2)→(240,±20)`，`rgba(255,230,176, 0.26→0.09→0)` |
| 灯塔塔身 | 锥体 + 顶帽 + 灯室 + 灯点 | `(880±9,396)→(880±5,332)` 色 `#0a1426`；顶帽 `#0c1830`；灯点 r=3 `#ffe6b0` |
| 96.5 指针光晕 | 径向渐变 `(dx,94)` r=26 | `rgba(255,207,110, 0.30 → 0)` |
| ON AIR 指示灯 | `onAirAlpha(t)` | `0.45 + 0.55·L.kick`；红点 (362,24) r=4 `rgba(255,107,95,·)` + `ON AIR` 700 11px 等宽 `rgba(255,150,140,0.90)` |
| 5 段章节条 | `chapterState(t)` | `rr(428+35i, 22, 30, 4, r=2)`：当前幕 `accent`、已过 `accent@35%`、未到 `rgba(255,255,255,0.16)` |
| 面板内描边 + 顶部高光 | `drawBar` | 内缩 4.5 px 圆角 8 `accent@13%`；`fillRect(x+16, y+1.5, w−32, 1)` `rgba(255,255,255,0.08)` |
| 斜向光泽扫过 | `drawBar`（clip 在面板内） | `sx = x − 90 + ((t − t_in)·170) mod (w+180)`，宽 92 px 线性渐变峰值 `rgba(255,255,255,0.06)` |
| 右上注册刻度 | `drawBar`（非落版） | 折线 `(x+w−20,y+9)→(x+w−10,y+9)→(x+w−10,y+15)` `accent@55%` 1.5 px |
| 主持头像外圈 | `drawBar` host | `arc(x+66,y+55,32.5)` `accent@35%` 2 px |
| 卡拉 OK 下划条 | `karaokeProgress(t)` + 逐字 `measureText` | 底轨 `rr(x+40,y+73,uw,2,1)` `rgba(255,255,255,0.12)`；连续填充 `fillW = Σ cw·clamp01((t−t_k)/0.375)`，`accent` |
| 入场生长细线 | `drawBar` | 台标 / 主持 / 来电底部 `rr(x+40, y+h−11, max(2,(w−80)·e), 2, 1)` `accent@55%`；落版底部短线宽 `92·e` |
| 徽标领先面板 | `chipProgress(t,b)` + `drawTab` | `in` 相 `easeOutCubic(clamp01(p/0.72))`（72% 入场进度即到位），位移与面板同模式；在面板绘制后单独绘制 |

`window.MVVIS` 新增导出：`STARS, chapterState, starAlpha, karaokeProgress, onAirAlpha, chipProgress`。静态种子流前 5 条调用顺序不变，`MOON_CRATERS` 追加在其后，港口布局逐像素不变。

#### B. 验收脚本（`tools/verify.py`，73 → 88 条断言，+15）

| # | 新增断言 | 说明 |
|---|---|---|
| 1 | `timeline: chapterState(t) equals Python replica at 8 sample times` | 新增 `chapter_state_py`，8 个采样全等 |
| 2 | `twinkle: starAlpha(i,t) equals Python replica (6 stars x 3 times)` | 6 颗星 × 3 时刻，偏差 < 1e-12 |
| 3 | `karaoke: karaokeProgress(t) equals Python replica at 8 sample times (0..12)` | 连续填充 0→12，偏差 < 1e-12 |
| 4 | `onair: onAirAlpha(t) equals Python replica 0.45 + 0.55*kick at 6 sample times` | 与 `levels(kick)` 独立复算一致 |
| 5 | `timeline: chipProgress(t,b) equals Python replica (5 bars x 5 samples)` | 25 个采样，偏差 < 1e-9 |
| 6 | `static: visuals.js uses no Math.random / Date.now / new Date` | 渲染纯函数静态守卫 |
| 7 | `audio: noise buffer is seeded 20261231 and audio.js calls no Math.random` | 音频确定性静态守卫 |
| 8 | `markup: layer chips start aria-pressed=true ... inside labeled groups` | 初始 `aria-pressed` 与分组标签 |
| 9 | `keyboard: Tab order is play → replay → scrub → mute → bars → ticker → signal → export with a 2px focus ring` | CDP 真实按 8 次 Tab，首个焦点 `solid 2px`、offset 2px |
| 10 | `assets: poster 960x540, reference 1440x900, five keyframes 960x540` | Pillow 读尺寸 |
| 11 | `verify: exposure sanity — 0.04 <= lumMin < lumMax <= 0.30 and 0.35 <= rmsMean <= 0.55` | 新美术层未过曝 / 未压暗 |
| 12 | `frames: two independent loads of ?clean=1&t=9000 give byte-identical PNG (sha256)` | 两次独立加载截图 SHA-256 相同 |
| 13 | `docs: README and ACCEPTANCE quote the measured aggHash / corr / lumMean` | 文档数字与本次实测一致（防漂移） |
| 14 | `docs: README, ACCEPTANCE, rubric and IMPROVEMENTS quote 88/88` | 断言总数一致 |
| 15 | `docs: IMPROVEMENTS.md records Round 2 root cause, art layer functions and the measured aggHash` | 本文件存在且含关键记录 |

`REQUIRED` 增至 33 条路径（新增 `IMPROVEMENTS.md`）；`EXPECTED_TOTAL = 88`。

#### C. 参考帧与文档

- `tools/capture_frames.py` 重拍 5 张关键帧（`inputs/design/frames/t_*.png`）、`poster.png`、`reference.png`（1440×900）。
- 文档同步新数值与新断言：`README.md`、`ACCEPTANCE.md`、`rubric.md`、`solution/README.md`、`PROVENANCE.md`、`task/brief.md`、`inputs/audio/synth-spec.md`、`inputs/captions/caption-spec.md`、本文件。

### 3. 复验结果（`python tools/verify.py`）

| 指标 | Round 1 | Round 2 | 说明 |
|---|---|---|---|
| 断言 | 73/73 | **88/88** | 新增 15 条全绿 |
| `corr`（亮度 vs `audioRms`） | 0.9641 | **0.9609** | 仍远高于阈值 0.85；能量光晕与音频路径未改，新增静态美术层令相关略降 |
| `maxPeakOffsetMs` | 16.67 | 16.67 | 拍点对齐不变（1 帧内） |
| `aggHash` | 39a81b04 | **153cecdf** | 美术层改变像素，哈希随之变化；两次运行仍相同 |
| `lumMean` | 0.1347 | **0.1373** | 星点闪烁 / 月海 / 灯塔光束令平均亮度略升 |
| `rmsMean` | 0.4288 | 0.4288 | 乐谱与 `audioRms` 未改，数值完全一致 |
| `lumMin` / `lumMax` | 0.0833 / 0.1819 | **0.0849 / 0.1842** | 曝光范围仍正常 |
| 5 帧相似度 | 1.00000 | 1.00000 | 参考帧与重拍同步，仍为 0 像素不匹配 |
| 三档视口灰度标准差 | 31.81 / 32.68 / 38.72 | **32.25 / 32.98 / 38.91** | 画面信息略增 |

### 4. 影响与回滚

- **未变**：`score.json`、`cue-sheet.json`、`data.js`、`audio.js`、`app.js`、`index.html`、`styles.css` 均未改动；乐谱、音频合成、时间轴（`sceneIndexAt / barState / karaokeLit / tickerOffset / tickerPeriod = 530 px`）与 R1–R11 契约保持一致。
- **变了**：`solution/visuals.js`（美术层 + 5 个新纯函数并导出到 `window.MVVIS`）、`tools/verify.py`、参考帧 / 海报 / 参考图、文档与 `verification-evidence.json`。
- **回滚**：`git revert <Round 2 提交>`，并把参考帧恢复到 Round 1（`git checkout <Round 1 提交> -- inputs/design`）。
