/**
 * 完成时段：计划任务从开始时间算起（用户 2026-12-26 截图「计算不对」）。
 *
 * 场景：12 月 9 日录入，计划 12 月 22 日 23:59 开始、12 月 26 日 00:59 结束，
 * 12 月 26 日 18:44 完成。原先把「录入 → 完成」显示成 17 天 10 小时；
 * 现在有计划开始时间的任务应从开始时间算到完成时间，普通待办没有开始时间才用录入时间。
 *
 * 自建一条「两天前开始」的任务并完成，核对完成记录里的完成时段起点是计划开始时间，
 * 且总时长约 2 天（不是不足 1 分钟）；收尾删除。
 */
const path = require('path');
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const TITLE = `完成时段自检-${STAMP}`;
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

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page) => {
    await login(page, BASE);
    await page.setViewport({ width: 1440, height: 900 });

    const now = Date.now();
    const startAt = new Date(now - 2 * 86400e3).toISOString();
    const endAt = new Date(now - 86400e3).toISOString();
    const created = await api(page, '/api/reminder/items', 'POST', {
      title: TITLE, kind: 'task', start_at: startAt, end_at: endAt,
      repeat_rule: 'none', channels: ['inapp'],
    });
    const payload = created.body?.data || null;
    const id = payload?.id;
    check('造一条两天前开始的计划任务', !!id, JSON.stringify(created.body).slice(0, 260));
    if (!id) {
      console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
      process.exit(1);
    }
    check('任务开始时间早于录入时间',
      !!payload?.start_at && new Date(payload.start_at).getTime() < new Date(payload.created_at).getTime(),
      JSON.stringify({ start: payload?.start_at, created: payload?.created_at }));

    try {
      const done = await api(page, `/api/reminder/items/${id}/complete`, 'POST', { note: '完成时段自检' });
      check('任务已标记完成', done.status === 200 && !!done.body?.data?.completed_at,
        JSON.stringify(done.body).slice(0, 200));

      await page.goto(BASE + '/admin/completed', { waitUntil: 'domcontentloaded', timeout: 30000 });
      let found = false;
      for (let i = 0; i < 40; i += 1) {
        found = await page.evaluate((title) => [...document.querySelectorAll('.reminder-row')]
          .some((r) => (r.textContent || '').includes(title)), TITLE);
        if (found) break;
        await sleep(500);
      }
      await sleep(700);

      const row = await page.evaluate((title) => {
        const el = [...document.querySelectorAll('.reminder-row')].find((r) => (r.textContent || '').includes(title));
        if (!el) return null;
        const span = el.querySelector('[data-completion-span]');
        return {
          text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
          span: (span?.textContent || '').replace(/\s+/g, ' ').trim(),
        };
      }, TITLE);
      check('已完成里能看到这条计划和「完成时段」行', !!row && !!row.span, JSON.stringify(row));

      const startLabel = await page.evaluate((iso) => {
        const d = new Date(iso);
        const now = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const date = d.getFullYear() === now.getFullYear()
          ? `${d.getMonth() + 1}月${d.getDate()}日`
          : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
        return `${date} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      }, startAt);
      check('完成时段起点用计划开始时间，不是录入时间',
        !!row?.span && row.span.includes(startLabel), JSON.stringify({ startLabel, span: row?.span }));
      check('总时长按开始到完成算（约 2 天，不是不足 1 分钟）',
        !!row?.span && /共\s*2\s*天/.test(row.span) && !/不足 1 分钟/.test(row.span), row?.span || '');
      await page.screenshot({ path: path.join(__dirname, 'shots', 'verify-222-completion-span.png') });
    } finally {
      await api(page, `/api/reminder/items/${id}`, 'DELETE');
    }
  }, { width: 1440, height: 900 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('出错:', err?.message || err); process.exit(1); });
