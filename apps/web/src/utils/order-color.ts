/**
 * 商单日历配色：每个商单一个确定性颜色（按 id 哈希取模调色板），
 * 同一商单刷新/跨月颜色不变，便于在日历上追踪排期条。
 * 调色板为浅底 + 同色系深字，与薄荷主题协调，不用 Element 的语义色（success/warning 等留给状态 tag）。
 */
export interface OrderColor {
  /** 色条背景色 */
  bg: string;
  /** 色条文字色（深色，保证浅底可读性） */
  text: string;
}

/** 10 组浅底深字配色，按商单 id 哈希轮流分配 */
const PALETTE: OrderColor[] = [
  { bg: '#e3f5ef', text: '#12805f' }, // 薄荷绿
  { bg: '#e7eefd', text: '#3a5fbf' }, // 蓝
  { bg: '#fdeee2', text: '#b06a26' }, // 橙
  { bg: '#f3e3fa', text: '#8a4fb0' }, // 紫
  { bg: '#fde2e2', text: '#bb4a4a' }, // 红
  { bg: '#e2f3fd', text: '#2a6d9c' }, // 天蓝
  { bg: '#fbf3d9', text: '#9a7b1e' }, // 黄
  { bg: '#e8f6e3', text: '#4d8a35' }, // 绿
  { bg: '#fde9f0', text: '#ad4a77' }, // 粉
  { bg: '#e9eaf3', text: '#54598c' }, // 靛
];

/** 取消商单专用灰色（不参与哈希分配，视图层按状态直接取用） */
export const CANCELED_COLOR: OrderColor = { bg: '#f0f1f3', text: '#8a9099' };

/** id → 调色板下标：字符码求和取模，确定性稳定（cuid 每次生成不同，但同一记录 id 不变） */
export function getOrderColor(orderId: string): OrderColor {
  let hash = 0;
  for (let i = 0; i < orderId.length; i += 1) {
    hash = (hash + orderId.charCodeAt(i)) % 997;
  }
  return PALETTE[hash % PALETTE.length];
}
