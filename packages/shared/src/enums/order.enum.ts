/** 商单合作类型（DB 存 String，值即枚举值本身） */
export enum OrderType {
  /** 付费（一口价） */
  PAID = 'PAID',
  /** 置换（样品价值抵报酬，商单不填金额） */
  EXCHANGE = 'EXCHANGE',
  /** 寄拍佣金（样品拍完寄回 + 按效果结算佣金） */
  COMMISSION = 'COMMISSION',
}

export const ORDER_TYPE_LABELS: Record<OrderType, string> = {
  [OrderType.PAID]: '付费',
  [OrderType.EXCHANGE]: '置换',
  [OrderType.COMMISSION]: '寄拍佣金',
};

/** 商单状态机：洽谈 → 接单 → 审稿 → 发布 → 验收 → 回款；任意非终态可取消 */
export enum OrderStatus {
  NEGOTIATING = 'NEGOTIATING',
  ACCEPTED = 'ACCEPTED',
  REVIEWING = 'REVIEWING',
  PUBLISHED = 'PUBLISHED',
  VERIFIED = 'VERIFIED',
  PAID_OFF = 'PAID_OFF',
  CANCELED = 'CANCELED',
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  [OrderStatus.NEGOTIATING]: '洽谈',
  [OrderStatus.ACCEPTED]: '接单',
  [OrderStatus.REVIEWING]: '审稿',
  [OrderStatus.PUBLISHED]: '发布',
  [OrderStatus.VERIFIED]: '验收',
  [OrderStatus.PAID_OFF]: '回款',
  [OrderStatus.CANCELED]: '取消',
};

/** 商单发布平台（多选，一个商单可要求多平台分发）；DB 存 String，新增枚举值零迁移 */
export enum OrderPlatform {
  DOUYIN = 'DOUYIN',
  KUAISHOU = 'KUAISHOU',
  XIAOHONGSHU = 'XIAOHONGSHU',
  VIDEOHAO = 'VIDEOHAO',
  WEIBO = 'WEIBO',
  BILIBILI = 'BILIBILI',
  ZHIHU = 'ZHIHU',
  TOUTIAO = 'TOUTIAO',
  XIGUA = 'XIGUA',
  OTHER = 'OTHER',
}

export const ORDER_PLATFORM_LABELS: Record<OrderPlatform, string> = {
  [OrderPlatform.DOUYIN]: '抖音',
  [OrderPlatform.KUAISHOU]: '快手',
  [OrderPlatform.XIAOHONGSHU]: '小红书',
  [OrderPlatform.VIDEOHAO]: '视频号',
  [OrderPlatform.WEIBO]: '微博',
  [OrderPlatform.BILIBILI]: '哔哩哔哩',
  [OrderPlatform.ZHIHU]: '知乎',
  [OrderPlatform.TOUTIAO]: '今日头条',
  [OrderPlatform.XIGUA]: '西瓜视频',
  [OrderPlatform.OTHER]: '其他',
};

/** 结算状态：独立于商单流程状态（回款只代表钱到账一部分/全部，可部分结算） */
export enum SettlementStatus {
  UNSETTLED = 'UNSETTLED',
  PARTIAL = 'PARTIAL',
  SETTLED = 'SETTLED',
}

export const SETTLEMENT_STATUS_LABELS: Record<SettlementStatus, string> = {
  [SettlementStatus.UNSETTLED]: '未结算',
  [SettlementStatus.PARTIAL]: '部分结算',
  [SettlementStatus.SETTLED]: '已结清',
};

/** 内容形式：商单要求的交付内容形态 */
export enum ContentForm {
  IMAGE_TEXT = 'IMAGE_TEXT',
  SHORT_VIDEO = 'SHORT_VIDEO',
  LIVE = 'LIVE',
  COLLECTION = 'COLLECTION',
}

export const CONTENT_FORM_LABELS: Record<ContentForm, string> = {
  [ContentForm.IMAGE_TEXT]: '图文',
  [ContentForm.SHORT_VIDEO]: '短视频',
  [ContentForm.LIVE]: '直播',
  [ContentForm.COLLECTION]: '合集',
};

/** 报价类型：约定报价的计费方式（仅付费/寄拍佣金单有意义，置换单不填） */
export enum PriceType {
  FIXED = 'FIXED',
  SHARE = 'SHARE',
  BASE_PLUS_SHARE = 'BASE_PLUS_SHARE',
}

export const PRICE_TYPE_LABELS: Record<PriceType, string> = {
  [PriceType.FIXED]: '一口价',
  [PriceType.SHARE]: '分成',
  [PriceType.BASE_PLUS_SHARE]: '保底 + 分成',
};
