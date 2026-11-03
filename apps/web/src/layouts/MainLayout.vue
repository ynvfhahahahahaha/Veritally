<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { useAuthStore } from '@/stores/auth';
import BrandLogo from '@/components/BrandLogo.vue';

const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();

const activeMenu = computed(() => `/${route.path.split('/')[1] ?? ''}`);
const pageTitle = computed(() => (route.meta.title as string | undefined) ?? '');
const avatarText = computed(() => {
  const source = authStore.nickname || authStore.phone;
  return source ? source.slice(0, 1).toUpperCase() : '簿';
});

onMounted(() => {
  // 刷新页面后 store 里的 user 丢失，用 token 重新拉一次资料
  if (!authStore.user) {
    authStore.fetchProfile().catch(() => {});
  }
});

async function handleCommand(command: string | number | object): Promise<void> {
  if (command !== 'logout') return;
  try {
    await ElMessageBox.confirm('确定退出登录吗？', '提示', {
      confirmButtonText: '退出',
      cancelButtonText: '取消',
      type: 'warning',
    });
  } catch {
    return;
  }
  await authStore.logout();
  ElMessage.success('已退出登录');
  await router.replace({ name: 'login' });
}
</script>

<template>
  <el-container class="layout">
    <el-aside width="220px" class="layout-aside">
      <div class="brand">
        <!-- 统一 Logo 组件：改 public/logo.svg 即可全站换图 -->
        <BrandLogo />
        <span class="brand-name">簿主</span>
      </div>
      <el-menu :default-active="activeMenu" router class="layout-menu">
        <el-menu-item index="/dashboard">工作台</el-menu-item>
        <el-menu-item index="/contents">笔记管理</el-menu-item>
        <el-menu-item index="/transactions">收支流水</el-menu-item>
        <el-menu-item index="/orders">商单管理</el-menu-item>
        <el-menu-item index="/samples">样品管理</el-menu-item>
      </el-menu>
      <div class="aside-footer">博主台账 · MVP</div>
    </el-aside>

    <el-container>
      <el-header class="layout-header">
        <div class="page-title">{{ pageTitle }}</div>
        <el-dropdown @command="handleCommand">
          <span class="user-trigger">
            <span class="user-avatar">{{ avatarText }}</span>
            {{ authStore.nickname || authStore.phone || '我的账号' }}
          </span>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="logout">退出登录</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </el-header>

      <el-main class="layout-main">
        <router-view />
      </el-main>
    </el-container>
  </el-container>
</template>

<style scoped>
.layout {
  height: 100vh;
}

.layout-aside {
  display: flex;
  flex-direction: column;
  background: #fff;
  border-right: 1px solid var(--app-border);
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 56px;
  padding: 0 20px;
}

/* Logo 组件：侧边栏 30px，不加投影 */
.brand-logo {
  --logo-size: 30px;
  --logo-shadow: none;
}

.brand-name {
  font-size: calc(17px * var(--app-ui-scale));
  font-weight: 700;
  letter-spacing: 1px;
  color: var(--app-text);
}

.layout-menu {
  flex: 1;
  border-right: none;
}

.aside-footer {
  padding: 16px 20px;
  font-size: calc(12px * var(--app-ui-scale));
  color: var(--app-text-secondary);
}

.layout-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 56px;
  background: #fff;
  border-bottom: 1px solid var(--app-border);
}

.page-title {
  font-size: calc(16px * var(--app-ui-scale));
  font-weight: 500;
}

.user-trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  font-size: calc(14px * var(--app-ui-scale));
  color: var(--app-text-secondary);
  outline: none;
}

.user-avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  font-size: 13px;
  font-weight: 600;
  color: var(--app-primary-dark);
  background: var(--el-color-primary-light-9);
}

.layout-main {
  padding: 20px;
  background: var(--app-bg);
}
</style>
