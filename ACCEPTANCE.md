# 验收自查 / Acceptance checklist · 星港电台 · 30 秒字幕条程序化视频

场景：代码生成视频 · 字幕条 · 中等（#03505） · 题包目录：本仓库根 · 参考成品入口：`solution/index.html`

## 五条验收标准逐条对照

| 验收标准 | 对应物 | 自检方式 |
|---|---|---|
| 1. 四部分齐全，放一个目录 / 仓库 | `task/brief.md` · `inputs/` · `solution/` · `rubric.md` | 见 README 的目录结构与验收映射表 |
| 2. 参考成品干净环境可运行、与需求逐条对应 | `solution/index.html`（零依赖、无外链、无外部字体 / 图片） | 双击 `solution/index.html`，或 `cd solution && python -m http.server 8080`；`?t=21000` 定格，`?clean=1` 纯净画面；R1–R11 对照见 `solution/README.md` |
| 3. rubric 视觉 / 功能 / 定量各有可判定条件 | `rubric.md` 的 V1–V5 / F1–F6 / Q1–Q7 + 反向检查 | 每条都有 `tools/verify.py` 的断言名或复核步骤 |
| 4. 素材来源与授权（覆盖训练、允许改写） | `PROVENANCE.md` · `LICENSE`（MIT） | 无外部素材；乐谱与调度表由 `tools/gen_score.py` 生成 |
| 5. 属指定场景与题型、不与其他单重复 | `task/brief.md` 第 1 行 · README 第 1 行（场景 / 子题 / 难度 / 题号） | 题材「星港电台」、5 条字幕条（台标 / 主持名牌 / 正在播出 / 来电卡拉 OK / 收台落版）为本单原创 |

## 一键复验

```bash
python tools/verify.py    # 末行必须是 ALL CHECKS PASSED (73/73)
```

当前实测：**73 / 73** 条断言全部通过（详见 `verification-evidence.json` 的 `summary` 字段）。

## 内容深度（可核对的事实）

- 960×540 Canvas 2D，30.0 s / 900 帧 / 30 fps，5 幕 × 6.0 s，每幕一条字幕条（共 5 条）
- 纯函数 `renderFrame(ctx, t, layers)`：同一毫秒同一帧，无 `Math.random` / `Date.now`
- 乐谱：80 BPM、10 小节（Dm Bb F C ×2 + Gm A）、40 拍、158 事件（pad 10 / bass 20 / kick 20 / snare 20 / hat 40 / arp 48）
- 调度表：5 条字幕条（入 0.45 s、出 0.35 s、落版出 0.45 s）、卡拉 OK 12 字格（19.5 s 起每 0.375 s 一格）、刻度滚条 530 px 周期 @ 64 px/s
- 离线自检（`?verify=1`）：900 帧、`corr 0.9641`、`maxPeakOffsetMs 16.67`、`aggHash 39a81b04`（两次运行一致）、`lumMean 0.1347`
- 5 张分镜参考帧与 `?clean=1&t=` 实拍逐帧相似度均为 1.0000（0 像素不匹配）
- 独立复算：`audioRms`（6 点）、`bandEnv`（6×3 点）、`sceneIndexAt`（9 边界）、`barState`（5 条 × 5 采样）、`karaokeLit`（8 点）、`tickerOffset`（5 点）与 Python 复现一致
- 三档视口 1440 / 768 / 390：无横向溢出、截图非空；`?clean=1` 只剩 960×540 画布

## 已知边界

见 README 的「已知边界」小节；不影响上述验收条款。
