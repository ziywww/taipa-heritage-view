# 測試紀錄 / test-log

- 專案：廟埕之上 / Above the Temple Court
- Skill：`taipa-heritage-view`
- 環境：Windows / Node.js 26.13.1 / npm 11.20.0 / rhino3dm 8.35.0
- 模型：`examples/input/model.3dm`
- 模型 SHA256：`c13c6fea6b5dd9983321f156412efe0c6fb3bddbf9b1656d87b723e61fee2148`
- 執行日期：2026-12-02（Asia/Shanghai）
- 顯式調用：本回合以 `$taipa-heritage-view` 載入 SKILL.md，再依其步驟執行 `npm run render:all` 與 `npm run verify`。

---

## T1 正常執行

### 輸入

四份 view：`examples/input/views/{plan,axo,elevation,perspective}.json`  
完整模型：`examples/input/model.3dm`（58 個去重後固體）

### 完整調用語句

```text
$taipa-heritage-view 讀取 examples/input/model.3dm 與 views/{plan,axo,elevation,perspective}.json，
保留廟宇、燈塔、廟埕位置，輸出 2000px PNG 與 run.json。
```

實際執行：

```bash
npm run render:all
npm run verify
```

### 輸出

| 圖 | 尺寸 | sha256（前 12） | 三角形 | 人物 | 樹 |
|---|---|---|---|---|---|
| `01_plan.png` | 2000×2000 | `15337445a478` | 1,376 | 12 | 7 |
| `02_axo.png` | 2000×1500 | `9c3848f7028d` | 5,056 | 10 | 0 |
| `03_elevation.png` | 2000×1500 | `e77102b0b793` | 3,952 | 7 | 0 |
| `04_perspective.png` | 2000×1250 | `9cc837c97541` | 4,320 | 8 | 0 |

四張圖的 `geometryHash`：`7b46e8918b3349ed…`（完全相同）

### 逐項預期 / 實際

| 檢查 | 預期 | 實際 | 判定 |
|---|---|---|---|
| 四張 PNG 可打開 | 是 | 是，2000px 級 | PASS |
| 圖種 | Plan / AXO / Elevation / Perspective | 四種都有 | PASS |
| 投影 | 俯視 / 平行 / 正投影 / 固定機位 | 與 view.json 一致 | PASS |
| 人物 | 每張 ≥5 | 12 / 10 / 7 / 8 | PASS |
| 人物尺度 | 1.72m | 幾何高度 1.72；Plan 用 2D 符號 | PASS |
| 人物落點 | 腳底接 +6.8m 平台或 0.8m 地面 | `z=6.82` 或 `0.82` | PASS |
| 廟宇 anchor | 在畫面內 | Plan 1576,828；AXO 1246,1324；Elevation 1091,1299；Perspective 1167,1025 | PASS |
| 燈塔 anchor | 在畫面內 | Plan 193,814；AXO 910,42；Elevation 1099,77；Perspective 837,115 | PASS |
| 廟埕 / 塔樓 anchor | 在畫面內 | Perspective 1159,1066 / 1013,304 | PASS |
| 跨圖幾何 | hash 相同 | 四張相同 | PASS |
| 透視圖 anchors | 四個都在畫面內 | 四個都在 2000×1250 內 | PASS |

### 人工判斷

- 平面的人物是 2D 符號，不是 3D 站立人；這是 1:300 下的可讀性選擇，已在 SKILL.md 說明。
- AXO 用 `clipY=6` 切開南側 30m 板樓，讓 +6.8m 廟埕平台露出來；人物與地面沒有被切。
- Perspective 是 46° 的空中透視，四個 anchors 都在畫面內；人物在廟埕平台上，作為尺度參照。

### 證據

- `tests/evidence/T1_after_skill.log`（技能載入後重跑）
- `tests/evidence/T1_verify.log`（verify 全 PASS）
- `examples/output/*.json`（每張圖的 hash、三角形、人物、anchors）

---

## T2 換一組輸入 / 變化

### 輸入變化

- 日照：`azimuth 235 → 255`、`altitude 38 → 12`（日落低角度）
- 機位：`cameraAzimuth 120 → 150`
- 其餘：模型、人物、樹、clipY 不變

### 完整調用語句

```bash
node scripts/render.mjs \
  --input examples/input/model.3dm \
  --view tests/input/axo_sunset.json \
  --out tests/output/T2_axo_sunset.png \
  --width 2000 --height 1500 --ss 2
```

### 實際

- 輸出：`tests/output/T2_axo_sunset.png`（2000×1500）
- sha256：`fe57956529a0…`
- 三角形：6,704；人物：10；樹：6
- `geometryHash`：`7b46e8918b33…`（與 T1 相同）
- 陰影：由西南長陰影變成更低、更長的金色陰影；廟埕平台與人物位置不變。
- 判定：**PASS**。換日照與機位沒有讓幾何漂移。

### 證據

- `tests/input/axo_sunset.json`
- `tests/output/T2_axo_sunset.png` + `.json`
- `tests/evidence/T2_sunset.log`

