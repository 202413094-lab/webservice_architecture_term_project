<script setup>
// 모집자 쪽: 받은 피드백 목록과 처리 (검토 시작 → 반영 완료 / 반영 보류, 보류 → 재검토), ‘검토 중’ 메모 (계획서 그림 2, #27)
// 버튼은 서버의 허용 전이와 같은 것만 보여 준다. 실제 검사는 서버가 한다.
import { computed, ref, watch } from 'vue';
import { feedbacks } from '../api.js';
import { FEEDBACK_STATUS, formatDateTime } from '../format.js';

const props = defineProps({ recruitment: { type: Object, required: true } });
const items = ref([]);
const filter = ref('ALL');
const memoDrafts = ref({});
const busy = ref(false);
const error = ref('');
const notice = ref('');

const NEXT = {
  RECEIVED: [{ to: 'REVIEWING', label: '검토 시작' }],
  REVIEWING: [{ to: 'APPLIED', label: '반영 완료' }, { to: 'ON_HOLD', label: '반영 보류', secondary: true }],
  ON_HOLD: [{ to: 'REVIEWING', label: '재검토' }],
  APPLIED: [],
};

async function load() {
  try {
    items.value = await feedbacks.list(props.recruitment.id);
    // 다른 피드백을 처리해도 아직 저장하지 않은 메모 입력은 지우지 않는다
    for (const fb of items.value) if (!(fb.id in memoDrafts.value)) memoDrafts.value[fb.id] = fb.recruiterMemo ?? '';
  } catch (e) { error.value = e.message; }
}
watch(() => props.recruitment.id, load, { immediate: true });

const counts = computed(() => {
  const c = { ALL: items.value.length };
  for (const fb of items.value) c[fb.status] = (c[fb.status] ?? 0) + 1;
  return c;
});
const shown = computed(() => (filter.value === 'ALL' ? items.value : items.value.filter((fb) => fb.status === filter.value)));

async function run(action, message) {
  busy.value = true;
  error.value = '';
  notice.value = '';
  try {
    await action();
    notice.value = message;
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
    await load();
  }
}

const move = (fb, step) => run(() => feedbacks.changeStatus(fb.id, step.to), `${fb.authorNickname} 님의 피드백을 ‘${FEEDBACK_STATUS[step.to].text}’ 상태로 바꿨습니다.`);
const saveMemo = (fb) => run(() => feedbacks.setMemo(fb.id, memoDrafts.value[fb.id]), '메모를 저장했습니다.');
</script>

<template>
  <section>
    <h2>받은 피드백 <small class="muted">({{ items.length }}건)</small></h2>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <p v-if="!items.length" class="muted">아직 받은 피드백이 없습니다. 승인한 테스터가 제출하면 여기에 나타납니다.</p>
    <template v-else>
      <div class="tabs" role="tablist">
        <button role="tab" :class="{ active: filter === 'ALL' }" @click="filter = 'ALL'">전체 {{ counts.ALL }}</button>
        <button v-for="(s, key) in FEEDBACK_STATUS" :key="key" role="tab" :class="{ active: filter === key }" @click="filter = key">
          {{ s.text }} {{ counts[key] ?? 0 }}
        </button>
      </div>
      <p v-if="!shown.length" class="muted">이 상태인 피드백이 없습니다.</p>
      <ul class="list feedback-list">
        <li v-for="fb in shown" :key="fb.id" class="feedback">
          <div class="feedback-head">
            <strong>{{ fb.authorNickname }}</strong>
            <span class="badge" :class="FEEDBACK_STATUS[fb.status].tone">{{ FEEDBACK_STATUS[fb.status].text }}</span>
            <small class="muted">{{ formatDateTime(fb.createdAt) }}</small>
          </div>
          <p class="content">{{ fb.content }}</p>

          <form v-if="fb.status === 'REVIEWING'" class="memo-form" @submit.prevent="saveMemo(fb)">
            <label>처리 메모 <small>(1000자 이하, 테스터에게 보입니다. ‘검토 중’일 때만 고칠 수 있습니다)</small>
              <textarea v-model="memoDrafts[fb.id]" maxlength="1000" placeholder="예: 다음 패치에서 판정 범위를 줄이겠습니다."></textarea>
            </label>
            <button class="secondary" :disabled="busy">메모 저장</button>
          </form>
          <p v-else-if="fb.recruiterMemo" class="memo">처리 메모: {{ fb.recruiterMemo }}</p>

          <div v-if="NEXT[fb.status].length" class="actions">
            <button v-for="step in NEXT[fb.status]" :key="step.to" :class="{ secondary: step.secondary }" :disabled="busy" @click="move(fb, step)">
              {{ step.label }}
            </button>
          </div>
        </li>
      </ul>
    </template>
  </section>
</template>
