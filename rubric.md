# 验收 rubric（可判定 是 / 否）

> 一键复现：`python tools/verify.py`（以 `solution/` 为 docroot 起 `http://127.0.0.1:8089`，CDP 设视口）。数据 / 公式由独立 Python 复算并与页面 `?verify=1` 自检结果、`MVVIS.audioRms / bandEnv / sceneIndexAt / barState / karaokeLit / tickerOffset` 及 5 张参考帧逐项比对。末行 `ALL CHECKS PASSED (73/73)` 即通过。
> 复现环境：Python 3.10+（标准库 + Pillow + websocket-client），Chromium 内核浏览器（Edge / Chrome）。

## 一、视觉（Visual）

| 编号 | 达标条件（是 / 否） | 复核方法 / 期望 |
|---|---|---|
| V1 | 版式完整：顶栏（「FM」品牌块 + 标题「星港电台 · 30 秒字幕条程序化视频」+ 规格副标 + 徽章）、960×540 画布、控制条（播放 / 重播 / 滑杆 / 时间码 / 静音 / 三图层开关 / 导出 WebM / 状态行）、页脚 | 目检 `inputs/design/reference.png`（= `evidence/shot_1440.png`，`?t=21000`）：区块齐全、无遮挡 |
| V2 | 港口夜景可辨：夜空渐变 + 90 颗星 + 月亮光晕；两排剪影 + 琥珀亮窗；海面 24 条倒影光带；x=150 无线电塔剪影 + 红色信标；S1 可见拍点信号环 | 目检 `t_3000.png`、`t_15000.png`：层次清晰、色彩协调 |
| V3 | 画布内 HUD：左上「星港电台 · 深夜频率」与「96.5 MHz · 80 BPM · D minor」；右上 `T+21.000s · 第 4/5 条` + 幕名「来电字幕条」（琥珀色）；4 个拍点圆点当前拍高亮 | 目检 `t_21000.png`（T+21.000s · 第 4/5 条）与 `t_9000.png`（第 2/5 条 · 主持名牌条，珊瑚色） |
| V4 | 字幕条版式与运动：五条字幕条各自的位置、徽标、左侧竖条（落版无）、标题字号层级、强调色正确；入场运动可辨（左擦除 / 左滑入 / 下沉 / 居中展开 / 上浮）；卡拉 OK 已亮字为琥珀色、未亮为低透明度 | 目检 5 张关键帧：`t_3000`（台标条）· `t_9000`（主持名牌条）· `t_15000`（正在播出条 + 进度线）· `t_21000`（来电字幕条）· `t_27000`（收台落版条）；比例与位置合理 |
| V5 | 响应式：1440 / 768 / 390 三档无横向滚动条、画布等比缩放不裁切；`?clean=1` 仅留 960×540 画布 | `evidence/shot_1440.png` `shot_768.png` `shot_390.png`；三档 `scrollWidth == innerWidth`；`?clean=1&t=…` 截图恰为 960×540 |

## 二、功能（Functional）

| 编号 | 达标条件（是 / 否） | 复核方法 / 期望 |
|---|---|---|
| F1 | 播放 / 暂停：点播放后 `t` 按真实时间推进（0.6 s → t≈600 ms），暂停后 `t` 冻结；到 30000 自动停 | verify `interaction.play_pause`：实测 0.6 s 后 t ≈ 600.0，暂停 0.3 s 不变 |
| F2 | 时间轴：滑杆（step 10 ms）拖到 12000 → `t=12000`、时间码 `12.000s`；`←/→` 键 ∓100 ms；`Space` 播放/暂停；重播回 0 并播放 | verify：`scrub` → `{t:12000, tc:"12.000s"}`；箭头 13500 → 13600 → 13500；`Space` 两次切换 playing true→false；重播 `t==0` 且播放中 |
| F3 | 图层开关：三个 chip（字幕条 / 刻度滚条 / 信号层）独立切换 `aria-pressed` 与画面；每个关闭后帧哈希改变、再点恢复 | verify：在 t=13500 逐一点击 → flag=false、`aria-pressed="false"`、`h0≠h1` |
| F4 | 静音：点静音按钮切换 `aria-pressed` 与音频主增益（0 / 0.5），状态在 `state.muted` 同步 | verify：点后 `muted=true`、`aria-pressed="true"` |
| F5 | 导出 WebM：控件存在且可调用 `__mv.exportWebm`；浏览器缺 `captureStream`/`MediaRecorder` 时在状态行提示而不抛错 | verify 检查 `typeof exportWebm === "function"` 与 `#btn-export` 存在；源码无未捕获抛错路径 |
| F6 | 音频与边界：`__mv.audioSupported` 为真（Chromium）；暂停 / 拖动释放 AudioContext，从任意 `t` 播放只排程 `ev.t ≥ t` 的事件；`?t` 超界夹到 [0,30000] 并显示 `?diag=1`、`?clean=1` 状态 | verify：`audioSupported` 真；`?t=99999 → 30000`、`?t=-500 → 0`；`clean=1` 时 topbar/hud/footer `display:none`；`diag.errors=[]` |

