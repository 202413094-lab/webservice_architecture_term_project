<script setup>
import { ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { recruitments } from '../api.js';
import { formatDateTime, statusBadges } from '../format.js';

const route = useRoute();
const router = useRouter();
const items = ref([]);
const meta = ref(null);
const error = ref('');
const loading = ref(true);

// 페이지 번호를 주소에 두어 새로고침해도 같은 페이지를 보여 준다
async function load() {
  loading.value = true;
  error.value = '';
  try {
    const data = await recruitments.list(Number(route.query.page) || 1);
    items.value = data.items;
    meta.value = data.meta;
  } catch (e) {
    error.value = e.message;
  } finally {
    loading.value = false;
  }
}
watch(() => route.query.page, load, { immediate: true });
const go = (page) => router.push({ query: { ...route.query, page } });
</script>

<template>
  <h1>테스트 모집글</h1>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <p v-else-if="loading" class="muted">불러오는 중…</p>
  <p v-else-if="!items.length" class="card muted">아직 모집글이 없습니다. 첫 모집글을 올려 보세요.</p>
  <ul v-else class="list">
    <li v-for="r in items" :key="r.id" class="card item">
      <RouterLink :to="`/recruitments/${r.id}`" class="item-title">{{ r.title }}</RouterLink>
      <div class="badges">
        <span v-for="b in statusBadges(r)" :key="b.text" class="badge" :class="b.tone">{{ b.text }}</span>
      </div>
      <p class="meta-line">
        <strong>{{ r.gameName }}</strong> · {{ r.genre }} · 승인 {{ r.approvedCount }}/{{ r.capacity }}명
      </p>
      <p class="meta-line muted">신청 마감 {{ formatDateTime(r.applyDeadline) }} · {{ r.authorNickname }}</p>
    </li>
  </ul>
  <nav v-if="meta && meta.totalPages > 1" class="pager" aria-label="페이지">
    <button class="secondary" :disabled="!meta.hasPrev" @click="go(meta.page - 1)">이전</button>
    <span>{{ meta.page }} / {{ meta.totalPages }}</span>
    <button class="secondary" :disabled="!meta.hasNext" @click="go(meta.page + 1)">다음</button>
  </nav>
</template>
