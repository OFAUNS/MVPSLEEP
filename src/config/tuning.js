/**
 * 集中參數設定中心 (Single Source of Truth for Tuning)
 * 日後想調整水面排開物理、3D 透明金屬球滾動手感、無極限下壓係數、隨機物件大小或預設 Google Client ID，
 * 只需修改本檔，完全不必動到物理引擎或 WebGL Shader 程式碼。
 */

export const POOL_TUNING = {
  // 0. Google 一鍵登入設定（將你的 Web OAuth Client ID 填入 defaultClientId 即可全站零設定一鍵登入）
  oauth: {
    defaultClientId: '',
    storageKeyClientId: 'living_pool_google_client_id',
    gmailScope: 'https://www.googleapis.com/auth/gmail.readonly',
    maxMessagesToFetch: 28,
  },

  // 1. 池面與水底儲備佇列數量管理
  deck: {
    initialActiveCount: 11,   // 打開網頁或剛匯入 Gmail 時，先浮在水面上的物件數
    maxActiveOnScreen: 42,    // 水面上同時彈跳的最大物件上限（超過時自動讓最舊邊緣物件沉回水底保 60fps）
  },

  // 2. 中央 3D 透明金屬滾動球（Focus Orb）與「無極限下壓」排開水物理參數
  orb: {
    baseRadiusPx: 64,            // 中心金屬球未下壓時的視覺基準半徑 (px)
    minHitRadiusPx: 36,          // 壓入極深處時保底的最小滑鼠可點擊半徑 (px)，確保連點不落空
    sinkPerClick: 0.45,          // 每點一下增加的下壓深度（無上限！可一路壓到 5, 10, 30...）
    sinkHoldRatePerSec: 1.45,    // 按住不放時每秒持續增加的下壓深度（無上限！）
    comboWindowMs: 700,          // 連點模式下，停手超過幾毫秒即視為「放開」並觸發深淵反彈！
    perspectiveShrinkRate: 0.22, // 視角 ①：球隨無上限深度往深淵底部沉遠縮小的透視率
    craterBaseRadiusUv: 0.14,    // 初始壓水坑半徑 (UV 比例)
    craterExpandRate: 0.095,     // 隨下壓深度對數向外無限擴張的水坑口徑係數
    displacedRimRatio: 0.42,     // 水被球體往下擠開時，坑緣隆起「環狀排開水冠」的高度比例
    suctionStrength: 1320,       // 水坑斜坡把四周異形物件拉進深淵漩渦的向心引力
    vortexSwirlStrength: 290,    // 物件滑入水坑時的漩渦環繞切線速度
    reboundBlastSpeed: 1020,     // 鬆手瞬間衝擊波炸飛物件的基準初速 (px/s)，會再隨總深度對數放大
    minSpawnOnRelease: 2,        // 輕壓鬆手時新冒出的物件數
    maxSpawnOnRelease: 12,       // 極深壓鬆手時一次從深淵水柱噴出的最大新物件數
    rollClickTorque: 5.4,        // 點擊球面偏心位置時驅動 3D 球體滾動的角衝量
    rollBrushTorque: 0.022,      // 滑鼠滑過球面時帶動球體滾動的摩擦係數
    rollDamping: 1.75,           // 球體在水中的滾動角速度阻尼
  },

  // 3. 隨機異形漂浮物件尺寸與剛體碰撞參數
  physics: {
    baseShapeSizePx: 112,        // 異形物件基準尺寸 (px)
    minSizeScale: 0.74,          // 隨機最小縮放倍率（輕巧碎晶／小水滴）
    maxSizeScale: 1.34,          // 隨機最大縮放倍率（沉穩大鵝卵石／大圖塊）
    wallRestitution: 0.89,       // 撞擊螢幕四邊水牆的反彈彈性係數
    cardRestitution: 0.86,       // 異形物件彼此碰撞的動量反彈係數
    waterDragFast: 0.9925,       // 高速飛彈時的低水阻
    waterDragCalm: 0.977,        // 平時漂浮時的自然水阻
    ambientDriftSpeed: 44,       // 平時水波自然漂流速度
    pointerPushRadiusPx: 120,    // 滑鼠撥水推開附近物件的作用半徑
    pointerPushForce: 490,       // 滑鼠撥水推開物件的力道
  },

  // 4. WebGL2 光學水面與透明金屬球材質參數
  water: {
    simWidth: 384,               // 2D 波動方程模擬網格寬度
    simHeight: 256,              // 2D 波動方程模擬網格高度
    waveDamping: 0.987,          // 水波傳遞持續度
    refractionStrength: 0.105,   // 水面折射池底與水中球體的扭曲強度
    causticsIntensity: 0.66,     // 池底動態散焦光斑 (Caustics) 亮度
    fresnelSkyGlow: 0.58,        // 波峰菲涅耳天光反射強度
    metalReflectivity: 0.82,     // 中央透明金屬球的鏡面金屬反射強度
    metalTransparency: 0.56,     // 中央透明金屬球核心透視水底光斑的清澈度
  },
};
