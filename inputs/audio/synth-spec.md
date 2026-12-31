# 合成与画面规格（Synth & Visual Spec）

本文件只管**声音、信号层、刻度滚条层与 HUD**；字幕条版式与运动见 `../captions/caption-spec.md`；港口夜景见 `task/brief.md` R2。

## 1. 乐谱（`score.json`）

`meta`：`bpm 80`、`bars 10`、`beats_per_bar 4`、`beat_sec 0.75`、`bar_sec 3.0`、`duration_sec 30.0`、`progression ["Dm","Bb","F","C","Dm","Bb","F","C","Gm","A"]`、`key "D minor"`、`seed 20261231`。
`beats`：40 个拍点 `k·0.75 s`。`events`：158 个，字段 `{t, type, note|notes, vel, dur}`，类型计数 pad 10 / bass 20 / kick 20 / snare 20 / hat 40 / arp 48。

| 类型 | 时刻与音高 | vel / dur |
|---|---|---|
| pad | 每小节起点，和弦三音（Dm 62 65 69 / Bb 58 62 65 / F 60 65 69 / C 55 60 64 / Gm 55 58 62 / A 57 61 64） | 0.48 / 3.0 |
| bass | 每小节第 1 拍根音（Dm 38 / Bb 34 / F 41 / C 36 / Gm 43 / A 33）、第 3 拍根音 +7 | 0.62 / 0.62；0.50 / 0.55 |
| kick | 每小节第 1、3 拍 | 0.82 / 0.30 |
| snare | 每小节第 2、4 拍 | 0.55 / 0.22 |
| hat | 每拍后半拍（4×0.5 拍） | 0.26 / 0.10 |
| arp | 第 5–10 小节（0 基 4–9），八分音符 8 个/小节，音型索引 `[0,1,2,1,0,2,1,2]` → 和弦音 +12，第 7、8 个再 +12 | 0.34 / 0.28 |

所有事件 `0 ≤ t < 30` 且 `t+dur ≤ 30`，按 `(t, 类型顺序 pad,bass,kick,snare,hat,arp)` 排序。arp 音域 67–93。

## 2. 包络与音频代理（画面与自检共用）

```
pad :  u = t − ev.t ;  u∉[0,dur] → 0 ;  env = vel · min( min(1, u/0.18), min(1, (dur−u)/0.28) )
其他:  u = t − ev.t ;  u∉[0,dur] → 0 ;  x = u/dur ;  env = vel · e^(−3x) · (1 − x)
L.type(t) = max over events of that type of env(ev, t)      (type ∈ pad,bass,kick,snare,hat,arp)
audioRms(t) = sqrt( (0.9·L.pad)² + (0.6·L.bass)² + (0.8·L.kick)² + (0.55·L.snare)² + (0.25·L.hat)² + (0.4·L.arp)² )
```

## 3. 信号层（图层 `signal`，绘制顺序：谱柱 → 拍点信号环 → 信标光晕 → 能量光晕）

| 元素 | 规则 |
|---|---|
| 信号谱柱 | 48 根，x = 54 + 18k（k=0..47），宽 6，底边 y=500，高 `2 + 30·bandEnv(k,t)`；`bandEnv > 0.55` 时 `rgba(255,207,110,0.82)`，否则 `rgba(95,216,232,0.66)` |
| bandEnv | `clamp01( 0.45·L.pad·(0.60+0.40·sin(0.55k+1.2t)) + 0.80·L.bass·((k%6)<2 ? 1 : 0.25) + 0.50·L.arp·((k%4)==1 ? 1 : 0.2) + 0.45·L.snare·((k%2)==0 ? 1 : 0.3) + 0.15·L.hat )` |
| 拍点信号环 | 每个拍点 b：`age∈[0,0.85]`，`p=age/0.85`，圆心 (150,148)，半径 `8+92p`，线宽 `2(1−p)+0.5`，色 `rgba(255,207,110, 0.50(1−p))` |
| 信标光晕 | 径向渐变 (150,148) r=34：`rgba(255,107,95, 0.50·L.kick+0.10)` → 透明 |
| 能量光晕 | `mix=clamp01(audioRms(t)/0.9)`，`lighter` 合成，径向渐变心 (480,300) 半径 600：`rgba(255,196,120, 0.30·mix)` → 55% `rgba(255,150,90, 0.12·mix)` → 透明，铺满 960×540 |

## 4. 刻度滚条层（图层 `ticker`）

| 元素 | 规则 |
|---|---|
| 刻度基线 | y=100，x 40→920 线性映射 `88–108 MHz`：`dialX(f) = 40 + (f−88)/20·880` |
| 滚动细刻度 | 步距 11 px，`offset = (18t) mod 11`，从 `y=96` 到 `y=100`，`rgba(150,176,214,0.16)` |
| 主刻度与标签 | `f = 88, 92, 96, 100, 104, 108`：竖线 `y=92..100` `rgba(176,194,222,0.55)`，标签等宽 10 px 居中于 `(dialX(f), 83)` `rgba(176,194,222,0.80)` |
| 96.5 指针 | `dx = dialX(96.5) = 414`：琥珀色三角 `(dx,99)-(dx−6,89)-(dx+6,89)`，标签「96.5」等宽粗体 12 px 居中于 `(dx, 114)` |
| 底部滚动字幕带 | 底 `rgba(4,8,18,0.90)` 覆盖 y 506–540 + 顶边线 `rgba(150,176,214,0.22)`；文本 `星港电台 · 深夜频率 96.5 MHz · 正在直播 · 星港夜航 第 42 期 · 来电 07 · 晚安，星港 · `（600 13px UI 字体，`rgba(196,210,232,0.82)`，垂直居中 y=524）；周期 `P = round(measureText(文本).width + 40)` = 530 px；`tickerOffset(t) = (64t) mod P`；在 `x = 40 − off + k·P`（k=−1,0,1）各画一份 |

## 5. 画布内 HUD（始终绘制，不属于任何图层开关）

- 左上：`星港电台 · 深夜频率`（600 15px UI，`rgba(232,238,250,0.93)`，左边距 26、y=24）；`96.5 MHz · 80 BPM · D minor`（600 12px 等宽，`rgba(170,188,216,0.82)`，y=46）。
- 右上（右对齐，右边距 24）：`T+{t:.3f}s · 第 {idx+1}/5 条`（600 13px 等宽，y=24）；当前幕名（600 12.5px UI，该幕强调色，y=46）；4 个拍点圆点（r=4，圆心 `(W−30−(3−i)·14, 66)`，当前拍 `i = ⌊t/0.75⌋ mod 4` 用该幕强调色，其余 `rgba(255,255,255,0.22)`）。

## 6. `?verify=1` 自检契约

900 帧循环：`renderFrame(ctx, i/30, {bars:true,ticker:true,signal:true})` → `frameStats(ctx)`（每 11 像素采样：平均亮度 `lum∈[0,1]`、FNV-1a 32 位哈希 8 hex）→ `audioRms(i/30)`。`aggHash` = 对 900 个 8 位帧哈希逐字符做 FNV-1a。`corr` = Pearson(lum[], rms[])。`maxPeakOffsetMs` = max over beats[1..39] of |argmax_{|t−b|≤0.06} lum − b|·1000。结果写入 `#verify-out`（JSON）与 `window.__verifyResult`。

参考实测：`corr 0.9641`，`maxPeakOffsetMs 16.67`，`aggHash 39a81b04`，`lumMean 0.1347`，`rmsMean 0.4288`，`lumMin 0.0833`，`lumMax 0.1819`。
