/**
 * 完成时段（用户 2026-12-26 / 12-27）：
 *   1. 时间段任务按「开始日期 00:00 – 实际完成时间（提交时间）」展示，总时长按提交时间算；
 *   2. 非当天任务（例如明天）按任务所在日期 00:00–23:59 展示；
 *   3. 当天任务仍从计划开始时间算到实际完成时间。
 *
 * 自建一条时间段、一条明天、一条今天任务并完成，核对已完成页的完成时段；收尾删除。
 */
const path = require('path');
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const RANGE_TITLE = `完成时段自检-时间段-${STAMP}`;
const TOMORROW_TITLE = `完成时段自检-明天-${STAMP}`;
const TODAY_TITLE = `完成时段自检-今天-${STAMP}`;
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
const stampLabel = (page, iso, hour, minute) => page.evaluate(({ iso, hour, minute }) => {
  const d = new Date(iso);
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const date = d.getFullYear() === now.getFullYear()
    ? `${d.getMonth() + 1}月${d.getDate()}日`
    : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  return `${date} ${pad(hour)}:${pad(minute)}`;
}, { iso, hour, minute });
const timeLabel = (page, iso) => page.evaluate((value) => {
  const d = new Date(value);
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const date = d.getFullYear() === now.getFullYear()
    ? `${d.getMonth() + 1}月${d.getDate()}日`
    : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  return `${date} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}, iso);

(async () => {
  console.log(`目标：${BASE}`);
  const ids = [];
  await withTab(async (page) => {
    await login(page, BASE);
    await page.setViewport({ width: 1440, height: 900 });

    const now = Date.now();
    const startAt = new Date(now - 2 * 86400e3).toISOString();
    const endAt = new Date(now - 86400e3).toISOString();
    const tomorrow = new Date(now + 86400e3);
    tomorrow.setHours(10, 0, 0, 0);
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const range = await api(page, '/api/reminder/items', 'POST', {
      title: RANGE_TITLE, kind: 'task', start_at: startAt, end_at: endAt,
      repeat_rule: 'none', channels: ['inapp'],
    });
    const tomorrowTask = await api(page, '/api/reminder/items', 'POST', {
      title: TOMORROW_TITLE, kind: 'task', due_at: tomorrow.toISOString(),
      repeat_rule: 'none', channels: ['inapp'],
    });
    const todayTask = await api(page, '/api/reminder/items', 'POST', {
      title: TODAY_TITLE, kind: 'task', start_at: todayStart.toISOString(),
      repeat_rule: 'none', channels: ['inapp'],
    });
    for (const res of [range, tomorrowTask, todayTask]) {
      if (res.body?.data?.id) ids.push(res.body.data.id);
    }
    check('造好时间段、明天、今天三条任务', ids.length === 3, JSON.stringify(ids));
    if (ids.length !== 3) {
      console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
      process.exit(1);
    }

    try {
      let todayCompletedAt = '';
      let rangeCompletedAt = '';
      for (const res of [range, tomorrowTask, todayTask]) {
        const id = res.body.data.id;
        const done = await api(page, `/api/reminder/items/${id}/complete`, 'POST', { note: '完成时段自检' });
        if (done.status !== 200) check('任务标记完成', false, JSON.stringify(done.body).slice(0, 200));
        if (res === todayTask) todayCompletedAt = done.body?.data?.completed_at || '';
        if (res === range) rangeCompletedAt = done.body?.data?.completed_at || '';
      }
      await page.goto(BASE + '/admin/completed', { waitUntil: 'domcontentloaded', timeout: 30000 });
      let found = false;
      for (let i = 0; i < 40; i += 1) {
        found = await page.evaluate((titles) => titles.every((title) => [...document.querySelectorAll('.reminder-row')]
          .some((r) => (r.textContent || '').includes(title))), [RANGE_TITLE, TOMORROW_TITLE, TODAY_TITLE]);
        if (found) break;
        await sleep(500);
      }
      await sleep(700);
      check('已完成里三条都在', found);

      const rows = await page.evaluate((titles) => {
        const out = {};
        for (const title of titles) {
          const el = [...document.querySelectorAll('.reminder-row')].find((r) => (r.textContent || '').includes(title));
          const span = el?.querySelector('[data-completion-span]');
          out[title] = span ? (span.textContent || '').replace(/\s+/g, ' ').trim() : '';
        }
        return out;
      }, [RANGE_TITLE, TOMORROW_TITLE, TODAY_TITLE]);

      const rangeSpan = rows[RANGE_TITLE] || '';
      const tomorrowSpan = rows[TOMORROW_TITLE] || '';
      const todaySpan = rows[TODAY_TITLE] || '';

      const rangeStart = await stampLabel(page, startAt, 0, 0);
      const rangeEnd = rangeCompletedAt ? await timeLabel(page, rangeCompletedAt) : '';
      check('时间段按开始日期 00:00 – 实际完成时间（提交时间）展示',
        rangeSpan.includes(rangeStart) && rangeSpan.includes(rangeEnd),
        JSON.stringify({ rangeStart, rangeEnd, rangeSpan }));
      check('时间段时长按开始日期 0:00 到提交时间计算（约 2 天，显示天和小时）',
        /共\s*2\s*天\s*\d+\s*小时/.test(rangeSpan), rangeSpan);

      const tomorrowStart = await stampLabel(page, tomorrow.toISOString(), 0, 0);
      const tomorrowEnd = await stampLabel(page, tomorrow.toISOString(), 23, 59);
      check('非当天任务（明天）按明天日期 00:00 – 23:59 展示',
        tomorrowSpan.includes(tomorrowStart) && tomorrowSpan.includes(tomorrowEnd),
        JSON.stringify({ tomorrowStart, tomorrowEnd, tomorrowSpan }));
      check('非当天任务时长 = 整天（23 小时 59 分钟）',
        /共\s*23\s*小时\s*59\s*分钟/.test(tomorrowSpan), tomorrowSpan);

      const todayStartLabel = await stampLabel(page, todayStart.toISOString(), 0, 0);
      const todayEndLabel = todayCompletedAt ? await timeLabel(page, todayCompletedAt) : '';
      check('当天任务仍按计划开始时间算到实际完成（不是整天 0:00–23:59）',
        !!todaySpan && todaySpan.includes(todayStartLabel) && todaySpan.includes(todayEndLabel),
        JSON.stringify({ todayStartLabel, todayEndLabel, todaySpan }));
      await page.screenshot({ path: path.join(__dirname, 'shots', 'verify-222-completion-span.png') });
    } finally {
      for (const id of ids) await api(page, `/api/reminder/items/${id}`, 'DELETE');
    }
  }, { width: 1440, height: 900 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('出错:', err?.message || err); process.exit(1); });
