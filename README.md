# taipa-heritage-view

把同一個 Rhino 量體模型，變成四種投影正確、人物尺度一致、可以重複重跑的建築圖：  
**Plan · AXO · Elevation · Perspective**。

本倉庫是「電腦輔助設計2」期末作業的 Part II：一個可被教師复跑、可被測試、可被修訂的空間出圖 Skill。  
專案背景：澳門氹仔舊城，關帝廟與天后廟所在的 50 × 50m 街廓。

![Plan](examples/output/01_plan.png)
![AXO](examples/output/02_axo.png)
![Elevation](examples/output/03_elevation.png)
![Perspective](examples/output/04_perspective.png)

---

## 1. 任務

給定**同一個** `.3dm` 模型與 `view.json` 視圖規格，輸出：

- 2000px 級 PNG；
- 同名 `run.json`，記錄指令、輸入/輸出 sha256、幾何 hash、三角形數、人物數、錨點投影；
- 四張圖共用同一個 `geometryHash`，證明換機位/日照不會讓幾何漂移。

這個 Skill 不修改模型、不生成新建築、不做照片級材質。它解決的是**固定模型的投影一致性與可追溯性**。

## 2. 依賴

| 依賴 | 版本 | 用途 |
|---|---|---|
| Node.js | >= 20（本機 26.13） | 執行腳本 |
| rhino3dm | 8.35 | 以 OpenNURBS 讀取 `.3dm`（不需要安裝 Rhino） |
| zlib | Node 內建 | PNG 編碼 |
| crypto | Node 內建 | sha256 |

```bash
npm install
```

## 3. 使用方法

### 一次出四張

```bash
npm run render:all
```

### 只出一張

```bash
node scripts/render.mjs \
  --input examples/input/model.3dm \
  --view examples/input/views/axo.json \
  --out examples/output/02_axo.png \
  --width 2000 --height 1500 --ss 2
```

### 驗證

```bash
npm run verify
```

應輸出四張 PASS，且 `geometry hash identical across 4 views`。

### 顯式調用 Skill

在支援 Skill 的環境中：

```text
$taipa-heritage-view 讀取 examples/input/model.3dm 與 views/axo.json，
保留廟宇、燈塔、廟埕位置，輸出 2000×1500 PNG 與 run.json。
```

## 4. 輸入規格

### `view.json`

| 欄位 | 必要 | 說明 |
|---|---|---|
| `type` | 是 | `ortho` 或 `perspective` |
| `projection` | 是 | `plan` / `axo` / `elevation` |
| `style` | 否 | `flat` 用於平面圖（無日照、深色圖底） |
| `cameraAzimuth` / `cameraElevation` | ortho 是 | 相機方位（0=北，順時針）與仰角 |
| `center` / `worldHeight` | ortho 是 | 正交視窗中心與世界高度 |
| `eye` / `target` / `fov` | perspective 是 | 固定機位與視野 |
| `groundZ` | 是 | 地面標高（本專案 0.8m） |
| `sun` | 否 | `azimuth` / `altitude` / `intensity` |
| `clipY` | 否 | 只切量體的剖切面；人物/樹/地面不受影響 |
| `people` | 是 | `{x,y,z,rot,height?}`；`z` 必須是支撐面 |
| `trees` | 否 | `{x,y,z,scale?}` |
| `anchors` | 否 | 要記錄投影位置的檢查點 |

### 模型假設

- 1 unit = 1 m（本專案量體以公尺數值建模）。
- 地面 `groundZ = 0.8m`；廟埕平台 `+6.8m`。
- 北向：+Y（依 9.30 基地圖的假設）。
- 只讀 `Extrusion`；曲線不參與渲染。

## 5. 固定與可變

**Fixed**：建築輪廓、高度、廟宇/燈塔/廟埕位置、地面標高、同一組圖的 `geometryHash`。  
**Variable**：機位、日照、人物、樹、材質色、裁切面、圖幅。

## 6. 圖種與人物

