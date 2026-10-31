<script setup lang="ts">
import { useRouter } from 'vue-router';
import BrandLogo from './BrandLogo.vue';

const router = useRouter();

function goBack(): void {
  // 新标签页直接打开时没有历史记录，回落到登录页
  if (window.history.length > 1) {
    router.back();
  } else {
    router.replace({ name: 'login' });
  }
}
</script>

<template>
  <div class="legal-page">
    <header class="legal-header">
      <div class="legal-brand">
        <!-- 统一 Logo 组件：改 public/logo.svg 即可全站换图 -->
        <BrandLogo />
        <span class="legal-name">簿主</span>
      </div>
      <button class="legal-back" type="button" @click="goBack">返回</button>
    </header>

    <main class="legal-main">
      <slot />
    </main>

    <footer class="legal-footer">簿主 · 博主商单台账</footer>
  </div>
</template>
