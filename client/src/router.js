import { createRouter, createWebHistory } from 'vue-router';
import { session } from './session.js';
import AuthView from './views/AuthView.vue';
import RecruitmentListView from './views/RecruitmentListView.vue';
import RecruitmentDetailView from './views/RecruitmentDetailView.vue';
import RecruitmentFormView from './views/RecruitmentFormView.vue';
import MyActivityView from './views/MyActivityView.vue';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/recruitments' },
    { path: '/login', component: AuthView },
    { path: '/recruitments', component: RecruitmentListView },
    { path: '/recruitments/new', component: RecruitmentFormView, meta: { requiresLogin: true } },
    { path: '/recruitments/:id(\\d+)', component: RecruitmentDetailView, props: true },
    { path: '/recruitments/:id(\\d+)/edit', component: RecruitmentFormView, props: true, meta: { requiresLogin: true } },
    { path: '/me', component: MyActivityView, meta: { requiresLogin: true } },
    { path: '/me/applications', redirect: '/me' },
    { path: '/:pathMatch(.*)*', redirect: '/recruitments' },
  ],
});

// 화면 이동만 막는다. 실제 보호는 서버의 인증 검사가 한다.
router.beforeEach((to) => {
  if (to.meta.requiresLogin && !session.user) return { path: '/login', query: { next: to.fullPath } };
});
