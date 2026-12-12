/**
 * 集中參數設定中心 (Single Source of Truth for Tuning)
 * 日後想調整視角 ② 深海幽暗化速率、向心急縮水壓波速度、3D 透明金屬球材質、隨機物件大小或預設 Google Client ID，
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

  // 2. 中央 3D 透明金屬滾動球（視角 ②：球維持中心滾動 ＋ 跟隨無極限下潛深海 ＋ 放開衝回亮處炸開）
  orb: {
    baseRadiusPx: 66,            // 中心金屬球維持在畫面中央滾動的飽滿半徑 (px)
    minHitRadiusPx: 62,          // 球維持中心不縮小，隨時好點好壓
    sinkPerClick: 0.48,          // 每點一下增加的下潛深度（無上限！可一路壓到深海數十公尺）
    sinkHoldRatePerSec: 1.55,    // 按住不放時每秒持續下潛速率（無上限！）
    comboWindowMs: 700,          // 連點模式下，停手超過幾毫秒即視為「放開」並衝回亮處炸開！
    abyssDarkenRate: 0.54,       // 周圍水色隨深度漸入幽暗深海的消光速率
    inwardWaveBaseSpeed: 4.8,    // 水壓波紋從四周向中心球急縮的基礎速度
    inwardWaveAccel: 2.9,        // 壓得越深時，向心水壓波紋加速急縮的倍率
    displacedRimRatio: 0.44,     // 球周圍水體被往下壓開的高壓凹陷水壁強度
    suctionStrength: 1380,       // 深海水壓把四周異形物件捲向中心球的向心吸力
    vortexSwirlStrength: 320,    // 物件在深海漩渦中繞球旋轉的切線力
    reboundBlastSpeed: 1060,     // 鬆手衝回亮處瞬間，把所有物件往四面八方炸飛的初速基準 (px/s)
    minSpawnOnRelease: 2,        // 輕壓鬆手時新冒出的物件數
    maxSpawnOnRelease: 12,       // 深海鬆手衝回亮處時，一次噴出的最大新物件數
    rollClickTorque: 5.8,        // 點擊球面偏心位置時驅動 3D 球體滾動的角衝量
    rollBrushTorque: 0.024,      // 滑鼠滑過球面時帶動球體滾動的摩擦係數
    rollDamping: 1.65,           // 球體在水中的滾動角速度阻尼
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
    causticsIntensity: 0.70,     // 亮處池底動態散焦光斑 (Caustics) 亮度
    fresnelSkyGlow: 0.58,        // 波峰菲涅耳天光反射強度
    metalReflectivity: 0.84,     // 中央透明金屬球的鏡面金屬反射強度
    metalTransparency: 0.55,     // 中央透明金屬球核心透視水底光斑的清澈度
  },
};
