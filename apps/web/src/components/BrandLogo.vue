<template>
  <span
    ref="wrapRef"
    class="brand-logo"
    @pointerenter="handlePointerEnter"
    @pointermove="handlePointerMove"
    @pointerleave="handlePointerLeave"
  >
    <img class="brand-logo-img" src="/logo.svg" alt="" />
    <!-- 放大镜气泡：loupe 开启时跟随指针 -->
    <span v-if="loupe" ref="bubbleRef" class="brand-loupe" aria-hidden="true">
      <img ref="copyRef" class="brand-loupe-copy" src="/logo.svg" alt="" />
    </span>
  </span>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue';

const props = withDefaults(defineProps<{ loupe?: boolean }>(), { loupe: false });

/** 每帧向目标靠拢的比例，越小跟随越绵软 */
const EASE = 0.18;
/** 镜片内副本的放大倍数 */
const LOUPE_SCALE = 1.6;

const wrapRef = ref<HTMLSpanElement | null>(null);
const bubbleRef = ref<HTMLSpanElement | null>(null);
const copyRef = ref<HTMLImageElement | null>(null);

let targetX = 0;
let targetY = 0;
let currentX = 0;
let currentY = 0;
let frame = 0;
let radius = 22;

function paint() {
  if (!bubbleRef.value) return;
  // 气泡中心对齐指针（-50% 相对气泡自身尺寸，尺寸只在 CSS 定义）
  bubbleRef.value.style.transform = `translate3d(calc(${currentX}px - 50%), calc(${currentY}px - 50%), 0)`;
  if (copyRef.value) {
    // 副本原点固定在圆左上角，把指针处的原内容映射到圆心
    const dx = radius - currentX * LOUPE_SCALE;
    const dy = radius - currentY * LOUPE_SCALE;
    copyRef.value.style.transform = `translate(${dx}px, ${dy}px) scale(${LOUPE_SCALE})`;
  }
}

function track(event: PointerEvent) {
  const rect = wrapRef.value?.getBoundingClientRect();
  if (!rect) return;
  // 指针即圆心（放大镜式跟随）
  targetX = event.clientX - rect.left;
  targetY = event.clientY - rect.top;
}

function tick() {
  currentX += (targetX - currentX) * EASE;
  currentY += (targetY - currentY) * EASE;
  paint();
  frame = requestAnimationFrame(tick);
}

function handlePointerEnter(event: PointerEvent) {
  if (!props.loupe) return;
  // 进入时量一次实际尺寸：镜片半径 + 副本尺寸跟随 logo（移动端会缩小）
  radius = bubbleRef.value ? bubbleRef.value.offsetWidth / 2 || 22 : 22;
  if (copyRef.value && wrapRef.value) {
    copyRef.value.style.width = `${wrapRef.value.offsetWidth}px`;
    copyRef.value.style.height = `${wrapRef.value.offsetHeight}px`;
  }
  track(event);
  // 首帧直接落到指针位置，避免从上一位置飘过来
  currentX = targetX;
  currentY = targetY;
  paint();
  if (!frame) frame = requestAnimationFrame(tick);
}

function handlePointerMove(event: PointerEvent) {
  if (!props.loupe) return;
  track(event);
}

function handlePointerLeave() {
  if (frame) {
    cancelAnimationFrame(frame);
    frame = 0;
  }
}

onBeforeUnmount(() => {
  if (frame) cancelAnimationFrame(frame);
});
</script>

<style scoped>
/* 尺寸与投影走 CSS 变量，父级按场景覆盖，不传就用默认 54px */
.brand-logo {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
  width: var(--logo-size, 54px);
  height: var(--logo-size, 54px);
}

.brand-logo-img {
  display: block;
  width: 100%;
  height: 100%;
  /* 百分比圆角跟着尺寸缩放，仅为让投影贴住图形轮廓 */
  border-radius: 28%;
  box-shadow: var(--logo-shadow, 0 8px 18px rgba(52, 211, 153, 0.24));
}

/* 液态玻璃镜片：只做独立浮层，logo 本体不受影响 */
.brand-loupe {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 1;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  overflow: hidden;
  pointer-events: none;
  opacity: 0;
  transition: opacity 240ms ease-out;
  will-change: transform, opacity;

  /* 毛玻璃底：薄色 + 高模糊，让背后的 logo 透成雾面 */
  background: linear-gradient(
    150deg,
    rgba(255, 255, 255, 0.26),
    rgba(168, 245, 220, 0.12) 48%,
    rgba(46, 200, 158, 0.14)
  );
  -webkit-backdrop-filter: blur(16px) saturate(150%);
  backdrop-filter: blur(16px) saturate(150%);

  /* 边缘高光折射（顶亮 / 底回光 / 左右淡线）+ 暗侧折射 + 外发光 */
  box-shadow:
    inset 0 1.5px 2px rgba(255, 255, 255, 0.9),
    inset 0 -2px 4px rgba(255, 255, 255, 0.32),
    inset 2px 0 4px rgba(255, 255, 255, 0.22),
    inset -2px 0 4px rgba(255, 255, 255, 0.18),
    inset -3px -5px 8px rgba(18, 130, 100, 0.16),
    0 6px 18px rgba(31, 189, 141, 0.2);
}

/* 镜片内的放大副本：尺寸由 JS 在进入时同步为 logo 实际尺寸 */
.brand-loupe-copy {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 1;
  display: block;
  width: 54px;
  height: 54px;
  transform-origin: 0 0;
  will-change: transform;
}

/* 柔和反光：左上主光斑 + 右下薄荷反光，模糊后叠在放大内容之上 */
.brand-loupe::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 2;
  border-radius: inherit;
  background:
    radial-gradient(circle at 32% 26%, rgba(255, 255, 255, 0.85), rgba(255, 255, 255, 0) 58%),
    radial-gradient(circle at 72% 84%, rgba(160, 255, 225, 0.5), rgba(160, 255, 225, 0) 52%);
  filter: blur(3px);
  mix-blend-mode: soft-light;
  opacity: 0.45;
}

.brand-logo:hover .brand-loupe {
  opacity: 1;
}

/* 触屏设备没有指针跟随，直接不出现 */
@media (hover: none) {
  .brand-loupe {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .brand-loupe {
    display: none;
  }
}
</style>
