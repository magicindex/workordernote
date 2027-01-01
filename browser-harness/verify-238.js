/**
 * 已完成页：把「完成时段」「完成时间」「清单」合成一行。
 * 顺序为 完成时段 → 完成时间 → 清单；桌面端同一行，窄屏可自然换行但不横向溢出。
 */
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const TITLE_PREFIX = '已完成合并自检-';
const LIST_PREFIX = '已完成合并清单-';
const TITLE = `${TITLE_PREFIX}${STAMP}`;
const LIST_NAME = `${LIST_PREFIX}${STAMP}`;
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

const waitFor = async (page, fn, timeout = 15000, arg = null) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.evaluate(fn, arg)) return true;
    await sleep(200);
  }
  return false;
};

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page) => {
    await login(page, BASE);
    await page.setViewport({ width: 1440, height: 1000 });
    const cleanup = async () => {
      const items = await api(page, '/api/reminder/items?view=all&status=all');
      for (const item of (items.body?.data || [])) {
        if ((item.title || '').startsWith(TITLE_PREFIX)) {
          await api(page, `/api/reminder/items/${item.id}`, 'DELETE');
        }
      }
      const completed = await api(page, '/api/reminder/completed?range=all');
      for (const entry of (completed.body?.data?.items || [])) {
        if ((entry.title || '').startsWith(TITLE_PREFIX) && entry.reminder_id) {
          await api(page, `/api/reminder/items/${entry.reminder_id}`, 'DELETE');
        }
      }
      const lists = await api(page, '/api/reminder/lists');
      for (const list of (lists.body?.data || [])) {
        if ((list.name || '').startsWith(LIST_PREFIX)) {
          await api(page, `/api/reminder/lists/${list.id}`, 'DELETE');
        }
      }
    };
    await cleanup();

    const madeList = await api(page, '/api/reminder/lists', 'POST', { name: LIST_NAME, color: 'emerald' });
    const listId = madeList.body?.data?.id;
    check('建临时清单', !!listId, JSON.stringify(madeList.body).slice(0, 200));
    if (!listId) return;
    const madeTask = await api(page, '/api/reminder/items', 'POST', {
      title: TITLE, kind: 'task', list_id: listId, repeat_rule: 'none', channels: ['inapp'],
    });
    const taskId = madeTask.body?.data?.id;
    check('建一条待办', !!taskId, JSON.stringify(madeTask.body).slice(0, 200));
    if (!taskId) {
      await cleanup();
      return;
    }
    const done = await api(page, `/api/reminder/items/${taskId}/complete`, 'POST', { note: '已完成合并自检' });
    const completedAt = done.body?.data?.completed_at || '';
    check('完成该待办', done.status === 200 && !!completedAt, JSON.stringify({ status: done.status, completedAt }));

    await page.goto(`${BASE}/admin/completed`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    check('已完成页出现该条', await waitFor(page, (title) => [...document.querySelectorAll('article.reminder-row')]
      .some((row) => (row.textContent || '').includes(title)), 15000, TITLE));

    const expectedTime = await page.evaluate((iso) => {
      const d = new Date(iso);
      const p = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
    }, completedAt);
    const state = await page.evaluate(({ title, listName }) => {
      const row = [...document.querySelectorAll('article.reminder-row')]
        .find((el) => (el.textContent || '').includes(title));
      if (!row) return null;
      const meta = row.querySelector('[data-completed-meta]');
      const period = meta?.querySelector('[data-completion-span]');
      const time = meta?.querySelector('[data-completed-time]');
      const list = meta?.querySelector('[data-completed-list]');
      const rect = (el) => {
        if (!el) return null;
        const b = el.getBoundingClientRect();
        return { left: b.left, right: b.right, top: b.top, centerY: (b.top + b.bottom) / 2 };
      };
      const kids = meta ? [...meta.children] : [];
      return {
        hasMeta: !!meta,
        metaCount: row.querySelectorAll('[data-completed-meta]').length,
        periodCount: row.querySelectorAll('[data-completion-span]').length,
        periodInMeta: !!period && period.parentElement === meta,
        periodText: (period?.textContent || '').replace(/\s+/g, ' ').trim(),
        timeText: (time?.textContent || '').replace(/\s+/g, ' ').trim(),
        listText: (list?.textContent || '').trim(),
        order: !!period && !!time && !!list
          && kids.indexOf(period) >= 0 && kids.indexOf(period) < kids.indexOf(time)
          && kids.indexOf(time) < kids.indexOf(list),
        rects: { period: rect(period), time: rect(time), list: rect(list) },
      };
    }, { title: TITLE, listName: LIST_NAME });

    check('完成时段、完成时间、清单在同一个 meta 容器里',
      !!state?.hasMeta && state.periodInMeta && state.periodCount === 1 && state.metaCount === 1,
      JSON.stringify(state));
    check('顺序为 完成时段 → 完成时间 → 清单', state?.order === true, JSON.stringify(state));
    check('完成时段标签保留', state?.periodText.includes('完成时段'), state?.periodText || '');
    check('完成时间显示完整日期时间', state?.timeText === expectedTime,
      JSON.stringify({ expectedTime, actual: state?.timeText }));
    check('清单名显示正确', state?.listText === LIST_NAME, JSON.stringify(state?.listText));
    const sameLine = state?.rects?.period && state?.rects?.time && state?.rects?.list
      && Math.abs(state.rects.period.centerY - state.rects.time.centerY) <= 2
      && Math.abs(state.rects.time.centerY - state.rects.list.centerY) <= 2
      && state.rects.period.left < state.rects.time.left
      && state.rects.time.left < state.rects.list.left;
    check('1440px 下三项在同一行', !!sameLine, JSON.stringify(state?.rects));

    await page.setViewport({ width: 390, height: 900 });
    await sleep(400);
    const mobile = await page.evaluate((title) => {
      const row = [...document.querySelectorAll('article.reminder-row')]
        .find((el) => (el.textContent || '').includes(title));
      const meta = row?.querySelector('[data-completed-meta]');
      return {
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        hasPeriod: !!meta?.querySelector('[data-completion-span]'),
        hasTime: !!meta?.querySelector('[data-completed-time]'),
        hasList: !!meta?.querySelector('[data-completed-list]'),
      };
    }, TITLE);
    check('390px 下不横向溢出，三项仍在同一容器', !mobile.overflow && mobile.hasPeriod && mobile.hasTime && mobile.hasList,
      JSON.stringify(mobile));

    await api(page, `/api/reminder/items/${taskId}`, 'DELETE');
    await api(page, `/api/reminder/lists/${listId}`, 'DELETE');
    await cleanup();
    const itemsAfter = await api(page, '/api/reminder/items?view=all&status=all');
    const listsAfter = await api(page, '/api/reminder/lists');
    check('清理自检数据', !(itemsAfter.body?.data || []).some((it) => (it.title || '').startsWith(TITLE_PREFIX))
      && !(listsAfter.body?.data || []).some((l) => (l.name || '').startsWith(LIST_PREFIX)),
      JSON.stringify({ items: (itemsAfter.body?.data || []).map((it) => it.title), lists: (listsAfter.body?.data || []).map((l) => l.name) }));
  });
  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((err) => {
  console.error('运行失败：', err?.message || err);
  process.exit(1);
});
