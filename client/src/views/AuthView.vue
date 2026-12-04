<script setup>
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { auth } from '../api.js';

const route = useRoute();
const router = useRouter();
const mode = ref('login');
const email = ref('');
const nickname = ref('');
const password = ref('');
const busy = ref(false);
const error = ref('');

async function submit() {
  busy.value = true;
  error.value = '';
  try {
    if (mode.value === 'login') await auth.login(email.value, password.value);
    else await auth.signup(email.value, nickname.value, password.value);
    const next = typeof route.query.next === 'string' && route.query.next.startsWith('/') ? route.query.next : '/recruitments';
    router.push(next);
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="card narrow">
    <div class="tabs" role="tablist">
      <button role="tab" :aria-selected="mode === 'login'" :class="{ active: mode === 'login' }" @click="mode = 'login'; error = ''">로그인</button>
      <button role="tab" :aria-selected="mode === 'signup'" :class="{ active: mode === 'signup' }" @click="mode = 'signup'; error = ''">회원가입</button>
    </div>
    <form @submit.prevent="submit">
      <label>이메일<input type="email" v-model="email" autocomplete="email" maxlength="254" required /></label>
      <label v-if="mode === 'signup'">닉네임<input v-model="nickname" maxlength="30" required /></label>
      <label>
        비밀번호
        <input type="password" v-model="password" :minlength="mode === 'signup' ? 8 : 1" maxlength="72"
          :autocomplete="mode === 'signup' ? 'new-password' : 'current-password'" required />
        <small v-if="mode === 'signup'">8자 이상</small>
      </label>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <button :disabled="busy">{{ mode === 'login' ? '로그인' : '가입하고 시작하기' }}</button>
    </form>
  </section>
</template>
