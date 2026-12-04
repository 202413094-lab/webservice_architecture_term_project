<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { recruitments, isAuthor } from '../api.js';
import { toLocalInput, fromLocalInput } from '../format.js';

// id가 있으면 수정, 없으면 작성
const props = defineProps({ id: { type: String, default: '' } });
const router = useRouter();
const editing = computed(() => Boolean(props.id));
const form = reactive({ title: '', gameName: '', genre: '', description: '', capacity: 3, deadline: '' });
const original = ref(null);
const error = ref('');
const busy = ref(false);

async function load() {
  error.value = '';
  if (!editing.value) {
    original.value = null;
    Object.assign(form, { title: '', gameName: '', genre: '', description: '', capacity: 3, deadline: toLocalInput(new Date(Date.now() + 7 * 86400000)) });
    return;
  }
  try {
    const r = await recruitments.get(props.id);
    if (!isAuthor(r)) { error.value = '모집글 작성자만 수정할 수 있습니다.'; return; }
    original.value = r;
    Object.assign(form, { title: r.title, gameName: r.gameName, genre: r.genre, description: r.description, capacity: r.capacity, deadline: toLocalInput(r.applyDeadline) });
  } catch (e) {
    error.value = e.message;
  }
}
watch(() => props.id, load, { immediate: true });

// 마감 입력칸은 분 단위라, 손대지 않았으면 원래 값을 그대로 보낸다 (마감이 지난 글의 잠금 규칙 #29 오판 방지)
const deadlineLocked = computed(() => original.value?.isDeadlinePassed);
function deadlineValue() {
  if (original.value && form.deadline === toLocalInput(original.value.applyDeadline)) return original.value.applyDeadline;
  return fromLocalInput(form.deadline);
}

async function submit() {
  busy.value = true;
  error.value = '';
  try {
    const input = {
      title: form.title, gameName: form.gameName, genre: form.genre, description: form.description,
      capacity: Number(form.capacity), applyDeadline: deadlineValue(),
    };
    const saved = editing.value ? await recruitments.update(props.id, input) : await recruitments.create(input);
    router.push(`/recruitments/${saved.id}`);
  } catch (e) {
    error.value = e.message;
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <h1>{{ editing ? '모집글 수정' : '모집글 쓰기' }}</h1>
  <template v-if="editing && !original">
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p><RouterLink :to="`/recruitments/${id}`">모집글로 돌아가기</RouterLink></p>
  </template>
  <form v-else class="card" @submit.prevent="submit">
    <label>제목<input v-model="form.title" maxlength="100" required /></label>
    <div class="row">
      <label>게임명<input v-model="form.gameName" maxlength="100" required /></label>
      <label>장르<input v-model="form.genre" maxlength="30" placeholder="예: 로그라이크" required /></label>
    </div>
    <label>테스트 설명<textarea v-model="form.description" maxlength="5000" placeholder="테스트 방법, 플레이 시간, 확인하고 싶은 부분" required /></label>
    <div class="row">
      <label>
        정원
        <input type="number" v-model.number="form.capacity" min="1" max="1000" step="1" required />
        <small v-if="original">현재 승인 {{ original.approvedCount }}명 이상으로만 바꿀 수 있습니다.</small>
      </label>
      <label>
        신청 마감 일시
        <input type="datetime-local" v-model="form.deadline" :disabled="deadlineLocked" required />
        <small v-if="deadlineLocked">신청 마감이 지나 마감 일시를 바꿀 수 없습니다.</small>
        <small v-else>현재 시각 이후로 정하세요.</small>
      </label>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="actions">
      <button :disabled="busy">{{ editing ? '수정 저장' : '등록' }}</button>
      <RouterLink :to="editing ? `/recruitments/${id}` : '/recruitments'" class="button secondary">취소</RouterLink>
    </div>
  </form>
</template>
