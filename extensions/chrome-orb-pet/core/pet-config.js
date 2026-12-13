/**
 * Shared Pet Core — Central Configuration (`src/pet-core/pet-config.js`)
 * 100% platform-agnostic (shared by Chrome Extension & future Windows Desktop Pet).
 */

export const PET_CONFIG = {
  poolUrl: 'https://mvpsleep.vercel.app/',
  diameterPx: 68,
  canvasSizePx: 116,          // Extra transparent margin for outer meniscus glow & pop animation
  edgeMarginPx: 18,
  defaultBedtime: '23:30',
  winddownMinutes: 30,        // Soft twilight transition 30 min before bedtime
  lateNightCutoffHour: 5,     // Treat bedtime..05:00 as late-night sleep window
  longPressMs: 320,           // Hold still >= 320ms to start mini-abyssal charge-up
  dragThresholdPx: 6,
  wallRestitution: 0.78,
  glideDrag: 0.972,
  maxThrowSpeedPx: 1350,
  whisperDisplayMs: 6500,
  lateNightWhisperIntervalMs: 180000, // Gentle reminder every 3 min past bedtime

  // Charge-up burst bouncing liquid droplets (matches Living Water Pool liquid-glass droplets, auto-fade after 5s)
  burstDroplets: {
    minCount: 2,
    maxCount: 14,
    maxActiveCount: 24,
    baseSizePx: 112,
    lifetimeSec: 5.0,
    fadeOutStartSec: 4.15,
    minSpeedPx: 820,
    maxSpeedPx: 1580,
    wallRestitution: 0.90,
    drag: 0.9955,
    items: [
      { tag: '⏰ 鬧鐘倒數', text: '現在立刻睡著，還剩 5 小時 14 分…', accent: '#38bdf8' },
      { tag: '🍵 傍晚那杯茶', text: '下午五點不該貪嘴喝那杯大杯濃茶', accent: '#34d399' },
      { tag: '💸 帳單扣款', text: '下禮拜準備自動扣款的卡費與訂閱', accent: '#67e8f9' },
      { tag: '📌 明日待辦', text: '剛剛關電腦前好像有個地方忘記存檔？', accent: '#60a5fa' },
      { tag: '📱 再五分鐘', text: '怎麼一抬頭突然凌晨兩點半了？！', accent: '#a78bfa' },
      { tag: '💬 已讀未回', text: '關燈躺下才想起忘記回的那則訊息', accent: '#fb7185' },
      { tag: '🍜 深夜嘴饞', text: '半夜肚子突然叫得超大聲', accent: '#fb7185' },
      { tag: '🛒 購物車猶豫', text: '買了月底吃土，不買躺在床上一直想', accent: '#38bdf8' },
      { tag: '🎬 黑歷史重播', text: '為什麼一閉上眼就自動 4K 高清重播！', accent: '#a78bfa' },
      { tag: '🦟 謎之聲響', text: '一開燈就憑空消失，一躺下又飛過來！', accent: '#67e8f9' },
      { tag: '⏰ 鬧鐘倒數', text: '越算剩幾小時，腦袋反而越清醒！', accent: '#38bdf8' },
      { tag: '📱 再五分鐘', text: '再滑最後五分鐘手機就關燈睡覺', accent: '#a78bfa' },
      { tag: '🍜 深夜嘴饞', text: '現在泡泡麵明天早上臉一定水腫', accent: '#fb7185' },
      { tag: '🛒 購物車猶豫', text: '免運券是不是今晚十二點就過期？！', accent: '#34d399' },
    ],
  },

  whispers: {
    day: [
      '點我兩下，隨時把雜念壓進水池',
      '輕輕甩我一下，或者長按試試深呼吸',
      '這顆球會陪你留意今晚的作息節奏',
    ],
    winddown: [
      '已經 {time} 了，再過一下就要準備收心囉',
      '離睡覺時間不遠了，螢幕亮度要不要調低一點？',
      '{time} · 慢慢把今天還沒做完的事先放進水底吧',
    ],
    latenight: [
      '已經 {time} 了，再滑最後五分鐘就睡嗎？',
      '{time} 了，眼睛有點酸了嗎？點我兩下進水池深呼吸',
      '明天早上醒來，還會想看現在這個分頁嗎？',
      '現在已經 {time}，把腦袋裡的雜念交給我吧',
      '越晚水色越深了 · 點我兩下把今晚收進深淵',
    ],
  },
};

export function parseBedtimeMinutes(bedtimeStr = PET_CONFIG.defaultBedtime) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(bedtimeStr || '').trim());
  if (!match) return 23 * 60 + 30;
  const h = Math.max(0, Math.min(23, Number(match[1])));
  const m = Math.max(0, Math.min(59, Number(match[2])));
  return h * 60 + m;
}

export function formatClockHHMM(date = new Date()) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Evaluate current sleep-routine phase & deep-sea nightFactor [0..1].
 */
export function evaluateSleepMood(
  date = new Date(),
  bedtimeStr = PET_CONFIG.defaultBedtime,
  forceLateNight = false,
  config = PET_CONFIG
) {
  if (forceLateNight) {
    return { phase: 'latenight', nightFactor: 0.94, timeText: formatClockHHMM(date) };
  }

  const nowMin = date.getHours() * 60 + date.getMinutes();
  const bedMin = parseBedtimeMinutes(bedtimeStr);
  const cutoffMin = (config.lateNightCutoffHour ?? 5) * 60;
  const winddownMin = config.winddownMinutes ?? 30;

  let isLateNight = false;
  if (bedMin >= cutoffMin) {
    // Normal evening bedtime (e.g., 22:00 - 23:59): late night is [bedMin..1440) U [0..cutoffMin)
    isLateNight = nowMin >= bedMin || nowMin < cutoffMin;
  } else {
    // Past-midnight bedtime (e.g., 00:30 - 03:00): late night is [bedMin..cutoffMin)
    isLateNight = nowMin >= bedMin && nowMin < cutoffMin;
  }

  if (isLateNight) {
    return { phase: 'latenight', nightFactor: 0.94, timeText: formatClockHHMM(date) };
  }

  // Distance in minutes until bedtime (modulo 24h)
  const minsUntilBed = (bedMin - nowMin + 1440) % 1440;
  if (minsUntilBed > 0 && minsUntilBed <= winddownMin) {
    const progress = 1 - minsUntilBed / winddownMin;
    return {
      phase: 'winddown',
      nightFactor: Number((0.28 + progress * 0.34).toFixed(3)),
      timeText: formatClockHHMM(date),
    };
  }

  return { phase: 'day', nightFactor: 0.0, timeText: formatClockHHMM(date) };
}

export function pickWhisperLine(phase = 'latenight', date = new Date(), seq = 0, config = PET_CONFIG) {
  const pool = config.whispers?.[phase] || config.whispers.latenight;
  const template = pool[Math.abs(seq) % pool.length] || pool[0];
  return template.replace('{time}', formatClockHHMM(date));
}
