# 交接說明 / handoff

## 作者與專案

- 作者：王紫鈺
- 課程：電腦輔助設計2（D3）
- 專案：廟埕之上 / Above the Temple Court（澳門氹仔舊城）
- Skill：`taipa-heritage-view`
- 版本：1.0.0
- 日期：2026-12-02

## 目前狀態

| 項目 | 狀態 |
|---|---|
| 四張 PNG（Plan / AXO / Elevation / Perspective） | 完成，2000px 級 |
| `verify`（尺寸、sha256、geometryHash、人物數） | 全 PASS |
| T1 正常 | PASS |
| T2 日落 + 換機位 | PASS，幾何 hash 不變 |
| T3 缺模型 / 壞 JSON / 缺 view | PASS，exit 2，無假圖 |
| 剖面 | 未做（沒有剖切線稿） |
| GitHub remote | 待上傳（見下方指令） |

## 輸入版本（不可混用）

- 模型：`examples/input/model.3dm`
- 模型 SHA256：`c13c6fea6b5dd9983321f156412efe0c6fb3bddbf9b1656d87b723e61fee2148`
- 視圖：`examples/input/views/*.json`
- 前期對照：`examples/input/base/9.24_ai_render.jpg`（不參與幾何）
- 幾何 hash：`7b46e8918b3349ed365515f0d538cd3bc1edd9f1815853a0de802430205e7851`

## 第一次接手：三步

```bash
npm install
npm run render:all
npm run verify
```

若 `verify` 不是全 PASS，先看 `examples/output/*.json` 的 `outputSha256` 與 `geometryHash`，不要直接改圖。

## 成功調用原句

```text
$taipa-heritage-view 讀取 examples/input/model.3dm 與 views/axo.json，
保留廟宇、燈塔、廟埕位置，輸出 2000×1500 PNG 與 run.json。
```

CLI 入口：

```bash
node scripts/render.mjs \
  --input examples/input/model.3dm \
  --view examples/input/views/axo.json \
  --out examples/output/02_axo.png \
  --width 2000 --height 1500 --ss 2
```

## 檢查重點

1. `geometryHash` 在四張圖中必須相同。
2. Plan 的人物是 2D 符號；其他圖種是 3D 人物。
3. 人物腳底：`0.82`（地面）或 `6.82`（+6.8m 平台）。
4. AXO 的 `clipY=6` 只切量體，不切人物/樹/地面。
5. Perspective 是貼近人的機位；燈塔與塔頂在畫面外，這是刻意裁切。

## 已知失敗與未完成

- 沒有剖面。
- 北向 +Y 是假設。
- Perspective 的 4 個 anchors 只有廟宇在畫面內；若需要全部入鏡，加一個 `perspective-wide.json`（eye 更遠、fov 更大），不要改原本的貼近人視角。
- 無關請求（例如「寫展簽」）尚未接入對話測試；CLI 測試只覆蓋檔案缺項。

## 下一條測試口令

```text
使用 $taipa-heritage-view，讀 examples/input/model.3dm，
用 tests/input/axo_sunset.json 出 tests/output/T2_axo_sunset.png，
檢查 geometryHash 是否等於 7b46e891…，並報告人物是否仍站在 +6.8m 平台。
```

## 上傳 GitHub

在 GitHub 建一個**空的 public repository**（不要勾 README / .gitignore / license），然後：

```bash
git remote add origin https://github.com/<your-account>/taipa-heritage-view.git
git branch -M main
git push -u origin main
```

推送後把 `git rev-parse --short HEAD` 的結果填回 README 與 PPT 封面。
