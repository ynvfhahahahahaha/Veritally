<script setup lang="ts">
import { useAuthStore } from '@/stores/auth';

const authStore = useAuthStore();
</script>

<template>
  <el-card shadow="never" class="page-card">
    <template #header>工作台</template>
    <div class="welcome">
      <h2>欢迎回来，{{ authStore.nickname || authStore.phone }}</h2>
      <p>这里将展示本月收入、支出与净收益统计</p>
    </div>
    <el-empty description="统计卡片将在后续步骤接入" />
  </el-card>
</template>

<style scoped>
.welcome h2 {
  margin: 0 0 8px;
  font-size: 22px;
}

.welcome p {
  margin: 0 0 24px;
  color: var(--app-text-secondary);
}
</style>
