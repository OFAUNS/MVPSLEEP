# 活體水池 × Gmail 異形漂浮物件與深海下潛透明金屬球 Web MVP

打開網頁 **100% 全螢幕擬真 WebGL2 光學水池 ＋ 正中央 3D 透明拉絲金屬滾動球 ＋ 隨機各異形狀的 Mail 漂浮物件**。

- **視角 ② 深海下潛壓縮視覺**：連點或按住中央 3D 透明拉絲金屬球不放，球體維持在畫面中心高速 3D 滾動，周圍水色隨無極限下壓一路沉入幽暗深海，四周水壓波紋高速向中心球急縮湧入；**一旦放開**，瞬間從幽暗深淵衝破水面回到明亮散焦光斑（Caustics），向外炸開巨浪並從水底噴出大量新異形物件。
- **防呆 Google 登入自動倒入 Gmail**：點擊右上角 **[G 使用 Google 登入]**（支援直接匯入 Google Cloud 下載的 OAuth .json 檔自動提取公開 web.client_id，並預先攔截 401 invalid_client 常見格式錯誤），授權唯讀 gmail.readonly 後自動將最近信件圖片與主旨化為水滴石、圓泡、多邊形碎晶與卵石倒入水池。

---

## 四層清晰資料分層（日後修改指南）

1. **src/config/tuning.js（集中參數中心）**
   - oauth.defaultClientId：填入你的 Google Cloud Web Client ID，全站即永久零表單一鍵登入；
   - orb：調整深海消光速率（byssDarkenRate）、向心急縮水壓波速度（inwardWaveBaseSpeed）、3D 滾動靈敏度、鬆手爆發速度與冒出物件上限；
   - water：調整水波阻尼、折射強度、亮處散焦光斑（Caustics）與透明金屬球反射／透明度。
2. **src/domain/（標準契約、隨機異形產生器與水底儲備佇列）**
   - pool-item.js：統一 PoolItem 結構並為每筆資料生成獨立形狀（lob / circle / shard / gem / pebble / capsule）、碰撞半徑與物理質量。
   - item-deck.js：管理池面活躍物件與水底待冒出佇列（Reserve Queue）。
3. **src/adapters/（資料來源轉接層）**
   - gmail-adapter.js：
ormalizeAndValidateClientId() 格式檢驗與 OAuth .json 提取器、Google Identity Services 登入與 Gmail 圖片／主旨擷取。
   - image-drop-adapter.js：支援直接拖入電腦圖片檔化為異形漂浮物。
   - mock-mail-adapter.js：開箱未登入時的 24 組預設視覺圖卡。
4. **src/physics/pool-world.js（純物理層，零 DOM / WebGL 耦合）**
   - 無極限深潛消光度（diveDarkness）、破水回亮脈衝（reachBurst）、羅德里格 3D 球體滾動正交矩陣與異形動量守恆彈性碰撞。
5. **src/render/ & src/audio/（視聽呈現層）**
   - water-webgl.js：WebGL2 RGBA16F 雙緩衝 2D 波動方程、深海消光、向心急縮水壓波與 3D 光線追蹤透明拉絲金屬球。
   - pool-dom-view.js：異形裁切、深海明度同步與輪廓陰影（drop-shadow）3D 隨波搖晃渲染。

---

## 本機啟動與分層測試

``powershell
node --test tests/layered-pool.test.mjs
node scripts/dev-server.mjs
# 瀏覽器開啟 http://localhost:4173
``

---

## 解決 401: invalid_client 與啟用 Google 登入

1. 於 Google Cloud Console 啟用 **Gmail API**，並在 **OAuth consent screen → Audience (Test users)** 加入你的 Gmail。
2. 前往 **Credentials → Create Credentials → OAuth client ID**，應用程式類型必選 **Web application（網頁應用程式）**，於 **Authorized JavaScript origins** 加入 http://localhost:4173。
3. 建立完成後按 **Download JSON** 下載 .json 憑證檔，在 http://localhost:4173 點右上角 ⚙ 按 **「選取 Google 下載的 OAuth .json 檔自動提取 ID」**（或把 .apps.googleusercontent.com 結尾的 ID 寫入 src/config/tuning.js），即可一鍵登入自動倒入信件。