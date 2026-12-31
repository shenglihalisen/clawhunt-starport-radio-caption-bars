# 字幕条规格（Caption Spec）

字幕条是本单的主角：5 幕 × 6.0 s，每幕恰有一条字幕条上场。全部数据在 `cue-sheet.json`，本文件说明字段含义、时间轴规则、通用版式与五条字幕条各自的逐帧画法。

## 1. `cue-sheet.json` 字段

`meta`：`station 星港电台`、`station_en STAR HARBOR RADIO`、`dial 96.5 MHz`、`dial_freq 96.5`、`dial_min 88`、`dial_max 108`、`program 星港夜航`、`episode 42`、`host 林听澜`、`caller 听众 07`、`scene_sec 6.0`、`scenes 5`、`seed 20261231`、`bpm 80`。

`scenes[5]`：`{index, key, label, t0, t1, accent}`，`key ∈ ident / host / now / caller / signoff`，`t0 = 6(i−1)`、`t1 = 6i`。

`bars[5]`：`{id, scene, kind, tab, enter_mode, exit_mode, t_in, t_out, enter, exit, rect:[x,y,w,h], accent, title, sub, badge, karaoke?}`。

| id | scene | kind | tab | 入场（enter 秒 / 模式） | 退场（exit 秒 / 模式） | t_in | t_out | rect [x,y,w,h] | accent |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 1 | ident | 台标 | 0.45 / wipe-left | 0.35 / fade | 0.45 | 5.55 | [64, 364, 640, 96] | `#ffcf6e` |
| 2 | 2 | host | 主持 | 0.45 / slide-left | 0.35 / fade | 6.45 | 11.55 | [64, 356, 500, 110] | `#ff7a6b` |
| 3 | 3 | now | 正在播出 | 0.45 / drop | 0.35 / fade | 12.45 | 17.55 | [64, 360, 760, 100] | `#5fd8e8` |
| 4 | 4 | caller | 来电 | 0.45 / grow-center | 0.35 / fade | 18.45 | 23.55 | [64, 346, 800, 124] | `#ffcf6e` |
| 5 | 5 | signoff | 收台 | 0.45 / rise | 0.45 / sink | 24.45 | 29.35 | [170, 364, 620, 100] | `#c7b3ff` |

## 2. 时间轴规则（可独立复算）

```
sceneIndexAt(t) = min(4, max(0, floor(t / 6)))            t ∈ [0, 30]
easeOutCubic(p)    = 1 − (1−p)³
easeInOutCubic(p)  = p < 0.5 ? 4p³ : 1 − (−2p+2)³ / 2
barState(t, b):
  t < t_in                 → hidden, p=0, e=0
  t < t_in + enter         → in,   p=(t−t_in)/enter, e=easeOutCubic(p)
  t ≤ t_out                → hold, p=1, e=1
  t < t_out + exit         → out,  p=(t−t_out)/exit,  e=easeInOutCubic(p)
  否则                      → hidden, p=0, e=0
```

- `in` 相：`e` 是入场进度（0→1）；`out` 相：`e` 是退场进度（0→1），整条字幕条乘 `alpha = 1 − e`。
- 每条字幕条的 `t_out + exit ≤ 6·scene`，即幕切时上一条已完全退场，不与下一条重叠。

## 3. 通用版式

坐标系为 960×540 画布像素，原点左上。字体栈：UI = `"Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif`；等宽 = `Consolas, "Courier New", monospace`。正文色 `#f4efe2`，副标 `rgba(196,210,232,0.86)`。

