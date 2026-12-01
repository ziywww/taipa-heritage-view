---
name: taipa-heritage-view
description: 以固定的 Rhino .3dm 模型與 view.json 視圖規格，生成一致的 Plan、AXO、Elevation、Perspective PNG；包含 1.72m 人物、平面樹符號、日照陰影與可追溯的 run.json。適用於建築/城市設計的固定模型出圖與復測。
---

# taipa-heritage-view

## 我服務的任務

把同一個 Rhino 量體模型，轉成一組投影方式正確、人物尺度一致、可以重複重跑的建築圖。  
適用於建築與城市設計的**固定模型出圖**：平面、軸測、立面、透視。  
不是 AI 擴散生成，也不是照片級渲染；它是一個可檢查的**量體視覺化工具**。

## 什麼時候開始執行

使用者說出以下任一類需求時使用：

- 「用 $taipa-heritage-view 出圖，基地不變，出平面 / AXO / 立面 / 透視。」
- 「同一個 .3dm，換日照或機位，重新出一組圖。」
- 「幫我把 Rhino 模型出成有人的建築圖，並留下可重跑的紀錄。」

## 不適用

- 需要新增、修改或重建建築幾何（本 Skill 只讀取，不改模型）。
- 需要照片級材質、室內燈光、Path Tracing（請改用 Rhino / V-Ray / Enscape 等）。
- 只有一張圖片、沒有 .3dm 或可剖切模型時，不假造剖面。
- 需要 CAD 施工圖、尺寸標註、報批圖時，不適用。

## 使用前需要的材料

必要：

1. `model.3dm`：Rhino 模型。至少含 `Extrusion` 或可轉 Mesh 的實體。
2. `view.json`：本輪的視圖規格（相機、日照、人物、樹、裁切）。

選用：

- `base/*.png`：前期渲染或底圖，僅作對照，不參與幾何。
- `anchors`：要檢查的錨點（廟宇、燈塔、廟埕、塔樓），輸出會記錄投影後的螢幕座標。

## 必須保持 Fixed

- 建築輪廓、高度、樓層數與相對位置。
- 廟宇、廟埕平台、文化燈塔的平面位置與標高。
- 地面標高（`groundZ`）與模型單位（本專案以 1 unit = 1 m 計）。
- 同一組圖的 `geometryHash` 必須一致；換日照或機位不得改變幾何。

## 允許改變 Variable

- 相機方位、仰角、視野、正交高度、透視 eye/target。
- 太陽方位與高度、天空與環境光。
- 人物位置、朝向、數量；樹木位置與大小。
- 材質色、屋頂/立面分色、裁切面 `clipY`。
- 視覺語言：白模／剪影人物／平面描邊／是否放 3D 樹。
- 圖幅尺寸、supersampling、是否畫 CAD 底線。

## 執行步驟

### 1. 檢查環境

```bash
node --version        # >= 20
npm install
```

確認 `rhino3dm` 可讀取 `.3dm`。若失敗，停止並回報缺少的依賴，不要產生假圖。

### 2. 讀取輸入

讀 `model.3dm` 與 `view.json`。先驗證：

- 檔案存在；
- `view.type` 是 `ortho` 或 `perspective`；
- 透視圖有 `eye` 與 `target`。

缺任何一項，回報缺項並停止。

### 3. 去重與建立場景

- 只讀 `Extrusion`，轉為三角網格。
- 以 `bbox + mesh 頂點數/面數` 跨图层去重；同一幾何若重複，保留 `buildings01`，其次 `special site`、`01open space`、`default`。
- 建立地面、人物、樹木與陰影貼圖。

### 4. 出圖

```bash
node scripts/render.mjs \
  --input examples/input/model.3dm \
  --view examples/input/views/axo.json \
  --out examples/output/02_axo.png \
  --width 2000 --height 1500 --ss 2
```

一次出四張：

```bash
npm run render:all
```

### 5. 檢查

```bash
npm run verify
```

逐一打開 PNG，檢查：

- 圖種投影是否正確（Plan 俯視、Elevation 正投影、AXO 平行投影、Perspective 固定機位）。
- 人物腳底是否接在 `groundZ` 或平台面；高度是否為 1.72m。
- 廟宇、燈塔、廟埕、塔樓是否在同一位置；跨圖 `geometryHash` 是否一致。
- 輸出尺寸、sha256 是否與 `run.json` 一致。

