<script setup>
import { ref, computed, onMounted } from 'vue';
import { marked } from 'marked';

const status = ref({ llmConfigured: true, model: '' });
const repos = ref([]);
const branches = ref([]);
const reports = ref([]);
const form = ref({ repo: '', base: 'main', head: '', noAi: false });
const newRepo = ref('');
const running = ref(false);
const logs = ref([]);
const report = ref('');
const errorMsg = ref('');
const currentName = ref('');

const html = computed(() => marked.parse(report.value || ''));

const api = async (url, opts) => {
  const r = await fetch(url, opts);
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || '请求失败');
  return d;
};
const post = (url, data) =>
  api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });

async function loadBranches() {
  branches.value = [];
  if (!form.value.repo) return;
  try {
    branches.value = await api('/api/branches?repo=' + encodeURIComponent(form.value.repo));
    if (!form.value.head) form.value.head = branches.value.find((b) => /^(feature|iter|release|dev)/.test(b)) || '';
  } catch (e) {
    errorMsg.value = e.message;
  }
}

async function addRepo() {
  errorMsg.value = '';
  try {
    repos.value = await post('/api/repos', { path: newRepo.value.trim() });
    form.value.repo = newRepo.value.trim();
    newRepo.value = '';
    loadBranches();
  } catch (e) {
    errorMsg.value = e.message;
  }
}

async function loadReports() {
  reports.value = await api('/api/reports');
}

async function openReport(name) {
  currentName.value = name;
  report.value = (await api('/api/reports/' + encodeURIComponent(name))).content;
}

async function run() {
  errorMsg.value = '';
  report.value = '';
  logs.value = [];
  running.value = true;
  try {
    const { id } = await post('/api/analyze', form.value);
    while (true) {
      await new Promise((r) => setTimeout(r, 1000));
      const job = await api('/api/jobs/' + id);
      logs.value = job.logs;
      if (job.status === 'done') {
        report.value = job.report;
        currentName.value = job.file;
        break;
      }
      if (job.status === 'error') {
        errorMsg.value = job.error;
        break;
      }
    }
  } catch (e) {
    errorMsg.value = e.message;
  } finally {
    running.value = false;
    loadReports();
  }
}

onMounted(async () => {
  status.value = await api('/api/status');
  repos.value = await api('/api/repos');
  if (repos.value.length) {
    form.value.repo = repos.value[0];
    loadBranches();
  }
  loadReports();
});
</script>

<template>
  <div class="layout">
    <aside>
      <h2>历史报告</h2>
      <div v-if="!reports.length" class="muted">暂无</div>
      <div
        v-for="r in reports"
        :key="r.name"
        class="hist"
        :class="{ active: r.name === currentName }"
        @click="openReport(r.name)"
      >
        {{ r.name.replace(/-\d+\.md$/, '') }}
        <small>{{ new Date(r.time).toLocaleString() }}</small>
      </div>
    </aside>

    <main>
      <h1>迭代改动分析 · AI 测试要点</h1>
      <div v-if="!status.llmConfigured" class="warn">
        尚未配置大模型(.env 中的 LLM_API_KEY / LLM_BASE_URL),只能使用"仅依赖分析"模式。
      </div>

      <section class="card">
        <div class="row">
          <label>项目</label>
          <select v-model="form.repo" @change="loadBranches">
            <option value="" disabled>请选择项目</option>
            <option v-for="r in repos" :key="r" :value="r">{{ r }}</option>
          </select>
        </div>
        <div class="row">
          <label>添加项目</label>
          <input v-model="newRepo" placeholder="本地 git 仓库路径,如 D:\project\charge_miniprogram" />
          <button @click="addRepo" :disabled="!newRepo">添加</button>
        </div>
        <div class="row">
          <label>基线分支</label>
          <input v-model="form.base" list="bl" placeholder="main" />
          <label>迭代分支</label>
          <input v-model="form.head" list="bl" placeholder="留空=当前分支" />
          <datalist id="bl"><option v-for="b in branches" :key="b" :value="b" /></datalist>
        </div>
        <div class="row">
          <label><input type="checkbox" v-model="form.noAi" /> 仅依赖分析(不调用 AI)</label>
          <button class="primary" :disabled="running || !form.repo" @click="run">
            {{ running ? '分析中...' : '开始分析' }}
          </button>
        </div>
        <div v-if="errorMsg" class="err">{{ errorMsg }}</div>
      </section>

      <section v-if="logs.length" class="card logs">
        <div v-for="(l, i) in logs" :key="i">{{ l }}</div>
      </section>

      <section v-if="report" class="card report" v-html="html"></section>
    </main>
  </div>
</template>

<style>
* { box-sizing: border-box; }
body { margin: 0; font-family: -apple-system, 'Microsoft YaHei', sans-serif; background: #f5f6fa; color: #222; }
.layout { display: flex; min-height: 100vh; }
aside { width: 260px; background: #fff; border-right: 1px solid #e5e7eb; padding: 16px; overflow: auto; }
main { flex: 1; padding: 24px; max-width: 1000px; }
h1 { font-size: 20px; margin: 0 0 16px; }
h2 { font-size: 15px; }
.card { background: #fff; border-radius: 8px; padding: 16px; margin-bottom: 16px; box-shadow: 0 1px 3px rgba(0,0,0,.06); }
.row { display: flex; gap: 10px; align-items: center; margin-bottom: 10px; }
.row label { width: 70px; color: #555; font-size: 13px; flex-shrink: 0; }
.row input[type='text'], .row input:not([type]), .row select { flex: 1; padding: 6px 8px; border: 1px solid #d1d5db; border-radius: 4px; }
button { padding: 6px 14px; border: 1px solid #d1d5db; background: #fff; border-radius: 4px; cursor: pointer; }
button.primary { background: #3b82f6; color: #fff; border-color: #3b82f6; margin-left: auto; }
button:disabled { opacity: .5; cursor: not-allowed; }
.hist { padding: 8px; border-radius: 4px; cursor: pointer; font-size: 13px; word-break: break-all; }
.hist small { display: block; color: #999; }
.hist:hover, .hist.active { background: #eef4ff; }
.muted { color: #999; font-size: 13px; }
.warn { background: #fff7e6; border: 1px solid #ffd591; padding: 8px 12px; border-radius: 4px; margin-bottom: 12px; font-size: 13px; }
.err { color: #d93025; font-size: 13px; }
.logs { font-family: Consolas, monospace; font-size: 12px; color: #555; max-height: 200px; overflow: auto; }
.report h1, .report h2, .report h3 { margin-top: 20px; }
.report pre { background: #f3f4f6; padding: 10px; overflow: auto; border-radius: 4px; font-size: 12px; }
.report code { background: #f3f4f6; padding: 1px 4px; border-radius: 3px; }
.report table { border-collapse: collapse; }
.report th, .report td { border: 1px solid #ddd; padding: 4px 8px; }
</style>
