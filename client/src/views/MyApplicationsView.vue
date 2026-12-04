<script setup>
// 내 신청 목록. 4단계 ‘내 활동’ 화면의 신청 부분이 된다 (9장 #16)
import { onMounted, ref } from 'vue';
import { applications } from '../api.js';
import { APPLICATION_STATUS, formatDateTime } from '../format.js';

const items = ref([]);
const loaded = ref(false);
const error = ref('');

onMounted(async () => {
  try { items.value = await applications.listMine(); }
  catch (e) { error.value = e.message; }
  finally { loaded.value = true; }
});
</script>

<template>
  <h1>내 신청</h1>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <p v-else-if="loaded && !items.length" class="card muted">아직 신청한 모집글이 없습니다.</p>
  <ul v-else class="list">
    <li v-for="a in items" :key="a.id" class="card item">
      <div class="badges">
        <span class="badge" :class="APPLICATION_STATUS[a.status].tone">{{ APPLICATION_STATUS[a.status].text }}</span>
        <span v-if="a.recruitmentStatus === 'CLOSED'" class="badge closed">모집 종료</span>
      </div>
      <RouterLink :to="`/recruitments/${a.recruitmentId}`" class="item-title">{{ a.recruitmentTitle }}</RouterLink>
      <p class="meta-line muted">{{ a.gameName }} · 마지막 변경 {{ formatDateTime(a.updatedAt) }}</p>
      <p v-if="a.status === 'REJECTED'" class="reject-reason">거절 사유: {{ a.rejectReason }}</p>
    </li>
  </ul>
</template>
