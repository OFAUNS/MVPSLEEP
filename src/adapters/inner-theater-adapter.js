/**
 * Adapter Layer — Built-In Everyday & Late-Night Inner-Theater Chain-Split Catalog.
 *
 * Easy to customize: Each entry in `INNER_THEATER_TREES` defines:
 * - `key`: unique chain ID
 * - `badge`: short category pill
 * - `seedTitle`: initial thought floating on the pool at page open (`tier: 0`)
 * - `splits`: ordered chain of derivative thoughts (`tier: 1`, `tier: 2`) that erupt out of the
 *   deep water whenever the parent thought is sucked into the rolling metallic sphere and released!
 */

import { createPoolItem } from '../domain/pool-item.js';

export const INNER_THEATER_TREES = [
  {
    key: 'alarm',
    badge: '⏰ 鬧鐘倒數',
    accentColor: '#fb7185',
    seedTitle: '明早 08:00 一定要起床的鬧鐘',
    splits: [
      { key: 'alarm-1', parent: 'alarm', tier: 1, title: '現在立刻睡著，還剩 5 小時 14 分…' },
      { key: 'alarm-2', parent: 'alarm-1', tier: 2, title: '完蛋，越算剩幾小時腦袋越清醒！' },
      { key: 'alarm-3', parent: 'alarm-1', tier: 2, title: '多設四個隔 5 分鐘的連環鬧鐘好了' },
    ],
  },
  {
    key: 'cart',
    badge: '🛒 購物車猶豫',
    accentColor: '#f59e0b',
    seedTitle: '購物車裡猶豫三天沒結帳的那件',
    splits: [
      { key: 'cart-1', parent: 'cart', tier: 1, title: '免運券是不是今晚十二點就過期？！' },
      { key: 'cart-2', parent: 'cart', tier: 1, title: '買了月底吃土，不買躺在床上一直想' },
      { key: 'cart-3', parent: 'cart-1', tier: 2, title: '再去偷看一眼別人的實拍開箱就好…' },
    ],
  },
  {
    key: 'unread',
    badge: '💬 已讀未回',
    accentColor: '#38bdf8',
    seedTitle: '關燈躺下才想起忘記回的那則訊息',
    splits: [
      { key: 'unread-1', parent: 'unread', tier: 1, title: '已讀沒回會不會被覺得很沒禮貌…' },
      { key: 'unread-2', parent: 'unread', tier: 1, title: '現在半夜回他又怕把人家吵醒' },
      { key: 'unread-3', parent: 'unread-1', tier: 2, title: '剛剛那句結尾沒加表情符號是不是太兇' },
    ],
  },
  {
    key: 'snack',
    badge: '🍜 深夜嘴饞',
    accentColor: '#f59e0b',
    seedTitle: '半夜肚子突然叫得超大聲',
    splits: [
      { key: 'snack-1', parent: 'snack', tier: 1, title: '現在泡泡麵明天早上臉一定水腫' },
      { key: 'snack-2', parent: 'snack', tier: 1, title: '打開外送看一眼菜單又不會怎樣…' },
      { key: 'snack-3', parent: 'snack-2', tier: 2, title: '可是要多點一份炸物才湊得到免外送費耶' },
    ],
  },
  {
    key: 'scroll',
    badge: '📱 再五分鐘',
    accentColor: '#a78bfa',
    seedTitle: '再滑最後五分鐘手機就關燈睡覺',
    splits: [
      { key: 'scroll-1', parent: 'scroll', tier: 1, title: '怎麼一抬頭突然凌晨兩點半了？！' },
      { key: 'scroll-2', parent: 'scroll-1', tier: 2, title: '明天一定要十一點睡（本月第 19 次發誓）' },
      { key: 'scroll-3', parent: 'scroll', tier: 1, title: '演算法為什麼半夜推這麼好看的廢片' },
    ],
  },
  {
    key: 'cringe',
    badge: '😳 黑歷史重播',
    accentColor: '#fb7185',
    seedTitle: '三年前在大家面前講錯的那句話',
    splits: [
      { key: 'cringe-1', parent: 'cringe', tier: 1, title: '為什麼一閉上眼就自動 4K 高清重播！' },
      { key: 'cringe-2', parent: 'cringe-1', tier: 2, title: '當時全場安靜那三秒真的好想原地消失' },
    ],
  },
  {
    key: 'work',
    badge: '💼 明日待辦',
    accentColor: '#60a5fa',
    seedTitle: '明天還沒收尾的那份工作進度',
    splits: [
      { key: 'work-1', parent: 'work', tier: 1, title: '剛剛關電腦前好像有個地方忘記存檔？' },
      { key: 'work-2', parent: 'work-1', tier: 2, title: '算了明早提早半小時起來弄（根本起不來）' },
    ],
  },
  {
    key: 'bill',
    badge: '💸 帳單扣款',
    accentColor: '#34d399',
    seedTitle: '下禮拜準備自動扣款的卡費與訂閱',
    splits: [
      { key: 'bill-1', parent: 'bill', tier: 1, title: '那個免費試用我到底取消自動續訂了沒？！' },
      { key: 'bill-2', parent: 'bill-1', tier: 2, title: '下個月發薪水一定要開始認真記帳' },
    ],
  },
  {
    key: 'mosquito',
    badge: '🦟 謎之聲響',
    accentColor: '#34d399',
    seedTitle: '剛關燈耳邊就飄過一聲嗡——',
    splits: [
      { key: 'mosquito-1', parent: 'mosquito', tier: 1, title: '一開燈就憑空消失，一躺下又飛過來！' },
      { key: 'mosquito-2', parent: 'mosquito-1', tier: 2, title: '到底是冰箱運轉聲還是樓上在半夜拖椅子' },
    ],
  },
  {
    key: 'tea',
    badge: '🧋 傍晚那杯茶',
    accentColor: '#38bdf8',
    seedTitle: '下午五點不該貪嘴喝那杯大杯濃茶',
    splits: [
      { key: 'tea-1', parent: 'tea', tier: 1, title: '眼睛明明超痠，心跳卻清醒得像剛跑完步' },
      { key: 'tea-2', parent: 'tea-1', tier: 2, title: '下次超過三點再喝咖啡因我就剁手' },
    ],
  },
];

export function loadInnerTheaterScenario() {
  const seeds = [];
  const derivatives = [];

  for (const tree of INNER_THEATER_TREES) {
    seeds.push(
      createPoolItem({
        id: `theater-seed-${tree.key}`,
        kind: 'thought',
        sender: tree.badge,
        title: tree.seedTitle,
        accentColor: tree.accentColor,
        source: 'theater',
        chainKey: tree.key,
        parentChainKey: null,
        tier: 0,
      })
    );

    for (const sp of tree.splits) {
      derivatives.push(
        createPoolItem({
          id: `theater-split-${sp.key}`,
          kind: 'thought',
          sender: tree.badge,
          title: sp.title,
          accentColor: tree.accentColor,
          source: 'theater',
          chainKey: sp.key,
          parentChainKey: sp.parent,
          tier: sp.tier,
        })
      );
    }
  }

  return { seeds, derivatives };
}
