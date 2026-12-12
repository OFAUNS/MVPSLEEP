# 活體水池 × Gmail 漂浮物件 Web MVP

打開網頁 **100% 全螢幕擬真 WebGL2 光學水池 ＋ 正中央立體聚焦球 ＋ 漂浮彈跳的 Mail 圖片物件**。

- **點擊／連點（或按住）中央聚焦球**：水面拉出立體漏斗凹陷、鏡頭微聚焦、四周漂浮的圖片與信件物件被向心吸力拉往中心旋轉聚集。
- **一鬆開（或停手）**：漏斗水坑猛烈向上反彈炸出環狀巨浪，聚集的所有物件向四面八方高速彈飛（撞牆、互撞激起水波），**且從水花中心同時冒出更多新的信件圖片物件**。
- **登入 Google 倒入最近 Mail**：透過官方 Google Identity Services（唯讀 gmail.readonly）自動擷取最近 Gmail 信件內嵌圖片、HTML 主視覺圖片與主旨資訊化為水面漂浮物件；亦支援直接拖入電腦圖片檔。

---

## 四層清晰資料分層（日後修改指南）

各層單向依賴、互不耦合，想改哪一塊只需動對應資料夾：

1. **src/config/tuning.js（集中參數中心）**
   - 調整水波折射率、散焦光斑（Caustics）亮度、水色深淺；
   - 調整中心球下陷深度、吸力、鬆手炸飛速度、每次鬆手新冒出幾顆物件、同屏數量上限。
2. **src/domain/（標準資料契約與儲備佇列層）**
   - pool-item.js：定義唯一標準物件結構 PoolItem 與無圖信件的高質感視覺封面產生器。
   - item-deck.js：管理「目前水面上活躍物件」與「潛伏水底待鬆手時冒出的儲備佇列（Reserve Queue）」。
3. **src/adapters/（資料來源轉接層）**
   - gmail-adapter.js：Google OAuth 唯讀授權與 Gmail 信件圖片／主旨擷取（自動過濾 1x1 追蹤像素）。日後若要新增 Google Calendar、Slack、Notion 等新來源，只需在 src/adapters/ 新增一個回傳 PoolItem[] 的檔案即可。
   - image-drop-adapter.js：將拖入視窗的本機圖片轉為 PoolItem[]。
   - mock-mail-adapter.js：開箱未登入時的預設高質感視覺海報與信件圖卡。
4. **src/physics/pool-world.js（純物理模擬層，零 DOM / WebGL 耦合）**
   - 處理中心球下陷漩渦吸力、鬆手衝擊波、浮卡撞牆與互撞彈性解算及水波脈衝事件。
5. **src/render/ & src/audio/（視聽呈現層）**
   - water-webgl.js：原生 WebGL2 雙緩衝 2D 波動方程高度場、色散折射、菲涅耳反射、動態曲率 Caustics 與中心球次表面光。
   - pool-dom-view.js：中央立體玻璃聚焦球與 GPU 	ransform3d 隨波傾斜圖片浮卡（徹底避開外部 Mail 圖片 WebGL CORS 限制）。
   - water-sound.js：合成水下低通水壓、破水反彈水花與氣泡音。

---

## 本機啟動與分層測試

``powershell
# 執行四層自動化單元測試
node --test tests/layered-pool.test.mjs

# 啟動本機伺服器（請用 localhost 開啟以符合 Google OAuth 規範）
node scripts/dev-server.mjs
# 瀏覽器開啟 http://localhost:4173
``

---

## 3 分鐘連接你自己的 Gmail（Google Cloud 免費設定）

1. 前往 Google Cloud Console 建立或選擇一個專案 → 啟用 **Gmail API**。
2. 前往 **OAuth consent screen（OAuth 同意畫面）** → 設為 External（Testing 測試狀態）→ 在 **Test users** 加入你自己的 Gmail 信箱。
3. 前往 **Credentials（憑證）** → 建立 **OAuth client ID** → 應用程式類型選 **Web application** → 在 **Authorized JavaScript origins** 加入 http://localhost:4173 → 複製產生的 Client ID（結尾為 .apps.googleusercontent.com，**不需要** Client Secret）。
4. 打開 http://localhost:4173，點擊右上角 **「倒入 Gmail」** 貼上 Client ID 並授權唯讀存取，你最近的 Mail 圖片與資訊就會直接倒入水池漂浮與冒出！