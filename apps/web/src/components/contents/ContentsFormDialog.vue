<script setup lang="ts">
import { ContentsItem } from '@/api/contents';
import { ContentForm } from '@constratra/shared';

// 接收props
const props = defineProps<{
  modelValue: boolean;
  content: ContentsItem | null;
}>()
const emit = defineEmits<{
  (e: 'update:modelValue', value: boolean): void;
  (e: 'saved', content: ContentsItem, isEdit: boolean): void;
}>()
// 页面状态管理：定义页面上表单状态
interface FormState {
  title: string;
  // 平台
  platform: string;
  // 内容形式
  contentForm: ContentForm | '';
}
</script>
<template>
  <el-dialog :model-value="modelValue" :title="content ? '编辑笔记' : '新建笔记'" width="760px" destroy-on-close
    @update:model-value="emit('update:modelValue', $event)">
  </el-dialog>
</template>