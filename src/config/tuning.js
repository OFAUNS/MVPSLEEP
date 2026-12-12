/**
 * 集中參數設定中心 (Single Source of Truth for Tuning)
 * 日後想調整水面光學質感、中心球下陷/吸力/反彈爆發力、每次冒出物件數量或 Gmail 抓取上限，
 * 只需修改本檔，完全不必動到物理引擎或 WebGL Shader 程式碼。
 */

export const POOL_TUNING = {
  // 1. 池面與水底儲備佇列數量管理
  deck: {
    initialActiveCount: 10,   // 打開網頁或剛匯入 Gmail 時，先浮在水面上的物件數
    maxActiveOnScreen: 38,    // 水面上同時彈跳的最大物件上限（超過時自動讓最舊邊緣物件沉回水底保 60fps）
  },

  // 2. 中央聚焦球（Focus Orb）互動與物理爆發參數
  orb: {
    baseRadiusPx: 54,         // 中心球平時視覺半徑 (px)
    sinkPerClick: 0.21,       // 每點一下中心球增加的下陷深度 (範圍 0.0 ~ 1.0)
    sinkHoldRatePerSec: 0.62, // 按住中心球不放時，每秒增加的下陷深度
    comboWindowMs: 680,       // 連點模式下，停手超過幾毫秒即視為「放開」並觸發猛烈上彈！
    maxCameraZoom: 1.13,      // 陷到最深時的畫面聚焦放大倍率
    suctionStrength: 1180,    // 下陷時把四周漂浮物件吸向中心的向心拉力
    vortexSwirlStrength: 240, // 物件被吸到中心球周圍時的漩渦環繞切線力
    minClusterRadiusPx: 70,   // 物件聚集在中心球周圍的最小擠壓半徑
    reboundBlastSpeed: 980,   // 一放開球往上彈時，把周圍物件往四面八方炸飛的初速基準 (px/s)
    minSpawnOnRelease: 2,     // 輕壓放開時，從水底新冒出的物件數量
    maxSpawnOnRelease: 5,     // 深壓到底放開時，從水底一次噴出的新物件數量
  },

  // 3. 漂浮圖片物件剛體碰撞與水面漂流參數
  physics: {
    cardWidthPx: 126,         // 漂浮圖片卡寬度
    cardHeightPx: 94,         // 漂浮圖片卡高度
    collisionRadiusPx: 54,    // 浮卡彼此碰撞解算有效半徑
    wallRestitution: 0.88,    // 撞到螢幕四邊水牆的反彈彈性係數 (越高彈越兇)
    cardRestitution: 0.85,    // 圖片物件彼此相撞的反彈彈性係數
    waterDragFast: 0.992,     // 高速亂彈時的水面低阻尼（讓放開後的四處亂彈持續夠久夠爽）
    waterDragCalm: 0.976,     // 低速漂浮時的自然水阻
    ambientDriftSpeed: 42,    // 平時無操作時的水流自然漂移速度
    pointerPushRadiusPx: 115, // 滑鼠滑過水面時推開旁邊浮卡的半徑
    pointerPushForce: 460,    // 滑鼠撥水推開浮卡的力道
  },

  // 4. WebGL2 光學水面視覺參數
  water: {
    simWidth: 384,            // 波動方程網格寬度（兼顧絲滑細節與 60fps 效能）
    simHeight: 256,           // 波動方程網格高度
    waveDamping: 0.986,       // 水波傳遞衰減率（越接近 1 波紋傳越遠、岸邊反射越明顯）
    refractionStrength: 0.095,// 水面折射池底光影與散焦光斑的扭曲強度
    causticsIntensity: 0.62,  // 池底動態水波散焦光斑 (Caustics) 亮度
    fresnelSkyGlow: 0.55,     // 斜角波峰反射天光與鏡面高光強度
  },

  // 5. Google OAuth (Gmail Readonly) 設定
  oauth: {
    storageKeyClientId: 'living_pool_google_client_id',
    gmailScope: 'https://www.googleapis.com/auth/gmail.readonly',
    maxMessagesToFetch: 24,
  },
};
