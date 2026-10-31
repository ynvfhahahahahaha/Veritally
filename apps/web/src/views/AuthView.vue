<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import type { FormInstance, FormItemRule, FormRules } from 'element-plus';
import AuthBrand from '@/components/AuthBrand.vue';
import { authApi } from '@/api/auth';
import { useAuthStore } from '@/stores/auth';

type AuthMode = 'login' | 'register';

/**
 * 动画参数集中管理：改这里 + 下方 CSS 变量即可整体调节
 * 设计约束：时长不超过 400ms、只做淡入与位移，禁止旋转/翻转/扫光
 */
const MOTION = {
  /** 卡片切换时长 */
  cardMs: 320,
  /** 首次入场总时长（最晚一个块结束），用于关闭首次标记 */
  firstEnterMs: 900,
} as const;

const PHONE_RE = /^1[3-9]\d{9}$/;

/** 模块级标记：保证同一会话内入场动画只播一次，即使路由导致组件重挂载也不重播 */
let hasPlayedEntrance = false;

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

/* ---------------- 模式与动效状态 ---------------- */

const mode = ref<AuthMode>(route.name === 'register' ? 'register' : 'login');

/** 切换方向决定位移方向：登录→注册旧卡左移，注册→登录旧卡右移 */
const transitionName = ref<'card-forward' | 'card-back'>('card-forward');

/** 首次入场只播一次：左侧品牌区不参与 Transition，本身不会重放；右侧卡片靠这个标记控制 */
const firstEnter = ref(!hasPlayedEntrance);

let firstEnterTimer: number | undefined;
let countdownTimer: number | undefined;

onMounted(() => {
  hasPlayedEntrance = true;
  firstEnterTimer = window.setTimeout(() => {
    firstEnter.value = false;
  }, MOTION.firstEnterMs);
});

onBeforeUnmount(() => {
  if (firstEnterTimer !== undefined) window.clearTimeout(firstEnterTimer);
  if (countdownTimer !== undefined) window.clearInterval(countdownTimer);
});

function switchMode(next: AuthMode): void {
  if (next === mode.value) return;
  transitionName.value = next === 'register' ? 'card-forward' : 'card-back';
  // 用户主动切换时立刻取消首次入场标记，避免新卡重播整页入场
  firstEnter.value = false;
  mode.value = next;
  // 同步地址栏（replace 不产生历史记录，浏览器后退不会来回跳）；保留 redirect 等查询参数
  void router.replace({ name: next, query: route.query });
}

/* ---------------- 登录 ---------------- */

const loginFormRef = ref<FormInstance>();
const loginLoading = ref(false);
const loginForm = reactive({ phone: '', password: '' });

const loginRules: FormRules = {
  phone: [
    { required: true, message: '请输入手机号', trigger: 'blur' },
    { pattern: PHONE_RE, message: '手机号格式不正确', trigger: 'blur' },
  ],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { min: 6, max: 32, message: '密码长度需为 6-32 位', trigger: 'blur' },
  ],
};

// 在 setup 时固定下来：切换登录/注册会 replace 路由，不能每帧跟着 route 变
const redirectTarget =
  typeof route.query.redirect === 'string' ? route.query.redirect : '/dashboard';

async function handleLogin(): Promise<void> {
  try {
    await loginFormRef.value?.validate();
  } catch {
    return;
  }
  loginLoading.value = true;
  try {
    await authStore.login({ ...loginForm });
    ElMessage.success('登录成功');
    await router.replace(redirectTarget);
  } catch (error) {
    ElMessage.error((error as Error).message);
  } finally {
    loginLoading.value = false;
  }
}

/* ---------------- 注册 ---------------- */

const registerFormRef = ref<FormInstance>();
const registerLoading = ref(false);
const sendingCode = ref(false);
const countdown = ref(0);

const registerForm = reactive({
  nickname: '',
  phone: '',
  code: '',
  password: '',
  confirmPassword: '',
  // 个人信息保护法要求：明示同意，不得默认勾选
  agree: false,
});

