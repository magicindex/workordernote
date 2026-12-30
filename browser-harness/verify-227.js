/**
 * 工作提醒页布局与子任务拖动排序（用户 2026-12-30 截图）：
 *   1. 主任务下面的子任务卡片支持拖动排序（并持久化）；
 *   2. 主任务备注从标题下方移到标题后边，优化卡片布局。
 *
 * 全程用自己的任务，开始/结束都清理。
 */
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const MAIN_TITLE = `拖动布局自检-主任务-${STAMP}`;
const MAIN_NOTES = '备注在标题后边';
const SUB_TITLES = [`拖动布局自检-子任务A-${STAMP}`, `拖动布局自检-子任务B-${STAMP}`, `拖动布局自检-子任务C-${STAMP}`];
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
    await sleep(200);
  }
  return false;
};

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page, ctx) => {
    await login(page, BASE);
    await page.setViewport({ width: 1440, height: 900 });

    // 清理上一次可能留下的自检工作提醒。
    let list = await api(page, '/api/reminder/work/tasks');
    for (const task of (list.body?.data?.tasks || [])) {
      await api(page, `/api/reminder/work/tasks/${task.id}`, 'DELETE');
    }

    const created = await api(page, '/api/reminder/work/tasks', 'POST', {
      title: MAIN_TITLE, notes: MAIN_NOTES, repeat_rule: 'none',
    });
    const mainId = created.body?.data?.id || 0;
    check('造一个带备注的主任务', !!mainId, JSON.stringify(created.body).slice(0, 300));
    if (!mainId) return;
    for (const title of SUB_TITLES) {
      await api(page, '/api/reminder/work/tasks', 'POST', { title, parent_id: mainId, repeat_rule: 'none' });
    }

    await page.goto(`${BASE}/admin/work`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    check('工作提醒页面打开', await waitFor(page, () => !!document.querySelector('[data-work-page]'), 15000));
    check('自检主任务出现', await waitFor(page, (id) => !!document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`), 12000, mainId));
    await sleep(500);

    const collapsedAtStart = await page.evaluate((id) => {
      const main = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
      const children = main?.querySelector('[data-work-children]');
      const toggle = main?.querySelector('[data-work-collapse-toggle]');
      return !!toggle && !!children && getComputedStyle(children).display === 'none';
    }, mainId);
    check('主任务卡片默认折叠，子任务列表收起', collapsedAtStart);

    // 备注在标题后边（同一行），而不是标题下方单独一行。
    const layout = await page.evaluate((id) => {
      const main = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
      const title = main?.querySelector('[data-work-title]');
      const notes = main?.querySelector('[data-work-notes]');
      if (!title || !notes) return null;
      const tr = title.getBoundingClientRect();
      const nr = notes.getBoundingClientRect();
      return {
        title: { left: tr.left, right: tr.right, top: tr.top, bottom: tr.bottom, height: tr.height },
        notes: { left: nr.left, top: nr.top, bottom: nr.bottom },
      };
    }, mainId);
    check('主任务备注显示在标题后边（同一行）',
      !!layout
        && layout.notes.left >= layout.title.right - 1
        && layout.notes.top < layout.title.bottom
        && Math.abs(layout.notes.top - layout.title.top) < layout.title.height,
      JSON.stringify(layout));

    await page.evaluate((id) => {
      document.querySelector(`[data-work-task="main"][data-work-id="${id}"] [data-work-collapse-toggle]`)?.click();
    }, mainId);
    await sleep(300);
    const expanded = await page.evaluate((id) => {
      const main = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
      const children = main?.querySelector('[data-work-children]');
      return !!children && getComputedStyle(children).display !== 'none';
    }, mainId);
    check('点击折叠按钮后子任务展开', expanded);

    const handleCount = await page.evaluate((id) => {
      const main = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
      return main ? main.querySelectorAll('[data-work-task="subtask"] [data-work-subtask-handle]').length : -1;
    }, mainId);
    check('每个子任务都有拖动排序把手', handleCount === 3, `handles=${handleCount}`);

    // 拖动第一个子任务到最后一个子任务下面：顺序应从 A/B/C 变成 B/C/A。
    const coords = await page.evaluate((id) => {
      const main = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
      const cards = [...main.querySelectorAll('[data-work-task="subtask"]')];
      const handle = cards[0]?.querySelector('[data-work-subtask-handle]');
      const last = cards[cards.length - 1];
      if (!handle || !last) return null;
      const hr = handle.getBoundingClientRect();
      const lr = last.getBoundingClientRect();
      return {
        handleX: hr.left + hr.width / 2,
        handleY: hr.top + hr.height / 2,
        targetY: lr.bottom - 5,
        order: cards.map((c) => c.querySelector('[data-work-title]')?.textContent?.trim() || ''),
      };
    }, mainId);
    check('拖动前子任务顺序为 A/B/C', !!coords && coords.order.join(',') === SUB_TITLES.join(','), JSON.stringify(coords));
    if (coords) {
      await page.mouse.move(coords.handleX, coords.handleY);
      await page.mouse.down();
      await page.mouse.move(coords.handleX, coords.targetY, { steps: 15 });
      await sleep(250);
      await page.mouse.up();
    }

    const expected = [SUB_TITLES[1], SUB_TITLES[2], SUB_TITLES[0]];
    let order = [];
    for (let i = 0; i < 40; i += 1) {
      const tree = await api(page, '/api/reminder/work/tasks');
      const main = (tree.body?.data?.tasks || []).find((t) => t.id === mainId);
      order = (main?.children || []).map((c) => c.title);
      if (order.join(',') === expected.join(',')) break;
      await sleep(200);
    }
    check('拖动后接口里的子任务顺序为 B/C/A', order.join(',') === expected.join(','), JSON.stringify(order));

    const domOrder = await page.evaluate((id) => {
      const main = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
      return main ? [...main.querySelectorAll('[data-work-task="subtask"] [data-work-title]')]
        .map((el) => (el.textContent || '').trim()) : [];
    }, mainId);
    check('拖动后页面顺序同步为 B/C/A', domOrder.join(',') === expected.join(','), JSON.stringify(domOrder));

    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(900);
    const collapsedAfterReload = await page.evaluate((id) => {
      const main = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
      const children = main?.querySelector('[data-work-children]');
      return !!main && !!children && getComputedStyle(children).display === 'none';
    }, mainId);
    check('刷新后卡片仍默认折叠', collapsedAfterReload);
    await page.evaluate((id) => {
      document.querySelector(`[data-work-task="main"][data-work-id="${id}"] [data-work-collapse-toggle]`)?.click();
    }, mainId);
    await sleep(300);
    const reloadedOrder = await page.evaluate((id) => {
      const main = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
      return main ? [...main.querySelectorAll('[data-work-task="subtask"] [data-work-title]')]
        .map((el) => (el.textContent || '').trim()) : [];
    }, mainId);
    check('刷新后子任务顺序仍保留', reloadedOrder.join(',') === expected.join(','), JSON.stringify(reloadedOrder));

    // 清理
    await api(page, `/api/reminder/work/tasks/${mainId}`, 'DELETE');
    const after = await api(page, '/api/reminder/work/tasks');
    check('自检数据已清理', (after.body?.data?.tasks || []).length === 0,
      JSON.stringify(after.body?.data?.tasks || []).slice(0, 300));

    console.log('页面错误:', ctx.errors);
  }, { width: 1440, height: 900 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('出错:', err?.message || err); process.exit(1); });
