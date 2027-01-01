/**
 * 工作提醒：主任务整组重复（用户 2027-01-01 截图「主任务时间段」并说「增加重复项」）。
 *
 * 检查：
 *   · 有子任务的主任务编辑弹窗出现「重复周期」；
 *   · 保存后主任务时间段栏显示重复周期；
 *   · 整组重复期间，子任务编辑表单隐藏子任务自己的重复设置并提示由主任务整组控制；
 *   · 全部子任务完成后，主任务时间段与子任务提醒时间一起顺延一个周期，整组等待下一轮；
 *   · 刷新页面后主任务/子任务仍显示等待下次循环。
 *
 * 全程只动本用例自己创建的任务，开始/结束都清理。
 */
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const PREFIX = `整组重复自检-${STAMP}`;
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

const setSelect = (page, selector, value) => page.evaluate(({ selector, value }) => {
  const el = document.querySelector(selector);
  if (!el) return false;
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}, { selector, value });

const clickEl = (page, selector) => page.evaluate((selector) => {
  const el = document.querySelector(selector);
  if (!el) return false;
  el.click();
  return true;
}, selector);

/** 本地日期加 8 小时后的 YYYY-MM-DD（测试机与页面都在 Asia/Shanghai）。 */
const localDay = (d) => new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page) => {
    await login(page, BASE);
    await page.setViewport({ width: 1440, height: 1000 });

    const cleanup = async () => {
      const list = await api(page, '/api/reminder/work/tasks');
      for (const task of (list.body?.data?.tasks || [])) {
        if ((task.title || '').startsWith('整组重复自检-')) {
          await api(page, `/api/reminder/work/tasks/${task.id}`, 'DELETE');
        }
      }
    };
    await cleanup();

    const now = new Date();
    const startIso = new Date(`${localDay(new Date(now.getTime() - DAY))}T00:00:00+08:00`).toISOString();
    const endIso = new Date(`${localDay(new Date(now.getTime() + DAY))}T23:59:59+08:00`).toISOString();
    const due1 = new Date(now.getTime() + 3600000).toISOString();
    const due2 = new Date(now.getTime() + 7200000).toISOString();
    const mk = async (payload) => (await api(page, '/api/reminder/work/tasks', 'POST', { repeat_rule: 'none', ...payload })).body?.data;

    const main = await mk({ title: `${PREFIX}-主任务`, start_at: startIso, end_at: endIso });
    check('造一个带时间段的主任务', !!main?.id && !!main?.start_at && !!main?.end_at, JSON.stringify(main));
    if (!main?.id) {
      await cleanup();
      return;
    }
    const child1 = await mk({ title: `${PREFIX}-子任务一`, parent_id: main.id, due_at: due1 });
    const child2 = await mk({ title: `${PREFIX}-子任务二`, parent_id: main.id, due_at: due2 });
    check('造两个有提醒时间的子任务', !!child1?.id && !!child2?.id, JSON.stringify({ child1, child2 }));
    if (!child1?.id || !child2?.id) {
      await cleanup();
      return;
    }
    const origDue1 = new Date(child1.due_at || due1).getTime();
    const origDue2 = new Date(child2.due_at || due2).getTime();

    await page.goto(`${BASE}/admin/work`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const mainSel = `[data-work-task="main"][data-work-id="${main.id}"]`;
    check('工作提醒页打开并找到主任务', await waitFor(page, (sel) => !!document.querySelector(sel), 15000, mainSel));

    await clickEl(page, `${mainSel} [data-work-edit]`);
    check('主任务编辑弹窗有整组重复周期', await waitFor(page, () => !!document.querySelector('[data-work-main-repeat-input]'), 8000));
    check('重复周期默认不重复', await page.evaluate(() => document.querySelector('[data-work-main-repeat-input]')?.value === 'none'));

    await setSelect(page, '[data-work-main-repeat-input]', 'weekly');
    await clickEl(page, '[data-work-save]');
    check('保存后主任务时间段栏显示每周', await waitFor(page, (id) => {
      const el = document.querySelector(`[data-work-task="main"][data-work-id="${id}"] [data-work-main-repeat]`);
      return !!el && el.textContent.trim() === '每周';
    }, 10000, main.id));

    const afterSave = await api(page, '/api/reminder/work/tasks');
    const mainAfterSave = (afterSave.body?.data?.tasks || []).find((t) => t.id === main.id);
    check('主任务整组重复周期已保存', mainAfterSave?.repeat_rule === 'weekly' && mainAfterSave?.repeat_notify_minutes === 0,
      JSON.stringify({ repeat_rule: mainAfterSave?.repeat_rule, repeat_notify_minutes: mainAfterSave?.repeat_notify_minutes }));

    // 复制整组重复主任务：粘贴时先建主任务与子任务，再补回整组重复周期。
    await page.evaluate((id) => {
      document.querySelector(`[data-work-task="main"][data-work-id="${id}"] [data-work-menu]`)?.click();
    }, main.id);
    await waitFor(page, () => !!document.querySelector('[role="menu"]'), 5000);
    await page.evaluate(() => {
      const item = [...document.querySelectorAll('[role="menuitem"]')].find((el) => (el.textContent || '').trim() === '复制');
      item?.click();
    });
    await waitFor(page, () => !document.querySelector('[role="menu"]'), 3000);
    await sleep(300);
    await page.evaluate((id) => {
      document.querySelector(`[data-work-task="main"][data-work-id="${id}"] [data-work-menu]`)?.click();
    }, main.id);
    await waitFor(page, () => !!document.querySelector('[role="menu"]'), 5000);
    await page.evaluate(() => {
      const item = [...document.querySelectorAll('[role="menuitem"]')].find((el) => (el.textContent || '').trim() === '粘贴');
      if (item && !item.disabled) item.click();
    });
    let copyMain = null;
    for (let i = 0; i < 40; i += 1) {
      const list = await api(page, '/api/reminder/work/tasks');
      // 粘贴是分步的：先建主任务、再建子任务、最后补回整组重复周期。
      // 要等副本完整（子任务 + 周期都到位）再断言，不能刚出现标题就停。
      copyMain = (list.body?.data?.tasks || []).find((t) => t.title === `${PREFIX}-主任务（副本）`
        && t.repeat_rule === 'weekly' && (t.children || []).length === 2);
      if (copyMain) break;
      await sleep(200);
    }
    check('复制整组重复主任务并粘贴后备', !!copyMain && copyMain.repeat_rule === 'weekly' && (copyMain.children || []).length === 2,
      JSON.stringify({ repeat_rule: copyMain?.repeat_rule, children: copyMain?.children?.length }));

    await page.evaluate((sel) => {
      const toggle = document.querySelector(`${sel} [data-work-collapse-toggle]`);
      if (toggle && toggle.getAttribute('aria-expanded') === 'false') toggle.click();
    }, mainSel);
    await waitFor(page, (sel) => {
      const el = document.querySelector(`${sel} [data-work-task="subtask"]`);
      return !!el && el.offsetParent !== null;
    }, 8000, mainSel);

    await clickEl(page, `${mainSel} [data-work-task="subtask"][data-work-id="${child1.id}"] [data-work-edit]`);
    check('子任务表单提示整组重复并隐藏单独重复周期', await waitFor(page, () => {
      const hint = document.querySelector('[data-work-parent-repeat-hint]');
      return !!hint && hint.textContent.includes('每周')
        && !document.querySelector('[data-work-repeat-input]')
        && !!document.querySelector('[data-work-repeat-notify-input]');
    }, 8000));
    await clickEl(page, '.fixed.inset-0 > .absolute.inset-0');
    await waitFor(page, () => !document.querySelector('[data-work-parent-repeat-hint]'), 5000);

    const done1 = await api(page, `/api/reminder/work/tasks/${child1.id}/progress`, 'POST', { progress: 100 });
    const done2 = await api(page, `/api/reminder/work/tasks/${child2.id}/progress`, 'POST', { progress: 100 });
    check('子任务全部完成成功', done1.status === 200 && done1.body?.code === 0 && done2.status === 200 && done2.body?.code === 0,
      JSON.stringify({ done1: done1.status, done2: done2.status }));

    const afterDone = await api(page, '/api/reminder/work/tasks');
    const mainRolled = (afterDone.body?.data?.tasks || []).find((t) => t.id === main.id);
    check('整组完成后主任务等待下一轮', !!mainRolled && mainRolled.waiting_next_cycle === true
      && mainRolled.effective_completed === true && mainRolled.repeat_rule === 'weekly',
      JSON.stringify({ waiting: mainRolled?.waiting_next_cycle, done: mainRolled?.effective_completed, repeat: mainRolled?.repeat_rule }));

    const startShiftedBy = mainRolled?.start_at ? new Date(mainRolled.start_at).getTime() - new Date(startIso).getTime() : NaN;
    const endShiftedBy = mainRolled?.end_at ? new Date(mainRolled.end_at).getTime() - new Date(endIso).getTime() : NaN;
    check('主任务时间段顺延一周', Math.abs(startShiftedBy - 7 * DAY) < 1000 && Math.abs(endShiftedBy - 7 * DAY) < 1000,
      JSON.stringify({ startShiftedBy, endShiftedBy }));

    const c1 = (mainRolled?.children || []).find((c) => c.id === child1.id);
    const c2 = (mainRolled?.children || []).find((c) => c.id === child2.id);
    const c1ShiftedBy = c1?.due_at ? new Date(c1.due_at).getTime() - origDue1 : NaN;
    const c2ShiftedBy = c2?.due_at ? new Date(c2.due_at).getTime() - origDue2 : NaN;
    check('子任务提醒时间一并顺延并等待下一轮', Math.abs(c1ShiftedBy - 7 * DAY) < 1000 && Math.abs(c2ShiftedBy - 7 * DAY) < 1000
      && c1?.waiting_next_cycle === true && c2?.waiting_next_cycle === true,
      JSON.stringify({ c1ShiftedBy, c2ShiftedBy, c1waiting: c1?.waiting_next_cycle, c2waiting: c2?.waiting_next_cycle }));

    await page.goto(`${BASE}/admin/work`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    check('刷新后主任务卡片等待下一轮且重复仍为每周', await waitFor(page, (id) => {
      const card = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
      const chip = card?.querySelector('[data-work-main-repeat]');
      return !!card && card.getAttribute('data-work-waiting') === 'true' && !!chip && chip.textContent.trim() === '每周';
    }, 15000, main.id));

    await page.evaluate((sel) => {
      const toggle = document.querySelector(`${sel} [data-work-collapse-toggle]`);
      if (toggle && toggle.getAttribute('aria-expanded') === 'false') toggle.click();
    }, mainSel);
    await waitFor(page, (sel) => {
      const el = document.querySelector(`${sel} [data-work-task="subtask"]`);
      return !!el && el.offsetParent !== null;
    }, 8000, mainSel);
    const childWaiting = await page.evaluate((sel) => {
      const cards = [...document.querySelectorAll(`${sel} [data-work-task="subtask"]`)];
      return cards.map((el) => ({
        waiting: el.getAttribute('data-work-waiting'),
        label: (el.querySelector('[data-work-waiting-label]')?.textContent || '').trim(),
      }));
    }, mainSel);
    check('刷新后两个子任务都显示等待下次循环', childWaiting.length === 2
      && childWaiting.every((c) => c.waiting === 'true' && c.label === '等待下次循环'), JSON.stringify(childWaiting));

    await cleanup();
    const afterCleanup = await api(page, '/api/reminder/work/tasks');
    check('清理自检任务', !(afterCleanup.body?.data?.tasks || []).some((t) => (t.title || '').startsWith('整组重复自检-')),
      JSON.stringify((afterCleanup.body?.data?.tasks || []).map((t) => t.title)));
  });
  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((err) => {
  console.error('运行失败：', err?.message || err);
  process.exit(1);
});
