<script setup lang="ts">
import BrandLogo from './BrandLogo.vue';
</script>

<template>
  <section class="auth-brand">
    <div class="brand-head">
      <!-- 统一 Logo 组件：改 public/logo.svg 即可全站换图 -->
      <BrandLogo loupe />
      <div class="brand-text">
        <div class="brand-name">簿主</div>
        <div class="brand-name-sub">博主商单台账</div>
      </div>
    </div>

    <h1 class="brand-title">商单不混乱，收钱不忘记</h1>
    <p class="brand-subtitle">排期 | 报价 | 对账 | 回款，一站记好</p>

    <ul class="brand-features">
      <li class="feature-chip">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="3" />
          <path d="M8 3v4M16 3v4M3 10h18" />
        </svg>
        排期管理
      </li>
      <li class="feature-chip">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
          <path d="M14 3v5h5M9 13h6M9 17h4" />
        </svg>
        报价对账
      </li>
      <li class="feature-chip">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M18 9a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6" />
          <path d="M10.5 20a2 2 0 0 0 3 0" />
        </svg>
        回款提醒
      </li>
    </ul>

    <div class="brand-foot">
      <svg class="brand-foot-camera" viewBox="0 0 44 38" aria-hidden="true">
        <path
          d="M6 11.5h8.6L17.6 6h11l3 5.5H38a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-17a3 3 0 0 1 3-3z"
        />
        <path d="M18 6V4.2h9.8V6" />
        <circle cx="22" cy="21.6" r="9" />
        <circle cx="22" cy="21.6" r="6" />
        <circle cx="22" cy="21.6" r="2.4" />
        <path d="M18.1 17.9a5.6 5.6 0 0 1 3.2-1.6" />
        <circle cx="34.2" cy="16.4" r="2" />
        <path d="M9.5 11.5V9.2h3.8v2.3" />
        <path d="M6.6 18.6v6M9.2 18.6v6" />
      </svg>

      <div class="brand-foot-text">
        <span>小红书 / 抖音博主</span><br />
        <span>商单台账工具</span>
      </div>

      <svg class="brand-foot-note" viewBox="0 0 30 36" aria-hidden="true">
        <path d="M8 3h16a3 3 0 0 1 3 3v24a3 3 0 0 1-3 3H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
        <path d="M2.5 9h4.6M2.5 15h4.6M2.5 21h4.6M2.5 27h4.6" />
        <path d="M12 11h10M12 17h10M12 23h6" />
      </svg>
    </div>
  </section>
</template>
