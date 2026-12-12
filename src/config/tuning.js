/**
 * 集中參數設定中心 (Single Source of Truth for Tuning)
 * 100% 純本機執行、零外部 API 與零帳號綁定。
 * 日後想調整視角 ①+② 深淵穿梭隧道、水滴果凍彈性、金屬球全場亂彈或減法文字秒數，只需改本檔。
 */

export const POOL_TUNING = {
  // 1. 池面與水底分裂佇列數量管理
  deck: {
    initialActiveCount: 10,   // 開箱或批次導入時，先浮在水面上的種子水滴數
    maxActiveOnScreen: 40,    // 水面上同時彈跳的最大水滴上限（超過時自動讓最舊水滴沉回水底保 60fps）
  },

  // 2. 中央 3D 透明金屬滾動球（視角 ①+② 融合：Z 軸深淵下沉穿梭 ＋ 放開全場高速亂彈再滾回中間）
  orb: {
    baseRadiusPx: 66,            // 平時停穩於畫面中央的金屬球基準半徑 (px)
    minHitRadiusPx: 44,          // 下沉變遠時的最小好點觸控半徑保底 (px)
    diveMinScale: 0.38,          // 視角 ①：往深淵一直沉下去變遠的最小透視比例
    diveShrinkRate: 1.15,        // 隨下壓深度往 Z 軸深處縮小的透視速率（長按 2s 即明顯沉遠至 ~0.5x）
    breachPopScale: 1.32,        // 放開瞬間從深淵迎面暴衝破水而出的放大峰值
    sinkPerClick: 0.48,          // 每點一下增加的下潛深度（無上限！）
    sinkHoldRatePerSec: 1.55,    // 按住不放時每秒持續下潛速率（無上限！）
    comboWindowMs: 700,          // 連點模式下，停手超過幾毫秒即視為「放開」並破水衝出！
    abyssDarkenRate: 0.56,       // 視角 ②：超過蓄力期後周圍水色沉入幽暗深海的消光速率
    chargeDepthThreshold: 0.68,  // 前段蓄力期門檻：先呈現亮處畫面凹陷與水往中心聚集，超過後破入深淵穿梭隧道
    inwardWaveBaseSpeed: 4.8,    // 水壓波紋向球心急縮的基礎速度
    inwardWaveAccel: 2.9,        // 壓得越深時，向心穿梭波加速的倍率
    displacedRimRatio: 0.44,     // 球周圍排開水坑漏斗的高壓水壁強度
    suctionStrength: 1560,       // 深淵漩渦把所有水滴捲進球心奇點的向心吸力
    vortexSwirlStrength: 370,    // 水滴順著水壁滑進深坑漩渦的旋轉切線力
    reboundBlastSpeed: 1060,     // 鬆手破水瞬間，把水滴往四面八方炸飛的初速基準 (px/s)
    minSpawnOnRelease: 2,        // 輕壓鬆手時新分裂冒出的水滴數
    maxSpawnOnRelease: 10,       // 深潛鬆手破水時，一次分裂噴出的最大新水滴數
    rollClickTorque: 5.8,        // 點擊球面偏心位置時驅動 3D 球體滾動的角衝量
    rollBrushTorque: 0.024,      // 滑鼠滑過球面時帶動球體滾動的摩擦係數
    rollDamping: 1.65,           // 球體平時在水中的滾動角速度阻尼
    // 放開時金屬母球全場高速亂彈 → 撞飛水滴 → 慢速無滑動滾回中間
    orbMass: 7.0,                // 金屬母球相對水滴的大質量（撞擊水滴時具壓倒性動量）
    ricochetSpeedMin: 940,       // 放開破水時金屬球全場亂彈的最低初速 (px/s)
    ricochetSpeedMax: 1520,      // 深潛放開時金屬球全場亂彈的最高初速 (px/s)
    wallRestitution: 0.86,       // 金屬球撞擊螢幕四邊水牆的反彈彈性係數
    ricochetDrag: 0.986,         // 亂彈階段每幀水阻衰減
    ricochetFreeDurationSec: 1.4,// 自由高速亂彈撞牆持續秒數，之後由碗狀重力接手滾回中心
    homingSpeedThreshold: 230,   // 或當球速低於此門檻時提早平順轉入滾回中心階段
    homeSpringStiffness: 7.4,    // 碗狀水池引導金屬球滾回正中央的回復彈性係數
    homeDamping: 4.9,            // 滾回正中央停穩的臨界阻尼（避免在中心來回晃動）
  },

  // 3. 漩渦內圈變形吸入與反向擴散彈出參數（外圈原尺寸聚攏 → 最裡圈才變形變小沒入深淵）
  vortex: {
    throatRadiusPx: 118,         // 最內圈深淵洞口半徑：水滴擠進此範圍內才開始劇烈拉長變形並急遽縮小
    disappearRadiusPx: 30,       // 拉長縮小過程中保持可見，直到進入最中心 30px 才淡出沒入球底
    spaghettiMaxDeform: 0.50,    // 吸入深淵洞口與反向破水噴出時的流體最大拉伸形變幅度
    emergeExpandRadiusPx: 170,   // 鬆手反向彈出時，從微點一路向外擴散膨脹回原尺寸的半徑區間
    collapseMinScale: 0.03,      // 水滴滑入深淵奇點時的極限壓縮比例（幾乎看不見）
    collapseMinAlpha: 0.02,      // 水滴滑入深淵中心時的最低透明度
  },

  // 4. 半透明液態果凍水滴、減法文字浮現與出水氣泡參數
  droplet: {
    revealOnSpawnSec: 2.6,       // 剛從水底冒出時，小劇場短句浮現的秒數
    revealOnHitSec: 1.6,         // 被金屬母球或高速撞擊時，短句被撞醒浮現的秒數
    jellyStiffness: 185,         // 果凍 Q 彈壓扁拉伸的彈簧剛性
    jellyDamping: 9.2,           // 果凍震盪收斂阻尼
    maxJellyDeform: 0.52,        // 最大壓扁／拉長形變幅度（支援深淵拉伸與反向噴射）
    eruptionBubbleCount: 5,      // 每顆新水滴破水冒出時伴隨竄升的白色出水氣泡數
  },

  // 5. 流體水滴尺寸與剛體碰撞參數
  physics: {
    baseShapeSizePx: 118,        // 液態水滴基準尺寸 (px)
    minSizeScale: 0.78,          // 隨機最小縮放倍率（晶亮小水珠）
    maxSizeScale: 1.30,          // 隨機最大縮放倍率（飽滿大液滴）
    wallRestitution: 0.89,       // 水滴撞擊螢幕四邊水牆的反彈彈性係數
    cardRestitution: 0.86,       // 水滴彼此碰撞的動量反彈係數
    waterDragFast: 0.9925,       // 高速飛彈時的低水阻
    waterDragCalm: 0.977,        // 平時漂浮時的自然水阻
    ambientDriftSpeed: 42,       // 平時水波自然漂流速度
    pointerPushRadiusPx: 120,    // 滑鼠撥水推開附近水滴的作用半徑
    pointerPushForce: 490,       // 滑鼠撥水推開水滴的力道
  },

  // 6. WebGL2 光學水面、Z 軸穿梭隧道與透明金屬球材質參數
  water: {
    simWidth: 384,               // 2D 波動方程模擬網格寬度
    simHeight: 256,              // 2D 波動方程模擬網格高度
    waveDamping: 0.987,          // 水波傳遞持續度
    refractionStrength: 0.105,   // 水面折射池底與水中球體的扭曲強度
    causticsIntensity: 0.70,     // 亮處池底動態散焦光斑 (Caustics) 亮度
    fresnelSkyGlow: 0.58,        // 波峰菲涅耳天光反射強度
    metalReflectivity: 0.84,     // 透明金屬球的鏡面金屬反射強度
    metalTransparency: 0.55,     // 透明金屬球核心透視水底光斑的清澈度
    warpTunnelIntensity: 0.95,   // Z 軸對數極座標深淵穿梭流線與光環強度
  },
};