| 圖種 | 投影 | 人物 | 本專案輸出 |
|---|---|---|---|
| Plan 1:300 | 俯視正投影 | 2D 平面符號（肩/頭/陰影） | `01_plan.png` |
| AXO（切南側） | 平行投影 | 3D，與量體同向 | `02_axo.png` |
| East Elevation 1:200 | 正投影 | 3D，腳底接地面/平台 | `03_elevation.png` |
| Court Perspective | 固定機位 58° | 3D，近大遠小 | `04_perspective.png` |

人物高度 1.72m；Plan 用符號是為了在 1:300 下仍可辨識，不是把人物縮小。  
AXO 的 `clipY=6` 只切南側 30m 板樓，讓 +6.8m 廟埕平台與空中花園露出來；人物與地面不会一起被切掉。

## 6.1 視覺語言

- **白色量體模型**：象牙白量體、冷灰陰影、淡藍天空；不假裝照片級材質。
- **3D 圖種不放樹**：樹只留在平面，用符號表示，避免小尺度下變成「棒棒糖」。
- **人物是深炭色剪影**：1.72m，用來讀尺度與活動，不是彩色公仔。
- **平面加奶油色屋頂描邊**：讓相鄰量體分得開，從色塊變成圖底關係。
- **低對比、高可讀**：先把量體、廟埕、塔樓與公共空間的關係講清楚，再談氣氛。


## 7. 輸出

```text
examples/output/
  01_plan.png          2000×2000
  02_axo.png           2000×1500
  03_elevation.png     2000×1500
  04_perspective.png   2000×1250
  *.json               run metadata
```

`run.json` 內含：

```json
{
  "inputSha256": "c13c6fea…",
  "outputSha256": "…",
  "geometryHash": "…",
  "counts": { "solids": 58, "triangles": 6704, "people": 10, "trees": 6 },
  "anchors": [{ "name": "temple", "world": [2.7, 13, 7], "screen": [1576, 828] }]
}
```

## 8. 測試

| 測試 | 輸入 | 結果 |
|---|---|---|
| T1 正常 | 四份 view + 完整模型 | PASS，四張 PNG + JSON |
| T2 變化 | 日落日照、機位改 150° | PASS，陰影改變、`geometryHash` 不變 |
| T3 缺項 | 缺 `.3dm` / 壞 JSON | PASS，exit 2、無 PNG、錯誤訊息清楚 |

完整紀錄：`tests/test-log.md`；終端證據：`tests/evidence/`。

## 9. 已知限制

1. **只讀量體**：沒有窗框、材質貼圖、室內空間；適合 massing / 圖種驗證，不是照片級渲染。
2. **平面為圖底圖**：深色建築 + 藍綠公共空間 + 赭色文化場域，不是施工平面。
3. **人物為簡化幾何**：能檢查站姿、尺度與投影，但不能代替精細人物素材。
4. **無剖面**：本次模型沒有可用的剖切線稿；不假造剖面。
5. **北向為假設**：+Y 為北，依 9.30 基地圖；若教師要求真實北向，需在 view.json 改 `cameraAzimuth` 並重新標註。
6. **1 unit = 1m 假設**：若模型單位不同，需先縮放；本專案以數值公尺計。

## 10. 檔案結構

```text
.
├─ README.md
├─ package.json
├─ .agents/skills/taipa-heritage-view/SKILL.md
├─ scripts/
│  ├─ render.mjs
│  ├─ render-all.mjs
│  └─ verify.mjs
├─ examples/
│  ├─ input/
│  │  ├─ model.3dm
│  │  ├─ base/9.24_ai_render.jpg
│  │  └─ views/{plan,axo,elevation,perspective}.json
│  └─ output/
│     ├─ 01_plan.png …
│     └─ 04_perspective.json
├─ tests/
│  ├─ test-log.md
│  ├─ input/（T2/T3 測試視圖）
│  ├─ output/（T2 輸出）
│  └─ evidence/（終端紀錄）
└─ records/
   ├─ run-log.jsonl
   └─ decision-log.md
```

## 11. 授權

程式碼：MIT。  
模型、圖面與文字：© 2026 王紫鈺，學術使用；轉載請註明。
