import { createRouter, createWebHistory } from 'vue-router';
import MainLayout from '@/layouts/MainLayout.vue';
import { getAccessToken } from '@/utils/token';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    // 登录/注册同页，靠 mode 状态切换，两条路由只是地址栏区分，不重新挂载
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/AuthView.vue'),
      meta: { public: true, title: '登录' },
    },
    {
      path: '/register',
      name: 'register',
      component: () => import('@/views/AuthView.vue'),
      meta: { public: true, title: '注册' },
    },
    {
      path: '/terms',
      name: 'terms',
      component: () => import('@/views/TermsView.vue'),
      // standalone：已登录时也不跳工作台，协议页可能在任意页面新标签打开
      meta: { public: true, standalone: true, title: '用户协议' },
    },
    {
      path: '/privacy',
      name: 'privacy',
      component: () => import('@/views/PrivacyView.vue'),
      meta: { public: true, standalone: true, title: '隐私政策' },
    },
    {
      path: '/',
      component: MainLayout,
      redirect: { name: 'dashboard' },
      children: [
        {
          path: 'dashboard',
          name: 'dashboard',
          component: () => import('@/views/DashboardView.vue'),
          meta: { title: '工作台' },
        },
        {
          path: 'contents',
          name: 'contents',
          component: () => import('@/views/ContentsView.vue'),
          meta: { title: '笔记管理' },
        },
        {
          path: 'transactions',
          name: 'transactions',
          component: () => import('@/views/TransactionsView.vue'),
          meta: { title: '收支流水' },
        },
        {
          path: 'orders',
          name: 'orders',
          component: () => import('@/views/OrdersView.vue'),
          meta: { title: '商单管理' },
        },
        {
          path: 'orders/:id',
          name: 'order-detail',
          component: () => import('@/views/OrderDetailView.vue'),
          meta: { title: '商单详情' },
        },
        {
          path: 'samples',
          name: 'samples',
          component: () => import('@/views/SamplesView.vue'),
          meta: { title: '样品管理' },
        },
        {
          path: 'samples/:id',
          name: 'sample-detail',
          component: () => import('@/views/SampleDetailView.vue'),
          meta: { title: '样品详情' },
        },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});

router.beforeEach((to) => {
  // 协议类页面不参与登录态跳转，任何状态都可直接访问
  if (to.meta.standalone) return true;

  const hasToken = Boolean(getAccessToken());
  if (to.meta.public) {
    return hasToken ? { name: 'dashboard' } : true;
  }
  if (!hasToken) {
    return { name: 'login', query: { redirect: to.fullPath } };
  }
  return true;
});

router.afterEach((to) => {
  const title = to.meta.title as string | undefined;
  document.title = title ? `${title} · 簿主` : '簿主 - 博主台账';
});

export default router;
