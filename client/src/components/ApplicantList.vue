<script setup>
// 모집자 쪽: 신청 목록과 승인·거절 (계획서 그림 1). 거절은 사유를 입력해야 확정된다 (9장 #30).
import { computed, ref, watch } from 'vue';
import { applications } from '../api.js';
import { APPLICATION_STATUS, formatDateTime } from '../format.js';

const props = defineProps({ recruitment: { type: Object, required: true } });
const emit = defineEmits(['changed']);
const items = ref([]);
const busy = ref(false);
const error = ref('');
const notice = ref('');
const rejecting = ref(null);   // 거절 사유를 입력 중인 신청 ID
const reason = ref('');

async function load() {
  try { items.value = await applications.forRecruitment(props.recruitment.id); }
  catch (e) { error.value = e.message; }
}
watch(() => [props.recruitment.id, props.recruitment.updatedAt, props.recruitment.status], load, { immediate: true });

const approveBlocked = computed(() => {
  const r = props.recruitment;
  if (r.status !== 'OPEN') return '종료된 모집글입니다.';
  if (r.isDeadlinePassed) return '신청 마감 시각이 지나 승인할 수 없습니다.';
  if (r.isFull) return '정원이 모두 찼습니다.';
  return '';
});

async function run(action, message) {
  busy.value = true;
  error.value = '';
  notice.value = '';
  try {
    await action();
    notice.value = message;
    rejecting.value = null;
    reason.value = '';
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
    await load();
    emit('changed');
  }
}

const approve = (a) => run(() => applications.approve(a.id), `${a.applicantNickname} 님을 승인했습니다.`);
function startReject(a) {
  rejecting.value = a.id;
  reason.value = '';
  error.value = '';
}
const confirmReject = (a) => run(() => applications.reject(a.id, reason.value), `${a.applicantNickname} 님의 신청을 거절했습니다.`);
</script>

<template>
  <section class="applicants">
    <h2>신청자 <small class="muted">({{ items.length }}명)</small></h2>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <p v-if="!items.length" class="muted">아직 신청자가 없습니다.</p>
    <ul v-else class="list">
      <li v-for="a in items" :key="a.id" class="applicant">
        <div class="applicant-head">
          <strong>{{ a.applicantNickname }}</strong>
          <span class="badge" :class="APPLICATION_STATUS[a.status].tone">{{ APPLICATION_STATUS[a.status].text }}</span>
          <small class="muted">신청 {{ formatDateTime(a.createdAt) }}</small>
        </div>
        <p v-if="a.status === 'REJECTED'" class="reject-reason">거절 사유: {{ a.rejectReason }}</p>

        <div v-if="a.status === 'PENDING'" class="actions">
          <template v-if="rejecting !== a.id">
            <button :disabled="busy || Boolean(approveBlocked)" @click="approve(a)">승인</button>
            <button class="secondary" :disabled="busy" @click="startReject(a)">거절</button>
            <small v-if="approveBlocked" class="muted">{{ approveBlocked }}</small>
          </template>
          <form v-else class="reject-form" @submit.prevent="confirmReject(a)">
            <label>거절 사유 <small>(필수, 200자 이하, 신청자에게 보입니다)</small>
              <input v-model="reason" maxlength="200" required autofocus placeholder="예: 테스트 환경(PC 사양)이 맞지 않습니다." />
            </label>
            <div class="actions">
              <button class="danger" :disabled="busy">거절 확정</button>
              <button type="button" class="secondary" :disabled="busy" @click="rejecting = null">그만두기</button>
            </div>
          </form>
        </div>
      </li>
    </ul>
  </section>
</template>
