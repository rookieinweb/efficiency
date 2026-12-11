import { config } from './config.js';

/**
 * 云效 Codeup OpenAPI 客户端(中心版)
 * 鉴权: 请求头 x-yunxiao-token(个人访问令牌)
 * 注意: 接口路径与字段依据云效官方文档整理,首次联调请用真实令牌核对返回结构。
 */
async function call(path, params = {}) {
  const { token, domain, orgId } = config.codeup;
  if (!token || !orgId) throw new Error('未配置 CODEUP_TOKEN / CODEUP_ORG_ID,请编辑 .env');
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== ''));
  const url = `https://${domain}/oapi/v1/codeup/organizations/${orgId}${path}?${qs}`;
  const res = await fetch(url, { headers: { 'Content-Type': 'application/json', 'x-yunxiao-token': token } });
  if (!res.ok) throw new Error(`Codeup 请求失败 ${res.status}: ${await res.text()}`);
  return res.json();
}

/** 合并请求列表(默认只取进行中的),用于选择迭代分支 */
export async function listChangeRequests({ state = 'opened', page = 1, pageSize = 20, search } = {}) {
  const data = await call('/changeRequests', { state, page, perPage: pageSize, search });
  const list = Array.isArray(data) ? data : data.result || data.data || [];
  // 尽量兼容字段命名差异
  return list.map((m) => ({
    id: m.localId ?? m.id,
    projectId: m.projectId,
    title: m.title,
    source: m.sourceBranch,
    target: m.targetBranch,
    author: m.author?.name || m.createdBy?.name || '',
    url: m.webUrl || m.detailUrl || '',
  }));
}
