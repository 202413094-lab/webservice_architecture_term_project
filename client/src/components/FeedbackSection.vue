<script setup>
// 승인된 테스터 쪽: 피드백 제출, 내 피드백의 처리 상태·모집자 메모 확인, ‘접수’ 상태에서 수정·삭제 (계획서 그림 2)
import { computed, ref, watch } from 'vue';
import { feedbacks } from '../api.js';
import { FEEDBACK_STATUS, formatDateTime } from '../format.js';

const props = defineProps({ recruitment: { type: Object, required: true } });
const items = ref([]);
const draft = ref('');
const editing = ref(null);    // 수정 중인 피드백 ID
const editText = ref('');
const busy = ref(false);
const error = ref('');
const notice = ref('');

const isOpen = computed(() => props.recruitment.status === 'OPEN');
const canChange = (fb) => isOpen.value && fb.status === 'RECEIVED';

async function load() {
  try { items.value = await feedbacks.list(props.recruitment.id); }
  catch (e) { error.value = e.message; }
}
watch(() => [props.recruitment.id, props.recruitment.status], load, { immediate: true });

async function run(action, message) {
  busy.value = true;
  error.value = '';
  notice.value = '';
  try {
    await action();
    notice.value = message;
    return true;
  } catch (e) {
    error.value = e.message;
    return false;
  } finally {
    busy.value = false;
    await load();
  }
}

async function submit() {
  if (await run(() => feedbacks.submit(props.recruitment.id, draft.value), '피드백을 제출했습니다.')) draft.value = '';
}
function startEdit(fb) {
  editing.value = fb.id;
  editText.value = fb.content;
}
async function saveEdit(fb) {
  if (await run(() => feedbacks.edit(fb.id, editText.value), '피드백을 수정했습니다.')) editing.value = null;
}
function remove(fb) {
  if (!confirm('피드백을 삭제할까요? 삭제하면 모집자에게도 보이지 않습니다.')) return;
  run(() => feedbacks.remove(fb.id), '피드백을 삭제했습니다.');
}
</script>

<template>
  <section>
    <h2>내 피드백 <small class="muted">({{ items.length }}건)</small></h2>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>

    <form v-if="isOpen" class="feedback-form" @submit.prevent="submit">
      <label>새 피드백 <small>(5000자 이하, 여러 건 제출할 수 있습니다. 모집자가 검토를 시작하면 수정·삭제할 수 없습니다)</small>
        <textarea v-model="draft" maxlength="5000" required placeholder="발견한 버그, 불편했던 점, 개선 아이디어를 적어 주세요."></textarea>
      </label>
      <button :disabled="busy">피드백 제출</button>
    </form>
    <p v-else class="muted">모집이 종료되어 새 피드백을 제출하거나 수정할 수 없습니다. 모집자의 처리 결과는 계속 여기에서 볼 수 있습니다.</p>

    <ul class="list feedback-list">
      <li v-for="fb in items" :key="fb.id" class="feedback">
        <div class="feedback-head">
          <span class="badge" :class="FEEDBACK_STATUS[fb.status].tone">{{ FEEDBACK_STATUS[fb.status].text }}</span>
          <small class="muted">{{ formatDateTime(fb.createdAt) }}</small>
        </div>
        <form v-if="editing === fb.id" @submit.prevent="saveEdit(fb)">
          <textarea v-model="editText" maxlength="5000" required></textarea>
          <div class="actions">
            <button :disabled="busy">저장</button>
            <button type="button" class="secondary" :disabled="busy" @click="editing = null">그만두기</button>
          </div>
        </form>
        <template v-else>
          <p class="content">{{ fb.content }}</p>
          <p v-if="fb.recruiterMemo" class="memo">모집자 메모: {{ fb.recruiterMemo }}</p>
          <div v-if="canChange(fb)" class="actions">
            <button class="secondary" :disabled="busy" @click="startEdit(fb)">수정</button>
            <button class="danger" :disabled="busy" @click="remove(fb)">삭제</button>
          </div>
        </template>
      </li>
    </ul>
  </section>
</template>
