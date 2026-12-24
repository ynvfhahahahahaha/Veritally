import { del, get, patch, post, put } from './request';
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
  /** 平台 */
  platform: string;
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
  }
}