| 部件 | 规则 |
|---|---|
| 面板 | `roundRect(x, y, w, h, r=12)`，纵向渐变 `rgba(12,22,44,0.94) → rgba(7,13,28,0.93)`，描边 1 px `accent@45%`（内缩 0.5） |
| 面板细节（Round 2） | 内描边 `roundRect(x+4.5, y+4.5, w−9, h−9, r=8)` 1 px `accent@13%`；顶部高光 `fillRect(x+16, y+1.5, w−32, 1)` `rgba(255,255,255,0.08)`；斜向光泽：`clip` 面板后 `sx = x − 90 + ((t − t_in)·170) mod (w+180)`，宽 92 px 线性渐变 `rgba(255,255,255, 0 → 0.06 → 0)` 铺满面板 |
| 左侧竖条 | 除 `signoff` 外：`roundRect(x+12, y+14, 8, h−28, r=4)`，`accent` 实色 |
| 右侧注册刻度（Round 2） | 除 `signoff` 外：折线 `(x+w−20, y+9) → (x+w−10, y+9) → (x+w−10, y+15)`，`accent@55%`，线宽 1.5 |
| 底部生长细线（Round 2） | `ident / host / caller`：`roundRect(x+40, y+h−11, max(2, (w−80)·e), 2, r=1)` `accent@55%`（`e` 为入场进度；退场时保持 1） |
| 顶部徽标（tab） | `roundRect(x+16, y−28, tw, 24, r=7)`，`tw = 20 + 16·len(tab)`，`accent` 实色；文字 700 13px UI、`#0b1222`，居中于 `(x+16+tw/2, y−15.5)`；**在面板绘制之后单独绘制**，进度 `chipProgress(t,b)`：`in` 相 `easeOutCubic(clamp01(p/0.72))`（72% 入场进度即到位），位移模式与面板一致（slide-left `dx=−46(1−eC)` / drop `dy=−20(1−eC)` / rise `dy=16(1−eC)`），`out` 相 `alpha=1−e`（sink 时 `dy=10e`），`hidden` 为 0 |
| 标题 | 700 UI，`#f4efe2`，左对齐 / 落版与卡拉 OK 除外见下 |
| 副标 | 600 等宽，`rgba(196,210,232,0.86)` |

## 4. 五条字幕条逐条画法

**1 · 台标条 ident**（`rect [64,364,640,96]`）
- 标题「星港电台」700 40px UI，左对齐于 `(x+40, y+38)`；
- 副标 `STAR HARBOR RADIO · 96.5 MHz` 600 13px 等宽于 `(x+42, y+72)`；
- 右上 `FM 96.5` 800 30px 等宽、`accent`、右对齐于 `(x+w−26, y+42)`。

**2 · 主持名牌条 host**（`rect [64,356,500,110]`）
- 圆形头像：圆心 `(x+66, y+55)`，半径 28，`accent` 实色，内字「林」700 26px UI、`#160c0a`，居中于 `(x+66, y+56)`；外圈 `arc(x+66, y+55, 32.5)` 2 px `accent@35%`（Round 2）；
- 标题「林听澜」700 36px UI，左对齐于 `(x+112, y+42)`；
- 副标 `主持人 · HOST · 23:00–01:00` 600 12.5px 等宽于 `(x+114, y+78)`。

**3 · 正在播出条 now**（`rect [64,360,760,100]`）
- 标题「星港夜航 · 第 42 期」700 34px UI 于 `(x+40, y+37)`；
- 副标 `STAR HARBOR NIGHT FLIGHT · EP.42` 600 12.5px 等宽于 `(x+42, y+68)`；
- 右侧 `EP.42` 700 18px 等宽、`accent`，右对齐于 `(x+w−28, y+40)`；
- 进度线：轨道 `roundRect(x+40, y+h−17, w−80, 5, r=2.5)` `rgba(255,255,255,0.14)`；填充宽 `(w−80)·clamp01((t−t_in)/(t_out−t_in))`（≥5 px 才画），`accent`。

**4 · 来电字幕条 caller（卡拉 OK）**（`rect [64,346,800,124]`）
- 12 个字格：`今 晚 的 港 口 ， 风 有 一 点 大 。`；时刻（秒）`19.5, 19.875, 20.25, 20.625, 21.0, 21.0, 21.375, 21.75, 22.125, 22.5, 22.875, 22.875`（标点与前一汉字同刻；10 个汉字各占 0.375 s，起点 19.5 s = 第 26 拍）；
- `karaokeLit(b, t) = #{i : karaoke[i].t ≤ t}`；第 i 格 `i < lit` 用 `accent`，否则 `rgba(244,239,226,0.38)`；
- 文字 700 40px UI，起点 `(x+40, y+48)`，逐格 `x += measureText(ch).width` 推进；
- 卡拉 OK 下划条（Round 2）：`uw = Σ measureText(ch).width`（整句宽），`fillW = Σ measureText(ch).width · clamp01((t − karaoke[i].t)/0.375)`，`karaokeProgress(t) = Σ clamp01((t − karaoke[i].t)/0.375)`（0→12）；先画底轨 `roundRect(x+40, y+73, uw, 2, r=1)` `rgba(255,255,255,0.12)`，再在 `fillW > 1` 时画 `roundRect(x+40, y+73, fillW, 2, r=1)` `accent`（`out` 相随面板整体乘 `alpha`）；
- 副标「听众 07 · 直播来电」600 12.5px 等宽于 `(x+42, y+98)`。