const confirmPasswordRule: FormItemRule = {
  // 自定义 validator 不带 required 时 Element Plus 不显示必填星号
  required: true,
  trigger: 'blur',
  validator: (_rule, value, callback) => {
    if (!value) callback(new Error('请再次输入密码'));
    else if (value !== registerForm.password) callback(new Error('两次输入的密码不一致'));
    else callback();
  },
};

const agreeRule: FormItemRule = {
  trigger: 'change',
  validator: (_rule, value, callback) => {
    if (value === true) callback();
    else callback(new Error('请先阅读并同意《用户协议》与《隐私政策》'));
  },
};

const registerRules: FormRules = {
  nickname: [
    { required: true, message: '请输入昵称', trigger: 'blur' },
    { max: 30, message: '昵称最多 30 个字符', trigger: 'blur' },
  ],
  phone: [
    { required: true, message: '请输入手机号', trigger: 'blur' },
    { pattern: PHONE_RE, message: '手机号格式不正确', trigger: 'blur' },
  ],
  code: [
    { required: true, message: '请输入验证码', trigger: 'blur' },
    { pattern: /^\d{6}$/, message: '验证码为 6 位数字', trigger: 'blur' },
  ],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { min: 6, max: 32, message: '密码长度需为 6-32 位', trigger: 'blur' },
  ],
  confirmPassword: [confirmPasswordRule],
  agree: [agreeRule],
};

/** 验证码按钮：手机号合法 + 不在倒计时 + 不在发送中，三者同时满足才可点 */
const canSendCode = computed(
  () => PHONE_RE.test(registerForm.phone) && countdown.value === 0 && !sendingCode.value,
);

/** 未勾选协议时注册按钮置灰锁定 */
const registerLocked = computed(() => !registerForm.agree);

async function handleSendCode(): Promise<void> {
  if (!canSendCode.value) return;
  sendingCode.value = true;
  try {
    await authApi.sendCode(registerForm.phone);
    ElMessage.success('验证码已发送，请查收短信');
    countdown.value = 60;
    countdownTimer = window.setInterval(() => {
      countdown.value -= 1;
      if (countdown.value <= 0 && countdownTimer !== undefined) {
        window.clearInterval(countdownTimer);
        countdownTimer = undefined;
      }
    }, 1000);
  } catch (error) {
    ElMessage.error((error as Error).message);
  } finally {
    sendingCode.value = false;
  }
}

async function handleRegister(): Promise<void> {
  // 回车提交时按钮虽然 disabled，这里再兜一次
  if (registerLocked.value) {
    ElMessage.warning('请先阅读并同意《用户协议》与《隐私政策》');
    return;
  }
  try {
    await registerFormRef.value?.validate();
  } catch {
    return;
  }
  registerLoading.value = true;
  try {
    await authStore.register({
      nickname: registerForm.nickname,
      phone: registerForm.phone,
      code: registerForm.code,
      password: registerForm.password,
    });
    ElMessage.success('注册成功');
    await router.replace('/dashboard');
  } catch (error) {
    ElMessage.error((error as Error).message);
  } finally {
    registerLoading.value = false;
  }
}
</script>

