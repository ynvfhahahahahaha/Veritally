export enum ContentsStatus {
  /** 草稿 */
  DRAFT = 'DRAFT',
  /** 待发布 */
  PENDING_PUBLISH = 'PENDING_PUBLISH',
  /** 已发布 */
  PUBLISHED = 'PUBLISHED',
  /** 已下线 */
  OFFLINE = 'OFFLINE',
  /** 已删除 */
  DELETED = 'DELETED'
}

export const CONTENTS_STATUS_LABELS: Record<ContentsStatus, string> = {
  [ContentsStatus.DRAFT]: '草稿',
  [ContentsStatus.PENDING_PUBLISH]: '待发布',
  [ContentsStatus.PUBLISHED]: '已发布',
  [ContentsStatus.OFFLINE]: '已下线',
  [ContentsStatus.DELETED]: '已删除'
}