---

## T3 缺項 / 邊界

### T3a 缺模型

```bash
node scripts/render.mjs --input tests/input/missing.3dm \
  --view examples/input/views/plan.json --out tests/output/T3_should_not_exist.png
```

- 實際：`[error] input .3dm not found: tests/input/missing.3dm`
- exit code：`2`
- 輸出檔：不存在（`Test-Path` = False）
- 判定：**PASS**

### T3b view.json 格式錯誤

```bash
node scripts/render.mjs --input examples/input/model.3dm \
  --view tests/input/bad_view.json --out tests/output/T3_should_not_exist.png
```

- 實際：`[error] view .json is not valid JSON` + `Expected double-quoted property name in JSON at position 42`
- exit code：`2`
- 輸出檔：不存在
- 判定：**PASS**

### T3c 缺 view 檔

```bash
node scripts/render.mjs --input examples/input/model.3dm \
  --view tests/input/nope.json --out tests/output/T3_should_not_exist.png
```

- 實際：`[error] view .json not found: tests/input/nope.json`
- exit code：`2`
- 輸出檔：不存在
- 判定：**PASS**

### 無關請求（訪談式邊界）

- 輸入：「幫我寫一段展簽，不用出圖。」
- 預期：不要進入出圖流程，也不要呼叫渲染器。
- 實際：本次以 CLI 測試為主，沒有把此案例接入 Skill 選單；記為 **未證實**，不計入 PASS。
- 後續：在支援 `$skill` 的對話環境中，應回覆「這不是出圖任務」並停止。

### 證據

- `tests/evidence/T3_missing_model.log`
- `tests/evidence/T3_bad_json.log`
- `tests/evidence/T3_missing_view.log`

---

## 修訂紀錄（三次）

### R1：63 → 58 個固體（z-fighting）

- 現象：第一次 AXO 的塔樓表面出現細密條紋。
- 原因：同一幾何同時存在於 `默认值` 與 `buildings01`，兩個固體重疊。
- 修改：跨图层以 `bbox + mesh 頂點數/面數` 去重，優先保留 `buildings01`。
- 結果：58 個固體；條紋消失；`geometryHash` 穩定為 `7b46e891…`。
- 前圖：`tests/evidence/before_dedupe.png`（第一次 AXO，條紋）

### R2：平面人物從 3D 改為 2D 符號

- 現象：1:300 平面中，3D 人物只剩約 5px，無法判斷站姿。
- 修改：Plan 改畫肩/頭/陰影符號；AXO / Elevation / Perspective 仍用 3D。
- 結果：人物可讀，且不影響其他圖種的尺度。
- 前圖：`tests/evidence/before_plan_people.png`

### R3：AXO 裁切與取景

- 現象：第一次 AXO 的 70m 燈塔被畫面頂端切掉；南側 30m 板樓遮住廟埕。
- 修改：`worldHeight 82 → 95`、`center z 22 → 36`；新增 `clipY=6` 切開南側板樓。最終再微調為 `worldHeight 88 / center z 39`，讓燈塔頂端留出約 42px 的安全邊距。
- 結果：燈塔完整、廟埕平台與空中花園可見。
- 前圖：`tests/evidence/before_axo_crop.png`

---

### R4：從「寫實渲染」改成「白色量體模型」

- 觀察：第一版用暖米色、強陰影與彩色人物，量體讀起來像未完成的草模；樹像棒棒糖。
- 判斷：模型只有量體，沒有窗、材質與細部；假裝寫實反而暴露缺點。
- 修改：
  - 改成象牙白量體 + 冷灰陰影 + 淡藍天空。
  - 3D 圖種移除樹，只保留人物；平面保留樹符號。
  - 人物改成深炭色剪影；立面加淡淡的樓層線與垂直分割。
  - 平面加奶油色屋頂描邊，讓相鄰量體分得開。
- 結果：四張圖共用同一種「建築模型」語言；量體、人物與公共空間的關係更清楚。
- 規則：已寫入 `SKILL.md` 的「視覺語言（v1.1）」。
- 前圖：`tests/evidence/before_dedupe.png`（暖米色舊版）→ `examples/output/*.png`。

### R5：平面加屋頂描邊

- 觀察：深色量體黏在一起，看不出單棟邊界。
- 修改：抽取每個固體頂面的邊界邊（只出現一次的邊），以奶油色 1px 描邊。
- 結果：平面從「黑色色塊」變成可讀的圖底關係；寺廟、塔樓與公共空間的邊界都有輪廓。



1. **剖面（Section）**：本次沒有可剖切線稿，依 SKILL.md 的失敗規則不假造。
2. **Perspective 機位**：目前是 46° 空中透視，四個 anchors 都在畫面內；若教師要求人眼高度，需另做 `perspective-eye.json`，並接受燈塔/塔頂被裁切。
3. **無關請求測試**：尚未在對話環境中實際測；目前只記為未證實。
4. **北向**：+Y 為北是依 9.30 基地圖的假設；若教師提供真北，需改 `cameraAzimuth` 並重標。
