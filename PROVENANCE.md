# 来源与授权（Provenance & Licensing）

本题包内所有文件均为本单原创或由本仓库脚本生成；不含第三方素材、采样音频、第三方代码、真实数据或个人信息。整体 MIT 许可（见 `LICENSE`），允许用于 AI 模型的训练、评测与改写加工。

| 文件 / 目录 | 来源 | 许可证 | 可用于训练 / 评测 / 改写 |
|---|---|---|---|
| `task/brief.md`、`inputs/audio/synth-spec.md`、`inputs/captions/caption-spec.md`、`rubric.md`、`README.md`、`ACCEPTANCE.md`、`PROVENANCE.md`、`IMPROVEMENTS.md` | 本单原创撰写 | MIT | 是 |
| `inputs/audio/score.json` | `tools/gen_score.py` 生成：固定和弦进行（Dm Bb F C ×2 + Gm A）、固定 MIDI 音高与节奏模板，全程无随机数 | MIT | 是 |
| `inputs/captions/cue-sheet.json` | `tools/gen_score.py` 生成：固定 5 幕时间轴、5 条字幕条几何与文案、固定卡拉 OK 字格（19.5 s 起每 0.375 s） | MIT | 是 |
| `solution/data.js` | `tools/build_data_js.py` 由 `score.json` + `cue-sheet.json` 机械打包（完全一致） | MIT | 是 |
| `solution/index.html`、`styles.css`、`visuals.js`、`audio.js`、`app.js` | 本单原创手写；Web Audio 合成、Canvas 渲染、确定性哈希全部自写，无任何库 | MIT | 是 |
| `inputs/design/frames/t_*.png`、`poster.png`、`reference.png` | 由 `tools/capture_frames.py` 驱动 `solution/` 在 `?clean=1&t=T` 下 960×540 截图（整页参考图 1440×900）生成，可重跑 | MIT | 是 |
| `evidence/shot_1440.png`、`shot_768.png`、`shot_390.png`、`verify_t*.png` | `tools/verify.py` 生成 | MIT | 是 |
| `tools/gen_score.py`、`tools/build_data_js.py`、`tools/capture_frames.py`、`tools/verify.py` | 本单原创；仅 Python 标准库（`verify.py` 另用 Pillow、websocket-client） | MIT | 是 |

## 明确不存在的内容

- 无外部网络请求：`solution/` 下 `html/js/css` 不含 `http://` / `https://` 引用。
- 无音频采样：所有声音由 Web Audio 振荡器与种子噪声 buffer 现场合成；无位图素材（参考帧为自截图）。
- 无第三方库 / 字体 / 框架：Canvas 文字使用系统字体栈与 `Consolas/等宽`。
- 无真实机构、频率、人物或节目：「星港电台 / 深夜频率 / 96.5 MHz / 星港夜航 / 林听澜 / 听众 07」均为虚构示例，不含任何既有作品的旋律、文案或标识。

## 许可摘要（MIT）

允许免费使用、复制、修改、合并、发布、分发、再许可及销售副本，须保留版权与许可声明。软件按「原样」提供，不附带任何担保。