## 三、定量（Quantitative）

全部由 `tools/verify.py` 独立复算 / 读取 `#verify-out` 与参考帧比对。

| 编号 | 达标条件（是 / 否） | 期望值（实测） |
|---|---|---|
| Q1 | 乐谱结构：bpm 80、10 小节、拍长 0.75 s、小节 3.0 s、总长 30.0 s、调性 D minor、种子 20261231；40 个拍点位于 `k·0.75 s` | 全部相等（±1e-12） |
| Q2 | 事件统计：158 个；pad 10 / bass 20 / kick 20 / snare 20 / hat 40 / arp 48；`0 ≤ t < 30` 且 `t+dur ≤ 30`；每 pad 恰 3 个音；arp 音域 60–96；进行 10 个和弦；按 (t, 类型序) 排序；kick 落在 1/3 拍、snare 落在 2/4 拍 | 全过；`data.js` 与两个 JSON 完全相等 |
| Q3 | 字幕条调度表：5 幕 × 6.0 s 连续覆盖 0–30；5 条字幕条 id/顺序/类型正确；每条 `t_out + exit ≤ 幕末`；`rect` 在 960×540 且底 ≤ 476；enter 0.45 s、exit 0.35 s（落版 0.45 s）；卡拉 OK 12 字格拼出句子、时刻单调、落在 0.375 s 网格、首格 ≥ 入场完、末格 ≤ `t_out`、标点与前一汉字同刻；强调色合法且与所属幕一致 | 全过 |
| Q4 | 独立复算一致：`audioRms(t)` 6 点、`bandEnv(k,t,levels(t))` 6×3 点与 Python 复算偏差 < 1e-9；`sceneIndexAt` 9 边界全等；`barState` 5 条 × 5 采样相位一致且 `e` 偏差 < 1e-9；`karaokeLit` 8 点全等；`tickerOffset(t) == (64t) mod 530`（周期 300–900） | 最大偏差 < 1e-9；周期 530 px |
| Q5 | `?verify=1` 自检：`frames=900`、`fps=30`、`durationMs=30000`、`bpm=80`、`beats=40`、`scenes=5`、`bars=5`、`corr ≥ 0.85`、`maxPeakOffsetMs ≤ 33.34`、`aggHash` 8 hex、`lumMean∈[0.05,0.6]` | 实测 `corr 0.9641`、`maxPeakOffsetMs 16.67`、`aggHash 39a81b04`、`lumMean 0.1347`、`rmsMean 0.4288`、`lumMin 0.0833`、`lumMax 0.1819` |
| Q6 | 确定性：`?verify=1` 连续两次完整运行 `aggHash`（与 `corr`）完全相同 | `39a81b04` == `39a81b04` |
| Q7 | 关键帧逐像素：`?clean=1&t=3000/9000/15000/21000/27000` 截图与 `inputs/design/frames/t_*.png` 相似度 ≥ 0.985（960×540，通道差 > 12 记为不匹配）；工程一致性：`solution/` 无 `http(s)://` 外链；console error == 0；资源仅来自 127.0.0.1；标记 / 样式断言（lang、viewport、aria-label、3 个图层 chip、7 个按钮、`:focus-visible`、`prefers-reduced-motion`）全过 | 实测 5 帧相似度均为 **1.00000**（0 像素不匹配）；73/73 全绿 |

## 四、反向检查（空壳 / 错误实现必须不通过）

- 画面不读乐谱（只按固定节拍闪烁）→ `corr` 掉到 0.85 以下（无 pad/bass/arp 结构），Q5 失败。
- 用 `Math.random()` 画星点或滚条 → 两次 `?verify=1` 的 `aggHash` 不同，Q6 失败；关键帧也不可能 1.0 相似。
- 信号谱柱用固定高度 → `corr` 大幅下降（亮度不再跟随音频包络），Q5 失败；V4 的谱柱对比失败。
- 卡拉 OK 不按 `karaoke[].t` 点亮（整句同亮或全亮）→ `karaokeLit` 复算不一致，Q4 失败；`t_21000` 帧不匹配，Q7 失败。
- 字幕条不按 `barState` 出入场（一直显示 / 幕切后还残留）→ `barState` 复算失败（Q4），5 张关键帧的 V4 目检不通过。
- 刻度滚条周期写死为任意值而非 530 px → `tickerOffset` 复算或滚条接缝可见，Q4 / V2 失败。
- `audioRms` 用错系数（如漏掉 pad 或 kick 的权重）→ Q4 数值偏差超过 1e-9，失败。
- 音频只排程所有事件而不看 `t`（从 t=12 s 播放仍响 0 s 的音）→ 可闻错位；F6 的「只排程 ev.t ≥ t`」失败。
- `?verify=1` 跑 900 帧但 `aggHash` 只哈希最后一帧 → 结果与独立重跑不一致或无法检测单帧改动，Q6 失败。

## 五、修订边界

- 价格覆盖：全部交付物 + 3 轮修订 + 验收答疑。
- 不计为缺陷：主观审美微调；未在 brief 中要求的额外能力（MP4 转码、多语言字幕、真实音频输入、后台曲库）。
