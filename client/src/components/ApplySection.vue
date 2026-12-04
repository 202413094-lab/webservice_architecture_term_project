<script setup>
// 신청자 쪽: 내 신청 상태, 신청·취소·재신청 (계획서 그림 1). 버튼 비활성화는 안내용이고 실제 검사는 서버가 한다.
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { session } from '../session.js';
import { applications } from '../api.js';
import { APPLICATION_STATUS, formatDateTime } from '../format.js';

const props = defineProps({ recruitment: { type: Object, required: true } });
const emit = defineEmits(['changed', 'status']);
const route = useRoute();
const mine = ref(null);
const loaded = ref(false);
const busy = ref(false);
const error = ref('');
const notice = ref('');

async function load() {
  if (!session.user) return;
  try { mine.value = (await applications.mine(props.recruitment.id)).application; }
  catch (e) { error.value = e.message; }
  finally { loaded.value = true; }
}
watch(() => [props.recruitment.id, session.user?.id], load, { immediate: true });
// 상세 화면이 승인 여부를 알아야 피드백 상자를 보여 줄 수 있다
watch(() => mine.value?.status ?? null, (status) => emit('status', status), { immediate: true });

// 신청을 받지 않는 이유 (서버 409 사유와 같은 문구)
const blockedReason = computed(() => {
  const r = props.recruitment;
  if (r.status !== 'OPEN') return '종료된 모집글에는 신청할 수 없습니다.';
  if (r.isDeadlinePassed) return '신청 마감 시각이 지났습니다.';
  if (r.isFull) return '정원이 모두 찼습니다.';
  return '';
});

async function run(action, message) {
  busy.value = true;
  error.value = '';
  notice.value = '';
  try {
    mine.value = await action();
    notice.value = message;
  } catch (e) {
    error.value = e.message;
    await load();
  } finally {
    busy.value = false;
    emit('changed');
  }
}

const apply = () => run(() => applications.apply(props.recruitment.id), '신청했습니다. 모집자의 승인을 기다려 주세요.');
function cancel() {
  if (!confirm('신청을 취소할까요? 모집 조건이 맞으면 나중에 다시 신청할 수 있습니다.')) return;
  run(() => applications.cancel(mine.value.id), '신청을 취소했습니다.');
}
</script>

<template>
  <section class="apply-box">
    <h2>참가 신청</h2>
    <p v-if="!session.user" class="muted">
      신청하려면 <RouterLink :to="{ path: '/login', query: { next: route.fullPath } }">로그인</RouterLink>하세요.
    </p>
    <template v-else-if="loaded">
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <p v-if="notice" class="notice" role="status">{{ notice }}</p>

      <div v-if="mine" class="my-application">
        <span class="badge" :class="APPLICATION_STATUS[mine.status].tone">{{ APPLICATION_STATUS[mine.status].text }}</span>
        <small class="muted">{{ formatDateTime(mine.updatedAt) }}</small>
        <p v-if="mine.status === 'PENDING'">모집자의 승인을 기다리고 있습니다.</p>
        <p v-else-if="mine.status === 'APPROVED'">승인되었습니다. 테스트에 참여하고 아래에서 피드백을 제출해 주세요.</p>
        <p v-else-if="mine.status === 'REJECTED'" class="reject-reason">거절 사유: {{ mine.rejectReason }}</p>
        <p v-else-if="mine.status === 'CANCELLED'">신청을 취소했습니다.</p>
      </div>

      <div class="actions">
        <button v-if="mine?.status === 'PENDING'" class="secondary" :disabled="busy" @click="cancel">신청 취소</button>
        <template v-if="!mine || mine.status === 'CANCELLED'">
          <button :disabled="busy || Boolean(blockedReason)" @click="apply">{{ mine ? '다시 신청' : '신청하기' }}</button>
          <small v-if="blockedReason" class="muted">{{ blockedReason }}</small>
        </template>
      </div>
    </template>
  </section>
</template>
