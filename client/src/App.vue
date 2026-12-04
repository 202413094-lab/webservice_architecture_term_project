<script setup>
import { useRouter } from 'vue-router';
import { session } from './session.js';
import { auth } from './api.js';

const router = useRouter();
function logout() {
  auth.logout();
  router.push('/recruitments');
}
</script>

<template>
  <header class="topbar">
    <RouterLink to="/recruitments" class="brand">PLAYTEST <span>모집 · 피드백</span></RouterLink>
    <nav>
      <template v-if="session.user">
        <RouterLink to="/me/applications" class="button secondary">내 신청</RouterLink>
        <RouterLink to="/recruitments/new" class="button">모집글 쓰기</RouterLink>
        <span class="who">{{ session.user.nickname }}</span>
        <button class="secondary" @click="logout">로그아웃</button>
      </template>
      <RouterLink v-else to="/login" class="button">로그인 · 회원가입</RouterLink>
    </nav>
  </header>
  <main>
    <RouterView />
  </main>
</template>
