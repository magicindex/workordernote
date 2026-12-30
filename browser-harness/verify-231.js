/**
 * 工作提醒卡片头布局（用户 2026-12-30）：「标题在上方，信息在下方，去掉 白色胶囊」。
 * 主任务/子任务标题都在第一行，工作安排信息在标题下面；子任务数量的白色胶囊去掉，保留文字。
 */
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const MAIN = `排版自检-主-${STAMP}`;
const CHILD = `排版自检-子-${STAMP}`;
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
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, body: json };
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

    let list = await api(page, '/api/reminder/work/tasks');
    for (const task of (list.body?.data?.tasks || [])) {
      await api(page, `/api/reminder/work/tasks/${task.id}`, 'DELETE');
    }
    const main = await api(page, '/api/reminder/work/tasks', 'POST', { title: MAIN });
    const mainId = main.body?.data?.id || 0;
    const child = await api(page, '/api/reminder/work/tasks', 'POST', {
      title: CHILD, parent_id: mainId,
    });
    const childId = child.body?.data?.id || 0;
    check('造排版自检数据', !!(mainId && childId), JSON.stringify({ mainId, childId }));

    await page.goto(`${BASE}/admin/work`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitFor(page, () => !!document.querySelector('[data-work-page]'), 15000);
    check('主任务卡片出现', await waitFor(page,
      (id) => !!document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`), 12000, mainId));

    const mainLayout = await page.evaluate((id) => {
      const card = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
      const title = card?.querySelector('[data-work-title]');
      const meta = card?.querySelector('[data-work-meta]');
      const subcount = card?.querySelector('[data-work-subcount]');
      if (!title || !meta) return null;
      const tr = title.getBoundingClientRect();
      const mr = meta.getBoundingClientRect();
      const s = subcount ? getComputedStyle(subcount) : null;
      return {
        titleTop: tr.top,
        titleBottom: tr.bottom,
        metaTop: mr.top,
        meta: (meta.textContent || '').trim(),
        subcount: (subcount?.textContent || '').trim(),
        subcountBg: s?.backgroundColor || '',
        subcountRadius: s?.borderTopLeftRadius || '',
        subcountClass: subcount?.className || '',
      };
    }, mainId);
    check('主任务标题在信息上方',
      !!mainLayout && mainLayout.titleTop < mainLayout.metaTop
        && mainLayout.titleBottom <= mainLayout.metaTop + 1,
      JSON.stringify(mainLayout));
    check('主任务信息行包含「工作安排 · 主任务」和子任务数量',
      !!mainLayout && mainLayout.meta.includes('工作安排 · 主任务')
        && mainLayout.meta.includes('1 个子任务'),
      JSON.stringify(mainLayout));
    check('子任务数量去掉白色胶囊（无背景、无圆角）',
      !!mainLayout && mainLayout.subcount.includes('1 个子任务')
        && (mainLayout.subcountBg === 'rgba(0, 0, 0, 0)' || mainLayout.subcountBg === 'transparent')
        && mainLayout.subcountRadius === '0px'
        && !mainLayout.subcountClass.includes('rounded-full')
        && !mainLayout.subcountClass.includes('bg-muted'),
      JSON.stringify(mainLayout));

    // 展开后检查子任务标题/信息顺序。
    await page.evaluate((id) => {
      document.querySelector(`[data-work-task="main"][data-work-id="${id}"] [data-work-collapse-toggle]`)?.click();
    }, mainId);
    await sleep(300);
    const childLayout = await page.evaluate((id) => {
      const card = document.querySelector(`[data-work-task="subtask"][data-work-id="${id}"]`);
      const title = card?.querySelector('[data-work-title]');
      const meta = card?.querySelector('[data-work-meta]');
      if (!title || !meta) return null;
      const tr = title.getBoundingClientRect();
      const mr = meta.getBoundingClientRect();
      return {
        titleTop: tr.top,
        titleBottom: tr.bottom,
        metaTop: mr.top,
        meta: (meta.textContent || '').trim(),
      };
    }, childId);
    check('子任务标题在信息上方，信息为「工作安排 · 子任务」',
      !!childLayout && childLayout.titleTop < childLayout.metaTop
        && childLayout.titleBottom <= childLayout.metaTop + 1
        && childLayout.meta.includes('工作安排 · 子任务'),
      JSON.stringify(childLayout));

    await page.screenshot({ path: '/tmp/work-header-layout.png', fullPage: true });

    await api(page, `/api/reminder/work/tasks/${mainId}`, 'DELETE');
    const after = await api(page, '/api/reminder/work/tasks');
    check('自检数据已清理', (after.body?.data?.tasks || []).length === 0,
      JSON.stringify((after.body?.data?.tasks || []).map((t) => t.title)));

    const unexpected = ctx.errors.filter((e) => !e.includes('status of 400 (Bad Request)'));
    check('没有意外页面错误', unexpected.length === 0, JSON.stringify(unexpected));
    console.log('页面错误:', ctx.errors);
  }, { width: 1440, height: 900 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('出错:', err?.message || err); process.exit(1); });
