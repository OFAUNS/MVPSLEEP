# 活體水池 × Gmail 異形漂浮物件與無極限透明金屬球 Web MVP

打開網頁 **100% 全螢幕擬真 WebGL2 光學水池 ＋ 正中央 3D 透明拉絲金屬滾動球 ＋ 隨機各異形狀的 Mail 漂浮物件**。

- **3D 透明拉絲金屬滾動球**：直接於 WebGL2 光學管線中光線追蹤渲染（外層高銳利金屬反光與拉絲微紋理、中心半透明折射放大池底水光），滑鼠滑過球面、偏心點擊或浮體撞擊時皆會驅動真實 **3D 正交旋轉矩陣滾動**。
- **水被往下壓開的排開物理 ＋ 無極限下壓（視角 ①）**：連點或長按中央金屬球可**無上限**一直往下壓開水體——中央隨透視沉入深淵水坑、坑緣隆起阿基米德排開水冠並向外推開壓水波，四周異形物件順水坡滑入深坑漩渦；**一旦放開**，累積的無上限水壓位能一次爆發，炸飛所有物件並從水底噴出大量新物件。
- **一鍵 Google 登入自動倒入 Gmail（隨機異形物件）**：點擊右上角 **[G 使用 Google 登入]** 授權唯讀 gmail.readonly 後，自動擷取最近 Gmail 信件圖片與主旨，化為**有機水滴石、圓泡透鏡、多邊形切角碎晶、卵石與膠囊**等不同形狀與輕重質量的漂浮物倒入水池。

---

## 四層清晰資料分層（日後修改指南）

1. **src/config/tuning.js（集中參數中心）**
   - oauth.defaultClientId：填入你的 Google Cloud Web Client ID，全站即永久零表單一鍵登入；
   - orb：調整無極限下壓速率、深淵透視率、排開水冠高度、3D 滾動靈敏度、鬆手爆發速度與冒出物件上限；
   - water：調整水波阻尼、折射強度、池底散焦光斑（Caustics）與透明金屬球反射／透明度。
2. **src/domain/（標準契約、隨機異形產生器與水底儲備佇列）**
   - pool-item.js：統一 PoolItem 結構並為每筆資料生成獨立形狀（lob / circle / shard / gem / pebble / capsule）、碰撞半徑與物理質量。
   - item-deck.js：管理池面活躍物件與水底待冒出佇列（Reserve Queue）。
3. **src/adapters/（資料來源轉接層）**
   - gmail-adapter.js：一鍵 Google Identity Services OAuth 登入與 Gmail 圖片／主旨擷取（自動過濾 1x1 追蹤像素）。
   - image-drop-adapter.js：支援直接拖入電腦圖片檔化為異形漂浮物。
   - mock-mail-adapter.js：開箱未登入時的 24 組預設視覺圖卡。
4. **src/physics/pool-world.js（純物理層，零 DOM / WebGL 耦合）**
   - 無極限下壓位能、羅德里格 3D 球體滾動正交矩陣、異形動量守恆彈性碰撞與實體球面反彈。
5. **src/render/ & src/audio/（視聽呈現層）**
   - water-webgl.js：WebGL2 RGBA16F 雙緩衝 2D 波動方程、阿基米德排開水冠與 3D 光線追蹤透明金屬球。
   - pool-dom-view.js：異形裁切與輪廓陰影（drop-shadow）3D 隨波搖晃渲染。

---

## 本機啟動與分層測試

``powershell
node --test tests/layered-pool.test.mjs
node scripts/dev-server.mjs
# 瀏覽器開啟 http://localhost:4173
``

---

## 啟用一鍵 Google 登入（僅需設定一次）

1. 於 Google Cloud Console 啟用 **Gmail API**，並在 **OAuth consent screen → Test users** 加入你的 Gmail。
2. 建立 **Web application** 類型的 **OAuth client ID**，於 **Authorized JavaScript origins** 加入 http://localhost:4173。
3. 將產生的 Client ID 貼入 src/config/tuning.js 的 oauth.defaultClientId（或在網頁首次點擊「使用 Google 登入」時貼入一次），之後點擊按鈕即直接彈出 Google 帳號視窗並自動把信件倒入水池。