<template>
  <div class="auth-page">
    <!-- 左侧品牌区固定不动，不参与卡片切换 -->
    <AuthBrand />

    <section class="auth-panel">
      <Transition :name="transitionName" mode="out-in">
        <!-- ---------------- 登录 ---------------- -->
        <div
          v-if="mode === 'login'"
          key="login"
          class="auth-card"
          :class="{ 'is-first-enter': firstEnter }"
        >
          <h2 class="auth-title">欢迎回来</h2>
          <p class="auth-subtitle">登录你的商单台账，继续记账</p>

          <el-form
            ref="loginFormRef"
            :model="loginForm"
            :rules="loginRules"
            label-position="top"
            size="large"
            @submit.prevent="handleLogin"
          >
            <el-form-item prop="phone" label="手机号">
              <el-input
                v-model="loginForm.phone"
                placeholder="请输入手机号"
                maxlength="11"
                autocomplete="tel"
              />
            </el-form-item>
            <el-form-item prop="password" label="密码">
              <el-input
                v-model="loginForm.password"
                type="password"
                placeholder="请输入密码"
                show-password
                autocomplete="current-password"
              />
            </el-form-item>
            <el-button
              class="btn-gradient auth-submit"
              type="primary"
              native-type="submit"
              :loading="loginLoading"
            >
              登录
            </el-button>
          </el-form>

          <p class="auth-switch">
            还没有账号？
            <button type="button" class="auth-link" @click="switchMode('register')">
              立即开通台账
            </button>
          </p>
          <p class="auth-terms">你的商单数据仅自己可见，严格保密</p>
          <p class="auth-terms">
            登录即代表你同意
            <router-link class="auth-link" to="/terms" target="_blank">《用户协议》</router-link>与
            <router-link class="auth-link" to="/privacy" target="_blank">《隐私政策》</router-link>
          </p>
        </div>

        <!-- ---------------- 注册 ---------------- -->
        <div
          v-else
          key="register"
          class="auth-card"
          :class="{ 'is-first-enter': firstEnter }"
        >
          <h2 class="auth-title">创建账号</h2>
          <p class="auth-subtitle">开通你的商单台账，从第一笔开始记</p>

          <el-form
            ref="registerFormRef"
            :model="registerForm"
            :rules="registerRules"
            label-position="top"
            size="large"
            @submit.prevent="handleRegister"
          >
            <el-form-item prop="nickname" label="昵称">
              <el-input
                v-model="registerForm.nickname"
                placeholder="你的博主昵称"
                maxlength="30"
                autocomplete="nickname"
              />
            </el-form-item>
            <el-form-item prop="phone" label="手机号">
              <el-input
                v-model="registerForm.phone"
                placeholder="请输入手机号"
                maxlength="11"
                autocomplete="tel"
              />
            </el-form-item>
            <el-form-item prop="code" label="验证码">
              <div class="code-row">
                <el-input
                  v-model="registerForm.code"
                  placeholder="6 位验证码"
                  maxlength="6"
                  autocomplete="one-time-code"
                />
                <button
                  type="button"
                  class="code-btn"
                  :disabled="!canSendCode"
                  @click="handleSendCode"
                >
                  <span v-if="sendingCode" class="code-dots" aria-label="发送中">
                    <i /><i /><i />
                  </span>
                  <span v-else-if="countdown > 0">{{ countdown }}s</span>
                  <span v-else>获取验证码</span>
                </button>
              </div>
            </el-form-item>
            <el-form-item prop="password" label="密码">
              <el-input
                v-model="registerForm.password"
                type="password"
                placeholder="6-32 位密码"
                show-password
                autocomplete="new-password"
              />
            </el-form-item>
            <el-form-item prop="confirmPassword" label="确认密码">
              <el-input
                v-model="registerForm.confirmPassword"
                type="password"
                placeholder="再次输入密码"
                show-password
                autocomplete="new-password"
              />
            </el-form-item>

            <el-form-item prop="agree" class="agree-item">
              <div class="agree-row">
                <label class="agree">
                  <input v-model="registerForm.agree" class="agree-input" type="checkbox" />
                  <span class="agree-box" aria-hidden="true">
                    <svg viewBox="0 0 20 20"><path d="M4.6 10.6 8.1 14l7.3-8" /></svg>
                  </span>
                  <span>我已阅读并同意</span>
                </label>
                <router-link class="auth-link" to="/terms" target="_blank">《用户协议》</router-link>
                <span>与</span>
                <router-link class="auth-link" to="/privacy" target="_blank">《隐私政策》</router-link>
              </div>
            </el-form-item>

            <el-button
              class="btn-gradient auth-submit"
              :class="{ 'is-locked': registerLocked, 'is-unlocked': !registerLocked }"
              type="primary"
              native-type="submit"
              :disabled="registerLocked"
              :loading="registerLoading"
            >
              注册
            </el-button>
          </el-form>

          <p class="auth-switch">
            已有账号？
            <button type="button" class="auth-link" @click="switchMode('login')">登录台账</button>
          </p>
          <p class="auth-terms">你的商单数据仅自己可见，严格保密</p>
        </div>
      </Transition>
    </section>
  </div>
</template>