### 6. 交付

每張 PNG 旁保留同名 `.json`，內含：

- 指令、輸入/輸出 sha256；
- `geometryHash`；
- 三角形數、人物數、樹木數；
- 相機、日照、錨點投影座標；
- 產生時間。

## 圖種規則

| 圖種 | 投影 | 人物 | 檢查 |
|---|---|---|---|
| Plan | 俯視正投影 | 平面符號（肩/頭/陰影），不畫 3D 站立人 | 北向、邊界、入口、廟埕與公共空間 |
| AXO | 平行投影 | 3D 人物，與量體同一投影方向 | 廟宇/燈塔不被切掉；`clipY` 只切量體，不切人物 |
| Elevation | 正投影 | 3D 人物，腳底接地面或平台 | 天空、地面線、人物尺度 |
| Perspective | 固定機位 | 3D 人物，近大遠小 | 機位、視線高度、遮擋關係 |

## 視覺語言（v1.1）

本 Skill 的預設輸出是**白色量體模型**，不是照片級渲染。這不是妥協，而是配合量體模型的表達方式：

- **象牙白量體 + 冷灰陰影 + 淡藍天空**：不假裝玻璃、石材或室內光。
- **3D 圖種不放樹**：AXO / Elevation / Perspective 只留人物；樹只留在 Plan，用樹冠符號。
- **人物是深炭色剪影**：1.72m，读尺度與活動，不是彩色公仔。
- **平面加奶油色屋頂描邊**：只描頂面邊界，讓相鄰量體分得開；不改幾何。
- **AXO 用 `clipY` 切南側量體**：切開 30m 板樓，露出 +6.8m 廟埕平台與空中花園；人物、樹、地面不切。
- **Perspective 用 46° 空中透視**：讓廟宇、燈塔、廟埕、塔樓四個 anchors 同時入鏡，不用人眼高度硬裁。

這些都屬於「可變」的表現層；`geometryHash` 必須保持不變。

## 人物規則

- 身高預設 1.72m；`height` 可調，但不得用來假造尺度。
- 腳底 `z` 必須等於支撐面：地面 `groundZ`，平台 `+6.8m`。
- Plan 使用 2D 符號；AXO / Elevation / Perspective 使用 3D 人物。
- 人物不得遮住廟宇正立面、入口或主要設計對象；必要時改位置，不改尺度。

## 做到什麼才算完成

- 四張 PNG 均为 2000px 級，能打開。
- `npm run verify` 全 PASS。
- 四張圖的 `geometryHash` 相同。
- 每張至少 5 個人物；Plan 的人物以符号表示。
- 3D 圖種不出現 3D 樹；Plan 的樹是平面符號。
- 廟宇、燈塔、廟埕、塔樓四個 anchors 都出現在畫面內（或明確說明被裁切）。
- `run.json` 的 sha256 與 PNG 一致。

## 出錯後怎麼處理

| 情況 | 處理 |
|---|---|
| 缺 `.3dm` | 停止，回報 `[error] input .3dm not found`，不產生 PNG。 |
| `view.json` 格式錯 | 停止，回報 JSON 錯誤行號；不套用預設值硬出圖。 |
| 缺 `type` / 透視缺 eye | 停止，回報缺少欄位。 |
| 工具（rhino3dm）載入失敗 | 停止，回報版本與安裝指令。 |
| 幾何為空 | 停止，回報 `0 solids`，請檢查图层或檔案。 |
| 人物浮空 / 穿地 | 修正 `z` 或支撐面，另存新版本；不要只移動畫面。 |

## 輸出命名

```text
examples/output/
  01_plan.png          + 01_plan.json
  02_axo.png           + 02_axo.json
  03_elevation.png     + 03_elevation.json
  04_perspective.png   + 04_perspective.json
```

## 依賴

- Node.js >= 20
- `rhino3dm` 8.35（OpenNURBS WASM）
- 不需要安裝 Rhino；`.3dm` 由 OpenNURBS 直接讀取。
- 若要做標註，可另加 `@napi-rs/canvas`，但本 Skill 的核心輸出不需要它。

## 測試與修訂

- `tests/test-log.md`：T1 正常、T2 變化、T3 缺項的實際紀錄。
- `tests/evidence/`：實際終端輸出與失敗訊息。
- `records/decision-log.md`：三次修訂與理由。