**5 · 收台落版条 signoff**（`rect [170,364,620,100]`，无左侧竖条）
- 居中标题「晚安，星港」700 40px UI 于 `(x+w/2, y+40)`（`textAlign=center`）；
- 居中副标 `GOOD NIGHT, STAR HARBOR · 明晚 23:00 再见` 600 12.5px 等宽于 `(x+w/2, y+72)`；
- 底部短线（Round 2 随入场生长）：`roundRect(x+w/2 − 46·e, y+h−14, max(2, 92·e), 3, r=1.5)` `accent`（`e` 为入场进度；退场时取 1 保持满宽）。

## 5. 入场 / 退场运动表（`e` 来自 `barState`）

| 模式 | 变换 |
|---|---|
| wipe-left | `clipRect(x, y−34, w·e, h+44)`（从左向右擦出）；徽标不在 `clip` 内，由 `drawTab` 按 `chipProgress` 领先绘制 |
| slide-left | `dx = −46(1−e)`，`alpha = e`；徽标 `dx = −46(1−eC)`，`alpha = eC` |
| drop | `dy = −20(1−e)`，`alpha = e`；徽标 `dy = −20(1−eC)`，`alpha = eC` |
| grow-center | `clipRect(x + w/2 − (w/2)·e, y−34, w·e, h+48)`（以条中心向两侧展开）；徽标按 `chipProgress` 领先淡入 |
| rise | `dy = 16(1−e)`，`alpha = e`；徽标 `dy = 16(1−eC)`，`alpha = eC` |
| fade（退场） | `alpha = 1 − e`（徽标同步 `1 − e`） |
| sink（退场） | `alpha = 1 − e`，`dy = 10·e`（徽标同步 `dy = 10e`） |

`eC = chipProgress(t, b)`：`in` 相取 `easeOutCubic(clamp01(p/0.72))`，`hidden` 为 0，其余（`hold` / `out`）为 1。徽标在 `drawBar` 末尾、`ctx.restore()` 之后单独绘制，因此不会随面板一起被 `clip` 截断。

## 6. 图层与 HUD

- 图层 `bars` 关闭时不画任何字幕条；`ticker` / `signal` 与 HUD 的画法见 `../audio/synth-spec.md` §3–§5。
- 右上 HUD 第二行的幕名（台标条 / 主持名牌条 / 正在播出条 / 来电字幕条 / 收台落版条）与第三行拍点圆点取当前幕 `accent`。

## 7. 可复算函数与参考实测

页面暴露 `window.MVVIS.{sceneIndexAt, barState, karaokeLit, tickerOffset, easeOutCubic, easeInOutCubic, bandEnv, audioRms, levels, frameStats}` 与 Round 2 美术层 `window.MVVIS.{STARS, chapterState, starAlpha, karaokeProgress, onAirAlpha, chipProgress}`，以及 `window.__mv.{setT, frameStats, …}`；`tools/verify.py` 以 Python 独立复算并比对：`sceneIndexAt` 9 边界全等，`barState` 5 条 × 5 采样相位一致且 `e` 偏差 < 1e-9，`karaokeLit` 8 点全等（t=18.0→0、19.5→1、19.874→1、19.875→2、21.0→6、22.875→12、23.8→12），`chapterState` 8 点全等，`starAlpha` 6 星 × 3 时刻偏差 < 1e-12，`karaokeProgress` 8 点偏差 < 1e-12（t=18.0→0、19.5→0、19.6875→0.5、20.4→2.4、21.0→4、22.875→10、23.8→12、29.9→12），`onAirAlpha` 6 点偏差 < 1e-12，`chipProgress` 5 条 × 5 采样偏差 < 1e-9；`tickerOffset(t) = (64t) mod 530` 5 点一致。
