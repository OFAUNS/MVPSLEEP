/**
 * Adapter Layer — Preloaded Visual Mail & Night Notification Cards (Zero-Login Instant Play).
 * Provides 24 vivid visual cards (10 float initially, 14 wait underwater to erupt when
 * the center Focus Orb is pressed and released).
 */

import { createPoolItem } from '../domain/pool-item.js';

const MOCK_RAW_MAILS = [
  { sender: '深夜限時閃購', title: '購物車裡那件外套今晚 02:00 結帳享免運優惠', timeLabel: '01:42', accentColor: '#f59e0b' },
  { sender: 'GitHub CI', title: 'Run failed: main branch integration checks (#418)', timeLabel: '01:18', accentColor: '#fb7185' },
  { sender: '刷卡消費通知', title: '您的信用卡剛剛新增一筆深夜自動續訂扣款 NT$690', timeLabel: '00:54', accentColor: '#38bdf8' },
  { sender: 'Calendar 提醒', title: '明早 09:00 週會簡報尚未上傳最終版附件', timeLabel: '23:50', accentColor: '#a78bfa' },
  { sender: 'YouTube 訂閱', title: '你追蹤的頻道剛剛發佈了新影片：凌晨白噪音海浪', timeLabel: '02:05', accentColor: '#34d399' },
  { sender: '機票價格追蹤', title: '東京來回航班剛剛降價 18%，剩餘最後 3 個座位', timeLabel: '01:30', accentColor: '#60a5fa' },
  { sender: '宅配到貨通知', title: '您的包裹已抵達門市，請於三日內憑簡訊取件', timeLabel: '22:15', accentColor: '#f59e0b' },
  { sender: '專案協作留言', title: '設計師在 Figma 標註了你：這頁水面光影要不要再調？', timeLabel: '00:28', accentColor: '#a78bfa' },
  { sender: '音樂串流週報', title: '你本週最常在凌晨兩點播放的 15 首放空歌單', timeLabel: '02:19', accentColor: '#34d399' },
  { sender: '電子帳單通知', title: '本期電費與雲端伺服器帳單明細已寄達信箱', timeLabel: '21:40', accentColor: '#38bdf8' },
  // Underwater reserve batch (erupts when user clicks & releases the center Focus Orb!)
  { sender: '未讀工作信', title: 'Re: 下週提案時程能不能再往前壓縮兩天？', timeLabel: '01:55', accentColor: '#fb7185' },
  { sender: '限量展覽售票', title: '沉浸式光影特展早鳥票將於明早十點準時開搶', timeLabel: '00:40', accentColor: '#f59e0b' },
  { sender: '雲端硬碟警告', title: '您的儲存空間已使用 92%，備份同步即將暫停', timeLabel: '02:33', accentColor: '#fb7185' },
  { sender: '外送深夜優惠', title: '睡不著嗎？附近宵夜店家限時滿額折抵券剛送達', timeLabel: '01:48', accentColor: '#f59e0b' },
  { sender: '行事曆變更', title: '客戶已將週三下午的訪談改期至明早 09:30', timeLabel: '23:58', accentColor: '#60a5fa' },
  { sender: '電子書城推薦', title: '你收藏清單裡的《為什麼我們要睡覺》正在特價', timeLabel: '02:12', accentColor: '#34d399' },
  { sender: '安全性警示', title: '新裝置剛剛在 Windows 登入了您的開發者帳號', timeLabel: '01:06', accentColor: '#38bdf8' },
  { sender: '社群訊息摘要', title: '你有 6 則未讀私訊與 3 個待回覆的群組提及', timeLabel: '02:44', accentColor: '#a78bfa' },
  { sender: '線上課程提醒', title: '上次看到一半的 Shader 光影章節還剩 25 分鐘', timeLabel: '00:19', accentColor: '#60a5fa' },
  { sender: '會員點數到期', title: '尚有 480 點紅利將於今晚午夜過期，立即兌換', timeLabel: '23:45', accentColor: '#f59e0b' },
  { sender: '天氣驟降提醒', title: '明晨鋒面通過氣溫下降 7 度，出門記得攜帶雨具', timeLabel: '22:50', accentColor: '#38bdf8' },
  { sender: '系統自動備份', title: '每週資料庫快照已完成，共新增 1,420 筆紀錄', timeLabel: '03:02', accentColor: '#34d399' },
  { sender: '設計靈感週報', title: '本週精選 10 個互動流體與物理碰撞實驗網站', timeLabel: '01:22', accentColor: '#a78bfa' },
  { sender: '待辦事項彙整', title: '還有 4 項標記為「今天要處理」的卡片尚未勾選', timeLabel: '02:27', accentColor: '#fb7185' },
];

export function loadMockMailPoolItems() {
  return MOCK_RAW_MAILS.map((entry, idx) =>
    createPoolItem({
      id: `mock-mail-${idx + 1}`,
      ...entry,
      source: 'mock',
    })
  );
}
