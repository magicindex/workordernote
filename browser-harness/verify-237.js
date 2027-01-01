/**
 * 工作提醒日期显示按重复周期缩短：
 *   · 每周：只显示「日」；
 *   · 每月：显示「月 日」；
 *   · 每年：显示完整的「年 月 日」。
 * 主任务时间段、子任务提醒时间都按生效的重复周期显示；悬停 title 仍是完整日期。
 */
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const PREFIX = `日期格式自检-${STAMP}`;
const DAY = 24 * 3600 * 1000;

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

const waitFor = async (page, fn, timeout = 12000, arg = null) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.evaluate(fn, arg)) return true;
    await sleep(150);
  }
  return false;
};

const localDay = (d) => new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page) => {
    await login(page, BASE);
    await page.setViewport({ width: 1440, height: 1000 });

    const cleanup = async () => {
      const list = await api(page, '/api/reminder/work/tasks');
      for (const task of (list.body?.data?.tasks || [])) {
        if ((task.title || '').startsWith('日期格式自检-')) {
          await api(page, `/api/reminder/work/tasks/${task.id}`, 'DELETE');
        }
      }
    };
    await cleanup();

    const now = new Date();
    const startIso = new Date(`${localDay(new Date(now.getTime() + 10 * DAY))}T00:00:00+08:00`).toISOString();
    const endIso = new Date(`${localDay(new Date(now.getTime() + 20 * DAY))}T23:59:59+08:00`).toISOString();
    const due1 = new Date(now.getTime() + 11 * DAY).toISOString();
    const due2 = new Date(now.getTime() + 12 * DAY).toISOString();
    const mk = async (payload) => (await api(page, '/api/reminder/work/tasks', 'POST', { repeat_rule: 'none', ...payload })).body?.data;

    const main = await mk({ title: `${PREFIX}-主任务`, start_at: startIso, end_at: endIso });
    const child = main?.id ? await mk({ title: `${PREFIX}-子任务`, parent_id: main.id, due_at: due1 }) : null;
    if (main?.id) await mk({ title: `${PREFIX}-子任务二`, parent_id: main.id, due_at: due2 });
    check('造好带时间段和子任务的主任务', !!main?.id && !!child?.id, JSON.stringify({ main: !!main?.id, child: !!child?.id }));
    if (!main?.id || !child?.id) {
      await cleanup();
      return;
    }

    const read = () => page.evaluate((mainId) => {
      const card = document.querySelector(`[data-work-task="main"][data-work-id="${mainId}"]`);
      const range = card?.querySelector('[data-work-range-label]');
      const childDue = card?.querySelector('[data-work-task="subtask"] [data-work-due]');
      return {
        range: range?.textContent?.replace(/\s+/g, ' ').trim() || '',
        rangeTitle: range?.getAttribute('title') || '',
        childDue: childDue?.textContent?.replace(/\s+/g, ' ').trim() || '',
        childTitle: childDue?.getAttribute('title') || '',
      };
    }, main.id);

    const applyRule = async (rule) => {
      await api(page, `/api/reminder/work/tasks/${main.id}`, 'PATCH', {
        title: main.title, start_at: startIso, end_at: endIso, repeat_rule: rule,
      });
      await page.goto(`${BASE}/admin/work`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitFor(page, (id) => !!document.querySelector(`[data-work-task="main"][data-work-id="${id}"] [data-work-range-label]`), 15000, main.id);
      return read();
    };

    const weekly = await applyRule('weekly');
    check('每周：主任务时间段只显示日', /^\d{1,2}日 – \d{1,2}日$/.test(weekly.range) && !weekly.range.includes('月') && !weekly.range.includes('年'), JSON.stringify(weekly));
    check('每周：子任务提醒只显示日和时间', /^\d{1,2}日 \d{2}:\d{2}$/.test(weekly.childDue) && !weekly.childDue.includes('月') && !weekly.childDue.includes('年'), JSON.stringify(weekly));
    check('每周：悬停提示仍是完整日期', weekly.rangeTitle.includes('年') && weekly.rangeTitle.includes('月') && weekly.childTitle.includes('年') && weekly.childTitle.includes('月'), JSON.stringify({ rangeTitle: weekly.rangeTitle, childTitle: weekly.childTitle }));

    const monthly = await applyRule('monthly');
    check('每月：主任务时间段显示月日', /^\d{1,2}月\d{1,2}日 – \d{1,2}月\d{1,2}日$/.test(monthly.range) && !monthly.range.includes('年'), JSON.stringify(monthly));
    check('每月：子任务提醒显示月日和时间', /^\d{1,2}月\d{1,2}日 \d{2}:\d{2}$/.test(monthly.childDue) && !monthly.childDue.includes('年'), JSON.stringify(monthly));

    const yearly = await applyRule('yearly');
    check('每年：主任务时间段显示完整年月日', /^\d{4}年\d{1,2}月\d{1,2}日 – \d{4}年\d{1,2}月\d{1,2}日$/.test(yearly.range), JSON.stringify(yearly));
    check('每年：子任务提醒显示完整年月日和时间', /^\d{4}年\d{1,2}月\d{1,2}日 \d{2}:\d{2}$/.test(yearly.childDue), JSON.stringify(yearly));

    await api(page, `/api/reminder/work/tasks/${main.id}`, 'DELETE');
    await cleanup();
    const afterCleanup = await api(page, '/api/reminder/work/tasks');
    check('清理自检任务', !(afterCleanup.body?.data?.tasks || []).some((t) => (t.title || '').startsWith('日期格式自检-')),
      JSON.stringify((afterCleanup.body?.data?.tasks || []).map((t) => t.title)));
  });
  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((err) => {
  console.error('运行失败：', err?.message || err);
  process.exit(1);
});
