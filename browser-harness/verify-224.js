/**
 * 「时间段」默认边界（用户 2026-12-26）：
 *   1. 编辑单点任务点「+结束」，默认立即变成「开始日期 00:00 – 结束日期 23:59」；
 *   2. 已有的时间段任务（旧数据 23:59 → 次日 00:59）打开编辑器也按同样边界回显。
 *
 * 自建两条任务 → 打开编辑器 → 读两个日期按钮 → 取消并清理。
 */
const path = require('path');
const { withTab, sleep, waitFor } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const SINGLE_TITLE = `加结束时间默认自检-单点-${STAMP}`;
const RANGE_TITLE = `加结束时间默认自检-时间段-${STAMP}`;
let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  if (ok) { passed += 1; console.log(`  ✓ ${name}`); return; }
  failed += 1;
  console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`);
}
const api = (page, p, method = 'GET', body = null) => page.evaluate(async ({ base, p, method, body }) => {
  const token = localStorage.getItem('reminders.token') || sessionStorage.getItem('reminders.token');
  const res = await fetch(base + p, {
    method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* 非 JSON */ }
  return { status: res.status, body: json, text };
}, { base: BASE, p, method, body });
const dateLabel = (page, iso, hour, minute) => page.evaluate(({ iso, hour, minute }) => {
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${pad(hour)}:${pad(minute)}`;
}, { iso, hour, minute });
const readRangeLabels = (page) => page.evaluate(() => {
  const labels = [...document.querySelectorAll('.editor-panel button')]
    .map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim())
    .filter((text) => /^\d{4}年\d+月\d+日/.test(text) || text.startsWith('至 '));
  return {
    start: labels.find((text) => !text.startsWith('至 ')) || '',
    end: labels.find((text) => text.startsWith('至 ')) || '',
  };
});
async function openEditor(page, title) {
  await page.goto(BASE + '/admin/all', { waitUntil: 'domcontentloaded', timeout: 30000 });
  let opened = false;
  for (let i = 0; i < 30; i += 1) {
    opened = await page.evaluate((target) => {
      const row = [...document.querySelectorAll('article.reminder-row')]
        .find((r) => (r.textContent || '').includes(target));
      const btn = row?.querySelector('button.min-w-0.flex-1.text-left');
      if (!btn) return false;
      btn.click();
      return true;
    }, title);
    if (opened) break;
    await sleep(400);
  }
  if (!opened) return false;
  await waitFor(page, () => !!document.querySelector('[data-reminder-view]'), { timeout: 10000 });
  await page.evaluate(() => document.querySelector('[data-view-edit]')?.click());
  await waitFor(page, () => !!document.querySelector('.editor-panel'), { timeout: 10000 });
  await sleep(500);
  return true;
}
async function closeEditor(page) {
  await page.evaluate(() => {
    const cancel = [...document.querySelectorAll('.editor-panel button')].find((b) => (b.textContent || '').trim() === '取消');
    cancel?.click();
  });
  await waitFor(page, () => !document.querySelector('.editor-panel'), { timeout: 8000 }).catch(() => {});
}

(async () => {
  console.log(`目标：${BASE}`);
  const ids = [];
  await withTab(async (page) => {
    await login(page, BASE);
    await page.setViewport({ width: 1440, height: 900 });
    const due = new Date();
    due.setDate(due.getDate() - 2);
    due.setHours(23, 59, 0, 0);
    const dueIso = due.toISOString();
    const rangeEnd = new Date(due.getTime() + 86400e3);
    rangeEnd.setHours(0, 59, 0, 0);
    const rangeEndIso = rangeEnd.toISOString();
    const single = await api(page, '/api/reminder/items', 'POST', {
      title: SINGLE_TITLE, kind: 'task', due_at: dueIso,
      repeat_rule: 'none', channels: ['inapp'],
    });
    const range = await api(page, '/api/reminder/items', 'POST', {
      title: RANGE_TITLE, kind: 'task', start_at: dueIso, end_at: rangeEndIso,
      repeat_rule: 'none', channels: ['inapp'],
    });
    for (const res of [single, range]) if (res.body?.data?.id) ids.push(res.body.data.id);
    check('造好单点任务（23:59）和旧时间段任务（23:59 → 次日 00:59）', ids.length === 2, JSON.stringify(ids));
    try {
      const expectedStart = await dateLabel(page, dueIso, 0, 0);
      const expectedEnd = await dateLabel(page, rangeEndIso, 23, 59);

      check('旧时间段任务能打开编辑器', await openEditor(page, RANGE_TITLE));
      const oldLabels = await readRangeLabels(page);
      check('旧时间段任务打开后开始取 00:00、结束取 23:59',
        oldLabels.start === expectedStart && oldLabels.end === `至 ${expectedEnd}`,
        JSON.stringify({ oldLabels, expectedStart, expectedEnd }));
      await closeEditor(page);

      check('单点任务能打开编辑器', await openEditor(page, SINGLE_TITLE));
      await page.evaluate(() => document.querySelector('[data-add-end]')?.click());
      await waitFor(page, () => [...document.querySelectorAll('.editor-panel button')]
        .some((b) => (b.textContent || '').trim().startsWith('至')), { timeout: 5000 });
      await sleep(300);
      const labels = await readRangeLabels(page);
      check('点「+结束」后开始日期自动取 00:00、结束日期自动取 23:59',
        labels.start === expectedStart && labels.end === `至 ${await dateLabel(page, dueIso, 23, 59)}`,
        JSON.stringify({ labels, expectedStart }));
      await page.screenshot({ path: path.join(__dirname, 'shots', 'verify-224-add-end-default.png') });
      await closeEditor(page);
    } finally {
      for (const id of ids) await api(page, `/api/reminder/items/${id}`, 'DELETE');
    }
  }, { width: 1440, height: 900 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('出错:', err?.message || err); process.exit(1); });
