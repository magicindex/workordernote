/**
 * 工作提醒右键菜单（用户 2026-12-30）：
 *   右键 / 卡片「⋯」打开常用菜单：编辑、进度、复制、粘贴、删除，以及标记完成、
 *   展开/收起、新增子任务；复制主任务会连子任务一起复制，粘贴生成副本。
 */
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const A_TITLE = `右键自检-主-${STAMP}`;
const B_TITLE = `右键自检-目标-${STAMP}`;
const C_TITLE = `右键自检-单主-${STAMP}`;
const CHILD_TITLE = `右键自检-子-${STAMP}`;
const CHILD2_TITLE = `右键自检-子二-${STAMP}`;
const CLIP_KEY = 'workReminder.clipboard.v1';
let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  if (ok) { passed += 1; console.log(`  ✓ ${name}`); return; }
  failed += 1;
  console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`);
}
const pad = (n) => String(n).padStart(2, '0');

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

async function menuItems(page) {
  return page.evaluate(() => [...document.querySelectorAll('[role="menuitem"]')].map((b) => ({
    label: (b.textContent || '').trim(),
    disabled: !!b.disabled,
    title: b.getAttribute('title') || '',
  })));
}

async function menuOpen(page) {
  return page.evaluate(() => !!document.querySelector('[role="menu"]'));
}

async function rightClick(page, selector) {
  const el = await page.$(selector);
  if (!el) throw new Error('找不到右键目标: ' + selector);
  // 卡片很多时目标可能在视口外，先滚到中间再取坐标，否则鼠标会点在屏幕外。
  await page.evaluate((sel) => {
    document.querySelector(sel)?.scrollIntoView({ block: 'center', behavior: 'auto' });
  }, selector);
  await sleep(150);
  const box = await el.boundingBox();
  if (!box) throw new Error('右键目标不可见: ' + selector);
  await page.mouse.click(box.x + Math.min(20, box.width / 2), box.y + Math.min(box.height / 2, 6), { button: 'right' });
  await sleep(250);
}

async function clickMenuItem(page, label) {
  const pos = await page.evaluate((want) => {
    const btn = [...document.querySelectorAll('[role="menuitem"]')]
      .find((b) => (b.textContent || '').trim() === want);
    if (!btn) return null;
    const r = btn.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, label);
  if (!pos) throw new Error('找不到菜单项: ' + label);
  await page.mouse.click(pos.x, pos.y);
  await sleep(250);
}

async function cancelModal(page) {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')]
      .find((b) => (b.textContent || '').trim() === '取消' && b.offsetParent !== null);
    btn?.click();
  });
  await sleep(300);
}

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page, ctx) => {
    await login(page, BASE);
    await page.setViewport({ width: 1440, height: 900 });

    let list = await api(page, '/api/reminder/work/tasks');
    for (const task of (list.body?.data?.tasks || [])) {
      await api(page, `/api/reminder/work/tasks/${task.id}`, 'DELETE');
    }
    await page.evaluate((key) => localStorage.removeItem(key), CLIP_KEY);

    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    const due = new Date(now.getFullYear(), now.getMonth(), 2, 10, 0, 0);
    const due2 = new Date(now.getFullYear(), now.getMonth(), 3, 11, 0, 0);

    const a = await api(page, '/api/reminder/work/tasks', 'POST', {
      title: A_TITLE, start_at: start.toISOString(), end_at: end.toISOString(),
    });
    const aId = a.body?.data?.id || 0;
    const a1 = await api(page, '/api/reminder/work/tasks', 'POST', {
      title: CHILD_TITLE, parent_id: aId, due_at: due.toISOString(),
    });
    const a1Id = a1.body?.data?.id || 0;
    const a2 = await api(page, '/api/reminder/work/tasks', 'POST', {
      title: CHILD2_TITLE, parent_id: aId, due_at: due2.toISOString(),
    });
    const a2Id = a2.body?.data?.id || 0;
    const bStart = new Date(now.getFullYear(), now.getMonth(), 4, 0, 0, 0);
    const bEnd = new Date(now.getFullYear(), now.getMonth(), 5, 23, 59, 59);
    const b = await api(page, '/api/reminder/work/tasks', 'POST', {
      title: B_TITLE, start_at: bStart.toISOString(), end_at: bEnd.toISOString(),
    });
    const bId = b.body?.data?.id || 0;
    const c = await api(page, '/api/reminder/work/tasks', 'POST', { title: C_TITLE });
    const cId = c.body?.data?.id || 0;
    await api(page, `/api/reminder/work/tasks/${a1Id}/progress`, 'POST', { progress: 100 });
    check('造主任务、两个子任务和两个目标主任务', !!(aId && a1Id && a2Id && bId && cId),
      JSON.stringify({ aId, a1Id, a2Id, bId, cId }));

    await page.goto(`${BASE}/admin/work`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    check('工作提醒页面打开', await waitFor(page, () => !!document.querySelector('[data-work-page]'), 15000));
    check('主任务卡片出现', await waitFor(page,
      (ids) => ids.every((id) => !!document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`)),
      12000, [aId, bId, cId]));

    // 右键主任务：菜单项、禁用状态、标题。
    await rightClick(page, `[data-work-task="main"][data-work-id="${aId}"] [data-work-title]`);
    check('右键主任务打开菜单', await menuOpen(page));
    const mainMenu = await menuItems(page);
    const mainLabels = mainMenu.map((i) => i.label);
    check('主任务菜单含编辑/进度/复制/粘贴/新增子任务/删除',
      ['编辑', '进度', '复制', '粘贴', '新增子任务', '删除'].every((x) => mainLabels.includes(x)),
      JSON.stringify(mainLabels));
    check('主任务（有子任务）的「进度」禁用并说明原因',
      mainMenu.find((i) => i.label === '进度')?.disabled === true
        && mainMenu.find((i) => i.label === '进度')?.title.includes('子任务自动计算'),
      JSON.stringify(mainMenu.find((i) => i.label === '进度')));
    check('剪贴板为空时「粘贴」禁用',
      mainMenu.find((i) => i.label === '粘贴')?.disabled === true
        && mainMenu.find((i) => i.label === '粘贴')?.title.includes('先复制'),
      JSON.stringify(mainMenu.find((i) => i.label === '粘贴')));
    const menuText = await page.evaluate(() => document.querySelector('[role="menu"]')?.textContent || '');
    check('菜单标题显示当前任务标题', menuText.includes(A_TITLE), menuText.slice(0, 120));

    // 菜单里展开子任务。
    await clickMenuItem(page, '展开子任务');
    check('菜单「展开子任务」生效', await waitFor(page,
      (id) => {
        const main = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
        const children = main?.querySelector('[data-work-children]');
        return !!children && getComputedStyle(children).display !== 'none';
      }, 8000, aId));

    // 复制主任务（含子任务），再粘贴出新主任务。
    await rightClick(page, `[data-work-task="main"][data-work-id="${aId}"] [data-work-title]`);
    await clickMenuItem(page, '复制');
    check('复制主任务后剪贴板含主任务及子任务', await page.evaluate((key) => {
      try {
        const c = JSON.parse(localStorage.getItem(key) || 'null');
        return !!c && c.kind === 'main' && c.children?.length === 2;
      } catch { return false; }
    }, CLIP_KEY));
    await rightClick(page, `[data-work-task="main"][data-work-id="${aId}"] [data-work-title]`);
    check('复制后可粘贴', (await menuItems(page)).find((i) => i.label === '粘贴')?.disabled === false);
    await clickMenuItem(page, '粘贴');
    const copyTitle = A_TITLE + '（副本）';
    let copiedMain = null;
    for (let i = 0; i < 50; i += 1) {
      await sleep(200);
      const tree = await api(page, '/api/reminder/work/tasks');
      const found = (tree.body?.data?.tasks || []).find((t) => t.title === copyTitle);
      if (found && found.children?.length === 2) { copiedMain = found; break; }
    }
    check('粘贴生成主任务副本及两个子任务', !!copiedMain
      && copiedMain.children.every((ch) => ch.effective_progress === 0 && ch.effective_completed === false),
      JSON.stringify(copiedMain && { title: copiedMain.title, children: copiedMain.children.map((ch) => ({ title: ch.title, p: ch.effective_progress })) }));
    check('副本保留主任务时间段', !!copiedMain
      && new Date(copiedMain.start_at).getTime() === new Date(a.body?.data?.start_at).getTime()
      && new Date(copiedMain.end_at).getTime() === new Date(a.body?.data?.end_at).getTime(),
      JSON.stringify(copiedMain && { start: copiedMain.start_at, end: copiedMain.end_at }));
    if (copiedMain) {
      check('粘贴后新主任务自动展开',
        await waitFor(page, (id) => {
          const main = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
          const children = main?.querySelector('[data-work-children]');
          return !!children && getComputedStyle(children).display !== 'none';
        }, 8000, copiedMain.id));
    }
    await sleep(800);

    // 右键子任务：菜单项；剪贴板是主任务时粘贴禁用。
    await rightClick(page, `[data-work-task="subtask"][data-work-id="${a1Id}"] [data-work-title]`);
    const childMenu = await menuItems(page);
    check('右键子是子任务菜单（无新增子任务）',
      childMenu.some((i) => i.label === '编辑') && !childMenu.some((i) => i.label === '新增子任务'),
      JSON.stringify(childMenu.map((i) => i.label)));
    check('剪贴板是主任务时，子任务卡片上粘贴不可用',
      childMenu.find((i) => i.label === '粘贴')?.disabled === true
        && childMenu.find((i) => i.label === '粘贴')?.title.includes('主任务只能粘贴到主任务'),
      JSON.stringify(childMenu.find((i) => i.label === '粘贴')));
    await clickMenuItem(page, '复制');
    const childCopyState = await page.evaluate((key) => {
      let clipboard = null;
      try { clipboard = JSON.parse(localStorage.getItem(key) || 'null'); } catch {}
      return {
        open: !!document.querySelector('[role="menu"]'),
        clipboard,
      };
    }, CLIP_KEY);
    check('复制子任务后剪贴板为子任务',
      !!childCopyState.clipboard
        && childCopyState.clipboard.kind === 'sub'
        && childCopyState.clipboard.title === CHILD_TITLE,
      JSON.stringify(childCopyState));
    check('复制子任务后菜单关闭', !childCopyState.open, JSON.stringify(childCopyState));
    if (childCopyState.open) await page.keyboard.press('Escape');

    // 粘贴子任务到另一个主任务。
    await rightClick(page, `[data-work-task="main"][data-work-id="${bId}"] [data-work-title]`);
    await clickMenuItem(page, '粘贴');
    let bWithChild = null;
    for (let i = 0; i < 50; i += 1) {
      await sleep(200);
      const tree = await api(page, '/api/reminder/work/tasks');
      const found = (tree.body?.data?.tasks || []).find((t) => t.id === bId);
      if (found && found.children?.length === 1) { bWithChild = found; break; }
    }
    check('子任务粘贴到目标主任务下，时间被收进目标主任务时间段', !!bWithChild
      && bWithChild.children[0].title === CHILD_TITLE + '（副本）'
      && bWithChild.children[0].effective_progress === 0
      && new Date(bWithChild.children[0].due_at).getTime() === new Date(b.body?.data?.start_at).getTime(),
      JSON.stringify(bWithChild && bWithChild.children.map((ch) => ({ title: ch.title, p: ch.effective_progress, due: ch.due_at }))));
    check('粘贴后目标主任务自动展开',
      await waitFor(page, (id) => {
        const main = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
        const children = main?.querySelector('[data-work-children]');
        return !!children && getComputedStyle(children).display !== 'none';
      }, 8000, bId));

    // 右键菜单「进度」打开编辑框并把焦点放到进度条。
    await rightClick(page, `[data-work-task="subtask"][data-work-id="${a1Id}"] [data-work-title]`);
    await clickMenuItem(page, '进度');
    check('右键「进度」打开编辑框', await waitFor(page, () => !!document.querySelector('[data-work-title-input]'), 8000));
    await sleep(300);
    check('「进度」打开后焦点落在进度条', await page.evaluate(() =>
      !!document.activeElement?.matches('[data-work-progress-range]')));
    await cancelModal(page);

    // 右键「编辑」。
    await rightClick(page, `[data-work-task="main"][data-work-id="${cId}"] [data-work-title]`);
    await clickMenuItem(page, '编辑');
    check('右键「编辑」打开主任务编辑框', await waitFor(page, () => !!document.querySelector('[data-work-title-input]'), 8000));
    await cancelModal(page);

    // 右键「标记完成」。
    await rightClick(page, `[data-work-task="main"][data-work-id="${cId}"] [data-work-title]`);
    await clickMenuItem(page, '标记完成');
    let cDone = false;
    for (let i = 0; i < 40; i += 1) {
      await sleep(200);
      const tree = await api(page, '/api/reminder/work/tasks');
      const found = (tree.body?.data?.tasks || []).find((t) => t.id === cId);
      if (found?.effective_completed === true) { cDone = true; break; }
    }
    check('右键「标记完成」落库', cDone);

    // 右键「删除」先弹确认，再取消。
    await rightClick(page, `[data-work-task="main"][data-work-id="${cId}"] [data-work-title]`);
    await clickMenuItem(page, '删除');
    const confirmOpen = await waitFor(page, () => document.body.innerText.includes('删除工作提醒？'), 5000);
    check('右键「删除」打开删除确认', confirmOpen);
    await cancelModal(page);
    const afterCancel = await api(page, '/api/reminder/work/tasks');
    check('取消删除后任务仍在',
      (afterCancel.body?.data?.tasks || []).some((t) => t.id === cId));

    // 卡片上的「⋯」打开同一个菜单（手机上不用右键也能用）。
    await page.click(`[data-work-task="main"][data-work-id="${cId}"] [data-work-menu]`);
    await sleep(300);
    check('卡片「⋯」按钮也能打开同一菜单',
      (await menuOpen(page)) && (await menuItems(page)).some((i) => i.label === '粘贴'));
    await page.keyboard.press('Escape');
    await sleep(300);

    // 清理（包括粘贴出来的副本）
    const allBeforeCleanup = await api(page, '/api/reminder/work/tasks');
    for (const task of (allBeforeCleanup.body?.data?.tasks || [])) {
      await api(page, `/api/reminder/work/tasks/${task.id}`, 'DELETE');
    }
    await page.evaluate((key) => localStorage.removeItem(key), CLIP_KEY);
    const after = await api(page, '/api/reminder/work/tasks');
    check('自检数据已清理', (after.body?.data?.tasks || []).length === 0,
      JSON.stringify((after.body?.data?.tasks || []).map((t) => t.title)));

    const unexpected = ctx.errors.filter((e) => !e.includes('status of 400 (Bad Request)'))
    check('没有意外页面错误', unexpected.length === 0, JSON.stringify(unexpected));
    console.log('页面错误:', ctx.errors);
  }, { width: 1440, height: 900 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('出错:', err?.message || err); process.exit(1); });
