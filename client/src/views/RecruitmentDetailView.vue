<script setup>
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { recruitments, isAuthor } from '../api.js';
import { formatDateTime, statusBadges } from '../format.js';
import ApplySection from '../components/ApplySection.vue';
import ApplicantList from '../components/ApplicantList.vue';
import FeedbackSection from '../components/FeedbackSection.vue';
import FeedbackBoard from '../components/FeedbackBoard.vue';

const props = defineProps({ id: { type: String, required: true } });
const router = useRouter();
const r = ref(null);
const error = ref('');
const notice = ref('');
const busy = ref(false);
const myApplicationStatus = ref(null);

async function load() {
  error.value = '';
  try { r.value = await recruitments.get(props.id); }
  catch (e) { r.value = null; error.value = e.message; }
}
watch(() => props.id, load, { immediate: true });
// 신청 상태가 바뀌면 승인 수·정원 마감 표시를 다시 받아 온다 (오류 문구는 건드리지 않음)
async function refresh() {
  try { r.value = await recruitments.get(props.id); } catch { /* 상세 오류는 다음 조회에서 표시 */ }
}

const mine = computed(() => isAuthor(r.value));
const canDelete = computed(() => r.value?.status === 'OPEN' && r.value.applicationCount === 0);

async function run(action) {
  busy.value = true;
  error.value = '';
  notice.value = '';
  try { await action(); }
  catch (e) { error.value = e.message; await load().catch(() => {}); }
  finally { busy.value = false; }
}

function close() {
  const pending = r.value.pendingCount;
  const warn = pending ? `\n승인 대기 신청 ${pending}건은 사유 ‘모집 종료’로 거절됩니다.` : '';
  if (!confirm(`모집을 종료할까요? 종료한 글은 다시 열 수 없습니다.${warn}`)) return;
  run(async () => {
    const result = await recruitments.close(r.value.id);
    r.value = result.recruitment;
    notice.value = result.rejectedCount ? `모집을 종료했습니다. 대기 신청 ${result.rejectedCount}건을 거절했습니다.` : '모집을 종료했습니다.';
  });
}

function remove() {
  if (!confirm('모집글을 삭제할까요? 되돌릴 수 없습니다.')) return;
  run(async () => {
    await recruitments.remove(r.value.id);
    router.push('/recruitments');
  });
}
</script>

<template>
  <p><RouterLink to="/recruitments">← 목록</RouterLink></p>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <p v-if="notice" class="notice" role="status">{{ notice }}</p>
  <article v-if="r" class="card">
    <div class="badges">
      <span v-for="b in statusBadges(r)" :key="b.text" class="badge" :class="b.tone">{{ b.text }}</span>
    </div>
    <h1>{{ r.title }}</h1>
    <dl class="facts">
      <div><dt>게임</dt><dd>{{ r.gameName }}</dd></div>
      <div><dt>장르</dt><dd>{{ r.genre }}</dd></div>
      <div><dt>정원</dt><dd>승인 {{ r.approvedCount }} / {{ r.capacity }}명</dd></div>
      <div><dt>신청 마감</dt><dd>{{ formatDateTime(r.applyDeadline) }}</dd></div>
      <div><dt>모집자</dt><dd>{{ r.authorNickname }}</dd></div>
      <div v-if="r.closedAt"><dt>종료</dt><dd>{{ formatDateTime(r.closedAt) }}</dd></div>
    </dl>
    <h2>테스트 설명</h2>
    <p class="content">{{ r.description }}</p>

    <div v-if="mine && r.status === 'OPEN'" class="actions owner">
      <RouterLink :to="`/recruitments/${r.id}/edit`" class="button secondary">수정</RouterLink>
      <button :disabled="busy" @click="close">모집 종료</button>
      <button v-if="canDelete" class="danger" :disabled="busy" @click="remove">삭제</button>
      <small v-else class="muted">신청 기록이 있어 삭제할 수 없습니다. 테스트가 끝나면 종료하세요.</small>
    </div>
    <p v-else-if="mine" class="muted">종료된 모집글은 수정하거나 다시 열 수 없습니다.</p>
  </article>
  <template v-if="r && mine">
    <article class="card">
      <ApplicantList :recruitment="r" @changed="refresh" />
    </article>
    <article class="card">
      <FeedbackBoard :recruitment="r" />
    </article>
  </template>
  <template v-else-if="r">
    <article class="card">
      <ApplySection :recruitment="r" @changed="refresh" @status="myApplicationStatus = $event" />
    </article>
    <article v-if="myApplicationStatus === 'APPROVED'" class="card">
      <FeedbackSection :recruitment="r" />
    </article>
  </template>
</template>
