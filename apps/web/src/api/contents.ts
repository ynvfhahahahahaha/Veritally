import { ContentForm, OrderPlatform, ContentsStatus } from '@constratra/shared';
import { get, post, put, del, patch } from './request';

// 商单列表筛选参数
export interface ContentsListParams {
  /** 关键词：OR 模糊匹配 sampleName / 所属商单 brandName / 所属商单 name */
  keyword?: string;
  /** 分页 */
  page?: number;
  pageSize?: number;
}
// 商单笔记项
export interface ContentsItem {
  /** 商单笔记 ID */
  id: string;
  /** 商单笔记标题 */
  title: string;
  /** 发布平台 */
  platforms: OrderPlatform[];
  /** 内容形式 */
  contentForm: ContentForm | null,
  /** 品牌名称（新建必填；读侧宽容，存量数据可能为 null） */
  brandName: string | null,
  /** 是否报备广告 */
  isReported: boolean,
  /** 话题标签 */
  tags: string[];
  /** 发布状态 */
  publishStatus: ContentsStatus,
  /** 发布日期 */
  publishDate: string | null,
  /** 笔记链接 */
  contentUrl: string | null,
  /** 备注 */
  remark: string | null,
  /** 浏览量 */
  viewCount: number | null,
  /** 点赞量 */
  likeCount: number | null,
  /** 收藏量 */
  collectCount: number | null,
  /** 评论量 */
  commentCount: number | null,
  /** 分享量 */
  shareCount: number | null,
  /** 带来涨粉量 */
  followCount: number | null,
  /** 创建时间 */
  createdAt: string;
  /** 更新时间 */
  updatedAt: string;
}
/**
 * 笔记新建/编辑提交体（后端 contents 模块尚未建立，口径与 ContentsFormDialog 表单校验一致）：
 * - 必填（无 ?，与商单 OrderPayload 同一约定：新建/编辑都全量提交）：title / platforms / brandName；
 * - isReported 是开关总有值，同样不加 ?；其余选填字段一律加 ?（新建不传 / 编辑传 null 清空）。
 */
export interface ContentPayload {
  /** 关联商单 id（选填） */
  orderId?: string;
  /** 关联样品 id 列表（选填，可多选，对应 ContentSample 中间表一对多） */
  sampleId?: string[];
  /** 商单笔记标题（必填，1-100 字符） */
  title: string;
  /** 发布平台（必填，至少选一个） */
  platforms: OrderPlatform[];
  /** 内容形式（选填：图文/短视频/直播/合集） */
  contentForm?: ContentForm | null;
  /** 品牌名称（必填，1-50 字符） */
  brandName: string;
  /** 是否报备广告（开关，新建缺省 false） */
  isReported: boolean;
  /** 话题标签（选填） */
  tags?: string[];
  /** 发布状态（选填，新建缺省 DRAFT 草稿） */
  publishStatus?: ContentsStatus;
  /** 发布日期（选填，YYYY-MM-DD） */
  publishDate?: string | null;
  /** 笔记链接（选填，宽松 URL 校验） */
  contentUrl?: string | null;
  /** 备注（选填，0-500 字符） */
  remark?: string | null;
  /** 浏览量（选填，纯数字，最多 12 位） */
  viewCount?: string | null;
  /** 点赞量（选填，纯数字，最多 12 位） */
  likeCount?: string | null;
  /** 收藏量（选填，纯数字，最多 12 位） */
  collectCount?: string | null;
  /** 评论量（选填，纯数字，最多 12 位） */
  commentCount?: string | null;
  /** 分享量（选填，纯数字，最多 12 位） */
  shareCount?: string | null;
  /** 带来涨粉量（选填，纯数字，最多 12 位） */
  followCount?: string | null;
}
export interface ContentsListResult {
  items: ContentsItem[];
  total: number;
  page: number;
  pageSize: number;
}

export const contentsApi = {
  /** 获取商单笔记列表 */
  list(params?: ContentsListParams): Promise<ContentsListResult> {
    return get<ContentsListResult>('/contents', { params })
  },
  // 新增
  create(payload: ContentPayload): Promise<ContentsItem> {
    return post<ContentsItem>('/contents', payload);
  },
  // 编辑
  update(id: string, payload: ContentPayload): Promise<ContentsItem> {
    return put<ContentsItem>(`/contents/${id}`, payload);
  }
}