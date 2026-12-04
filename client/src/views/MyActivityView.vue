<script setup>
// 내 활동 (9장 #16, 별도 페이지): 내 신청과 결과, 내 피드백과 처리 상태, 내가 올린 모집글
// 2단계 ‘내 신청’ 화면을 이 화면의 탭으로 합쳤다
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { applications, feedbacks, recruitments } from '../api.js';
import { APPLICATION_STATUS, FEEDBACK_STATUS, formatDateTime, statusBadges } from '../format.js';

const TABS = [
  { key: 'applications', label: '내 신청' },
  { key: 'feedbacks', label: '내 피드백' },
  { key: 'recruitments', label: '내 모집글' },
];
const route = useRoute();
const router = useRouter();
const tab = computed(() => (TABS.some((t) => t.key === route.query.tab) ? route.query.tab : 'applications'));
const data = ref({ applications: [], feedbacks: [], recruitments: [] });
const loaded = ref(false);
const error = ref('');

async function load() {
  error.value = '';
  try {
    const [a, f, r] = await Promise.all([applications.listMine(), feedbacks.listMine(), recruitments.listMine()]);
    data.value = { applications: a, feedbacks: f, recruitments: r };
  } catch (e) {
    error.value = e.message;
  } finally {
    loaded.value = true;
  }
}
watch(tab, load, { immediate: true });
const select = (key) => router.replace({ query: key === 'applications' ? {} : { tab: key } });
</script>

<template>
  <h1>내 활동</h1>
  <div class="tabs" role="tablist">
    <button v-for="t in TABS" :key="t.key" role="tab" :aria-selected="tab === t.key" :class="{ active: tab === t.key }" @click="select(t.key)">
      {{ t.label }} {{ loaded ? data[t.key].length : '' }}
    </button>
  </div>
  <p v-if="error" class="error" role="alert">{{ error }}</p>

  <template v-else-if="loaded && tab === 'applications'">
    <p v-if="!data.applications.length" class="card muted">아직 신청한 모집글이 없습니다. <RouterLink to="/recruitments?available=true">신청 가능한 글 보기</RouterLink></p>
    <ul v-else class="list">
      <li v-for="a in data.applications" :key="a.id" class="card item">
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

  <template v-else-if="loaded && tab === 'feedbacks'">
    <p v-if="!data.feedbacks.length" class="card muted">아직 제출한 피드백이 없습니다. 승인된 모집글의 상세 화면에서 제출할 수 있습니다.</p>
    <ul v-else class="list">
      <li v-for="fb in data.feedbacks" :key="fb.id" class="card item">
        <div class="badges">
          <span class="badge" :class="FEEDBACK_STATUS[fb.status].tone">{{ FEEDBACK_STATUS[fb.status].text }}</span>
          <span v-if="fb.recruitmentStatus === 'CLOSED'" class="badge closed">모집 종료</span>
        </div>
        <RouterLink :to="`/recruitments/${fb.recruitmentId}`" class="item-title">{{ fb.recruitmentTitle }}</RouterLink>
        <p class="content">{{ fb.content }}</p>
        <p v-if="fb.recruiterMemo" class="memo">모집자 메모: {{ fb.recruiterMemo }}</p>
        <p class="meta-line muted">제출 {{ formatDateTime(fb.createdAt) }} · 마지막 변경 {{ formatDateTime(fb.updatedAt) }}</p>
      </li>
    </ul>
  </template>

  <template v-else-if="loaded && tab === 'recruitments'">
    <p v-if="!data.recruitments.length" class="card muted">아직 올린 모집글이 없습니다. <RouterLink to="/recruitments/new">모집글 쓰기</RouterLink></p>
    <ul v-else class="list">
      <li v-for="r in data.recruitments" :key="r.id" class="card item">
        <div class="badges">
          <span v-for="b in statusBadges(r)" :key="b.text" class="badge" :class="b.tone">{{ b.text }}</span>
        </div>
        <RouterLink :to="`/recruitments/${r.id}`" class="item-title">{{ r.title }}</RouterLink>
        <p class="meta-line">승인 {{ r.approvedCount }}/{{ r.capacity }}명 · 승인 대기 {{ r.pendingCount }}건</p>
        <p class="meta-line muted">신청 마감 {{ formatDateTime(r.applyDeadline) }}</p>
      </li>
    </ul>
  </template>
</template>