<style scoped>
/* ================= 动画参数 ================= */
.auth-page {
  --motion-fast: 200ms;
  --motion-card-dur: 320ms;
  --motion-card-ease: cubic-bezier(0.22, 1, 0.36, 1);
  --motion-slide: 40px;
  --mint-soft: rgba(86, 212, 174, 0.12);
}

/* ================= 首次入场（整页只播一次） ================= */

/* 左侧品牌区依次淡入；AuthBrand 不在 Transition 内，切换卡片不会重放 */
.auth-brand :deep(.brand-head) {
  animation: brand-in 380ms var(--motion-card-ease) both;
}

.auth-brand :deep(.brand-title) {
  animation: brand-in 380ms var(--motion-card-ease) 90ms both;
}

.auth-brand :deep(.brand-subtitle) {
  animation: brand-in 380ms var(--motion-card-ease) 160ms both;
}

.auth-brand :deep(.brand-features) {
  animation: brand-in 380ms var(--motion-card-ease) 220ms both;
}

.auth-brand :deep(.brand-foot) {
  animation: brand-in 380ms var(--motion-card-ease) 300ms both;
}

@keyframes brand-in {
  from {
    opacity: 0;
    transform: translateY(10px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* 右侧卡片延迟 100ms 淡入上浮；is-first-enter 由 JS 在首次入场后移除 */
.auth-card.is-first-enter {
  animation: card-first-enter 360ms var(--motion-card-ease) 100ms both;
}

@keyframes card-first-enter {
  from {
    opacity: 0;
    transform: translateY(12px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

/* ================= 卡片切换（mode="out-in"） ================= */

.card-forward-leave-active,
.card-forward-enter-active,
.card-back-leave-active,
.card-back-enter-active {
  transition:
    opacity var(--motion-card-dur) var(--motion-card-ease),
    transform var(--motion-card-dur) var(--motion-card-ease);
}

/* 登录 → 注册：旧卡左移淡出，新卡从右侧滑入 */
.card-forward-leave-to {
  opacity: 0;
  transform: translateX(calc(-1 * var(--motion-slide)));
}

.card-forward-enter-from {
  opacity: 0;
  transform: translateX(var(--motion-slide));
}

/* 注册 → 登录：旧卡右移淡出，新卡从左侧滑入 */
.card-back-leave-to {
  opacity: 0;
  transform: translateX(var(--motion-slide));
}

.card-back-enter-from {
  opacity: 0;
  transform: translateX(calc(-1 * var(--motion-slide)));
}

/* ================= 表单微交互 ================= */

/* 输入框：hover 浅薄荷描边，focus 主薄荷描边 + 极淡光晕 */
.auth-card :deep(.el-input__wrapper) {
  border-radius: 12px;
  background: #fbfdfc;
  box-shadow: inset 0 0 0 1px rgba(23, 184, 144, 0.14);
  transition:
    box-shadow var(--motion-fast) ease,
    background-color var(--motion-fast) ease;
}

.auth-card :deep(.el-input__wrapper:hover) {
  box-shadow: inset 0 0 0 1px rgba(86, 212, 174, 0.55);
}

.auth-card :deep(.el-input__wrapper.is-focus) {
  background: #fff;
  box-shadow:
    inset 0 0 0 1px #35d3a2,
    0 0 0 5px var(--mint-soft);
}

/* 主按钮基础样式在全局 .auth-submit 里，这里只处理「协议锁定 / 解锁」两个状态 */

/* 未勾选协议：置灰锁定 */
.auth-submit.el-button.is-locked,
.auth-submit.el-button.is-locked:hover,
.auth-submit.el-button.is-locked:active {
  opacity: 1;
  background-image: none;
  background-color: #e5ece9;
  color: #a6b4ae;
  box-shadow: none;
  cursor: not-allowed;
  filter: none;
  transform: none;
}

/* 勾选后解锁的轻微弹动 */
.auth-submit.el-button.is-unlocked {
  animation: unlock-pop 260ms var(--motion-card-ease);
}

@keyframes unlock-pop {
  0% {
    transform: scale(1);
  }

  55% {
    transform: scale(1.01);
  }

  100% {
    transform: scale(1);
  }
}

/* 验证码按钮 */
.code-row {
  display: flex;
  gap: 10px;
  width: 100%;
}

.code-row .el-input {
  flex: 1;
}

.code-btn {
  flex: none;
  min-width: 104px;
  height: 40px;
  padding: 0 14px;
  border: 1px solid rgba(23, 184, 144, 0.28);
  border-radius: 12px;
  font-size: 13px;
  color: var(--app-primary-dark);
  background: #f2fbf7;
  cursor: pointer;
  transition:
    background-color var(--motion-fast) ease,
    border-color var(--motion-fast) ease;
}

.code-btn:hover:not(:disabled) {
  border-color: rgba(86, 212, 174, 0.7);
  background: #e9f8f1;
}

.code-btn:disabled {
  color: #b3c0ba;
  border-color: #e2ebe7;
  background: #f6f9f8;
  cursor: not-allowed;
}

/* 小圆点 loading，不用旋转圈 */
.code-dots {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.code-dots i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
  animation: dot-beat 1s ease-in-out infinite;
}

.code-dots i:nth-child(2) {
  animation-delay: 0.14s;
}

.code-dots i:nth-child(3) {
  animation-delay: 0.28s;
}

@keyframes dot-beat {
  0%,
  100% {
    opacity: 0.35;
    transform: translateY(0);
  }

  50% {
    opacity: 1;
    transform: translateY(-2px);
  }
}

/* 协议勾选框：描边生长对勾 */
.agree-item :deep(.el-form-item__content) {
  line-height: 1.6;
}

.agree-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  font-size: 13px;
  color: #7f8f89;
}

.agree {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-right: 2px;
  cursor: pointer;
}

.agree-input {
  position: absolute;
  width: 0;
  height: 0;
  opacity: 0;
}

.agree-box {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  border: 1px solid #c8d6d0;
  border-radius: 4px;
  background: #fff;
  transition:
    border-color var(--motion-fast) ease,
    background-color var(--motion-fast) ease;
}

.agree-box svg {
  width: 12px;
  height: 12px;
  fill: none;
  stroke: #fff;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* 对勾用 dashoffset 从无到有「画」出来 */
.agree-box svg path {
  stroke-dasharray: 22;
  stroke-dashoffset: 22;
  transition: stroke-dashoffset 280ms ease 40ms;
}

.agree:hover .agree-box {
  border-color: rgba(86, 212, 174, 0.8);
}

.agree-input:checked ~ .agree-box {
  border-color: #35d3a2;
  background: #35d3a2;
}

.agree-input:checked ~ .agree-box svg path {
  stroke-dashoffset: 0;
}

.agree-input:focus-visible ~ .agree-box {
  box-shadow: 0 0 0 4px var(--mint-soft);
}

/* 链接：hover 变薄荷绿 + 下划线从中间向两边展开 */
.auth-link {
  position: relative;
  display: inline-block;
  padding: 0;
  border: none;
  border-bottom: none;
  background: none;
  font: inherit;
  font-weight: 600;
  color: var(--app-primary-dark);
  text-decoration: none;
  cursor: pointer;
  transition: color var(--motion-fast) ease;
}

.auth-link::after {
  content: '';
  position: absolute;
  right: 0;
  bottom: -1px;
  left: 0;
  height: 1px;
  background: currentColor;
  transform: scaleX(0);
  transform-origin: center;
  transition: transform 240ms var(--motion-card-ease);
}

.auth-link:hover {
  color: #2ec795;
}

.auth-link:hover::after {
  transform: scaleX(1);
}

/* ================= 降级：仅淡入 + 上浮 8px ================= */
@media (prefers-reduced-motion: reduce) {
  .auth-brand :deep(.brand-head),
  .auth-brand :deep(.brand-title),
  .auth-brand :deep(.brand-subtitle),
  .auth-brand :deep(.brand-features),
  .auth-brand :deep(.brand-foot),
  .auth-card.is-first-enter,
  .auth-submit.el-button.is-unlocked {
    animation: none;
  }

  .card-forward-leave-to,
  .card-back-leave-to {
    transform: none;
  }

  .card-forward-enter-from,
  .card-back-enter-from {
    transform: translateY(8px);
  }

  .auth-submit.el-button:active {
    transform: none;
  }
}
</style>
