# 活體水池 × 日常腦內小劇場分裂與深海透明金屬球 Web MVP

**100% 純本機記憶體執行 · 零帳號登入 · 零伺服器上傳**。打開網頁即為全螢幕 WebGL2 光學水池、正中央 3D 透明拉絲金屬滾動球、與隨波漂浮碰撞的隨機異形生活碎片。

- **視角 ② 深海下潛壓縮視覺**：連點或按住中央 3D 透明拉絲金屬球不放，球體維持在畫面中心高速 3D 滾動，周圍水色隨無極限下壓沉入幽暗深海，四周水壓波紋高速向中心球急縮湧入；**一旦放開**，瞬間衝破水面回到明亮散焦光斑（Caustics）並向外炸出巨浪。
- **日常／睡前腦內小劇場因果連鎖分裂**：開箱水面漂浮 10 顆最有共鳴的日常種子念頭（明早鬧鐘、購物車猶豫、已讀未回、深夜肚子餓、黑歷史重播等）；壓球深潛放開時，會依據**剛才被吸向球體的念頭**連鎖分裂噴出二階、三階衍生腦內碎念！
- **三合一純本機萬能導入口 [＋ 倒入我的生活碎片]**：
  1. **💭 隨手丟一句煩心事**：輸入任何一句話即切成異形浮石掉入水中，壓球放開時亦會自動分裂出衍生回音；
  2. **🖼️ 相簿照片與螢幕截圖**：支援多選照片／截圖，或在畫面任何位置直接按 **Ctrl+V** 貼圖下水（照片保持純淨滿版無字遮擋）；
  3. **🗂️ ChatGPT / Google 匯出紀錄檔**：免解壓直接選取或拖入 ChatGPT（.zip / conversations.json）或 Google Takeout（.zip / MyActivity.json / MyActivity.html — 含 Gemini、搜尋、YouTube），於本機記憶體直接化為異形碎晶倒入池面與水底分裂池。

---

## 四層清晰資料分層（日後修改指南）

1. **src/config/tuning.js（集中參數中心）**：調整深海消光速率、向心水壓波速度、3D 滾動靈敏度、鬆手爆發速度、每次分裂噴發數量與異形尺寸範圍。
2. **src/domain/（標準契約、隨機異形與因果分裂佇列）**：
   - pool-item.js：統一 PoolItem 結構（photo / 	hought / ecord）與 6 類隨機異形（lob / circle / shard / gem / pebble / capsule）及物理質量。
   - item-deck.js：依距離中心球遠近優先分裂出父念頭對應的二、三階子念頭，並管理使用者匯入的水底儲備池。
3. **src/adapters/（純本機資料來源轉接層）**：
   - inner-theater-adapter.js：10 組日常種子與 25 條衍生小劇場台詞表（想新增或修改台詞只需改這檔）。
   - life-input-adapter.js：本機圖片、Ctrl+V 截圖與自訂煩心事回音產生器。
   - rchive-drop-adapter.js：原生 DecompressionStream .zip、ChatGPT 與 Google Takeout 解析器。
4. **src/physics/pool-world.js（純物理層，零 DOM / WebGL 耦合）**：無極限深潛消光、破水回亮、羅德里格 3D 球體滾動正交矩陣與異形動量守恆碰撞。
5. **src/render/ & src/audio/（視聽呈現層）**：water-webgl.js 光學水面與 3D 透明金屬球 Shader、pool-dom-view.js 雙模異形渲染、water-sound.js 水壓與氣泡合成音。

---

## 本機啟動與測試

``powershell
node --test tests/layered-pool.test.mjs
node scripts/dev-server.mjs
# 瀏覽器開啟 http://localhost:4173
``