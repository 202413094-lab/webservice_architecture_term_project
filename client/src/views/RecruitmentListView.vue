<script setup>
// 모집글 목록: 검색(제목+게임명)·정렬·‘신청 가능한 글만’ 필터·페이지 (9장 #15)
// 조건을 모두 주소(query)에 두어 새로고침·뒤로 가기에도 같은 목록을 보여 준다
// 출처: 실습 2 index.html (300ms 디바운스, 늦게 도착한 이전 응답 무시). 변경: Vue 라우터 query로 상태 관리
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { recruitments } from '../api.js';
import { formatDateTime, statusBadges } from '../format.js';

const route = useRoute();
const router = useRouter();
const items = ref([]);
const meta = ref(null);
const error = ref('');
const loading = ref(true);

const query = computed(() => ({
  page: Number(route.query.page) || 1,
  search: typeof route.query.search === 'string' ? route.query.search : '',
  sort: route.query.sort === 'deadline' ? 'deadline' : 'latest',
  available: route.query.available === 'true',
}));
const searchInput = ref(query.value.search);
const filtered = computed(() => Boolean(query.value.search || query.value.available));

let latestRequest = 0;
async function load() {
  const requestId = ++latestRequest;
  loading.value = true;
  error.value = '';
  try {
    const data = await recruitments.list(query.value);
    if (requestId !== latestRequest) return;   // 더 늦게 보낸 요청의 결과만 보여 준다
    items.value = data.items;
    meta.value = data.meta;
  } catch (e) {
    if (requestId === latestRequest) error.value = e.message;
  } finally {
    if (requestId === latestRequest) loading.value = false;
  }
}
watch(() => JSON.stringify(route.query), load, { immediate: true });
watch(() => query.value.search, (value) => { if (value !== searchInput.value.trim()) searchInput.value = value; });

// 조건이 바뀌면 1페이지부터 다시 본다. 기본값은 주소에서 뺀다.
function update(changes) {
  const next = { ...query.value, page: 1, ...changes };
  router.push({
    query: {
      ...(next.search ? { search: next.search } : {}),
      ...(next.sort !== 'latest' ? { sort: next.sort } : {}),
      ...(next.available ? { available: 'true' } : {}),
      ...(next.page > 1 ? { page: next.page } : {}),
    },
  });
}
let timer;
watch(searchInput, (value) => {
  clearTimeout(timer);
  timer = setTimeout(() => { if (value.trim() !== query.value.search) update({ search: value.trim() }); }, 300);
});
const go = (page) => update({ page, search: query.value.search });
function reset() {
  searchInput.value = '';
  router.push({ query: {} });
}
</script>

<template>
  <h1>테스트 모집글</h1>
  <form class="card toolbar" role="search" @submit.prevent="update({ search: searchInput.trim() })">
    <label class="search">검색
      <input v-model="searchInput" type="search" maxlength="100" placeholder="제목이나 게임명" />
    </label>
    <label>정렬
      <select :value="query.sort" @change="update({ sort: $event.target.value })">
        <option value="latest">최신순</option>
        <option value="deadline">마감 임박순</option>
      </select>
    </label>
    <label class="check">
      <input type="checkbox" :checked="query.available" @change="update({ available: $event.target.checked })" />
      신청 가능한 글만 보기
    </label>
  </form>

  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <p v-else-if="loading && !meta" class="muted">불러오는 중…</p>
  <div v-else-if="!items.length" class="card empty">
    <template v-if="filtered">
      <p>조건에 맞는 모집글이 없습니다.</p>
      <button class="secondary" @click="reset">조건 지우기</button>
    </template>
    <p v-else class="muted">아직 모집글이 없습니다. 첫 모집글을 올려 보세요.</p>
  </div>
  <template v-else>
    <p class="muted result-count">
      <template v-if="query.search">‘{{ query.search }}’ 검색 결과 </template>{{ meta.totalCount }}건
    </p>
    <ul class="list" :class="{ stale: loading }">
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
  </template>
  <nav v-if="meta && meta.totalPages > 1" class="pager" aria-label="페이지">
    <button class="secondary" :disabled="!meta.hasPrev" @click="go(meta.page - 1)">이전</button>
    <span>{{ meta.page }} / {{ meta.totalPages }}</span>
    <button class="secondary" :disabled="!meta.hasNext" @click="go(meta.page + 1)">다음</button>
  </nav>
  <p v-if="meta && meta.totalPages > 1 && !meta.hasNext" class="muted pager-end">마지막 페이지입니다.</p>
</template>
