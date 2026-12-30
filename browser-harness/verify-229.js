/**
 * 工作提醒（用户 2026-12-30 追加）：
 *   · 结束卡片全部颜色灰化（含子任务完成勾选；仍可编辑）；
 *   · 主任务时间段：主任务设置开始/结束日期，子任务只能在时间段内选时间；
 *   · 新建子任务默认当前时间，主任务时间段卡始终显示。
 */
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const MAIN = `范围自检-主-${STAMP}`;
const CHILD = `范围自检-子-${STAMP}`;
const SINGLE = `灰态自检-单主-${STAMP}`;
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

async function setValue(page, selector, value) {
  await page.evaluate(({ selector, value }) => {
    const el = document.querySelector(selector);
    if (!el) throw new Error('element not found: ' + selector);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, { selector, value });
}

async function cancelModal(page) {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '取消');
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

    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const lastDay = new Date(year, month + 1, 0).getDate();
    const startDate = `${year}-${pad(month + 1)}-01`;
    const endDate = `${year}-${pad(month + 1)}-${pad(lastDay)}`;
    const startIso = new Date(`${startDate}T00:00:00`).toISOString();
    const endIso = new Date(`${endDate}T23:59:59`).toISOString();
    const inside = new Date(year, month, 2, 10, 0, 0).toISOString();
    const outside = new Date(year, month, 1, 0, 0, 0);
    outside.setDate(0);
    outside.setHours(12, 0, 0, 0);
    const outsideIso = outside.toISOString();

    const mainRes = await api(page, '/api/reminder/work/tasks', 'POST', { title: MAIN });
    const mainId = mainRes.body?.data?.id || 0;
    const childRes = await api(page, '/api/reminder/work/tasks', 'POST', {
      title: CHILD, parent_id: mainId, due_at: inside,
    });
    const childId = childRes.body?.data?.id || 0;
    const singleRes = await api(page, '/api/reminder/work/tasks', 'POST', { title: SINGLE });
    const singleId = singleRes.body?.data?.id || 0;
    check('造主任务、子任务与单主任务', !!(mainId && childId && singleId),
      JSON.stringify({ mainId, childId, singleId }));

    await page.goto(`${BASE}/admin/work`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    check('工作提醒页面打开', await waitFor(page, () => !!document.querySelector('[data-work-page]'), 15000));
    check('三个主任务卡片出现', await waitFor(page,
      (ids) => ids.every((id) => !!document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`)),
      12000, [mainId, singleId]));

    const initialRange = await page.evaluate((id) => {
      const main = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
      return {
        block: !!main?.querySelector('[data-work-main-range]'),
        empty: main?.querySelector('[data-work-range-empty]')?.textContent?.trim() || '',
      };
    }, mainId);
    check('主任务卡片显示时间段卡（尚未设置）', initialRange.block && initialRange.empty.includes('未设置'),
      JSON.stringify(initialRange));

    // 用卡片上的「修改时间」设置主任务时间段。
    await page.evaluate((id) => {
      document.querySelector(`[data-work-task="main"][data-work-id="${id}"] [data-work-range-edit]`)?.click();
    }, mainId);
    check('主任务时间段编辑框打开', await waitFor(page, () => !!document.querySelector('[data-work-main-range-start]'), 8000));
    await setValue(page, '[data-work-main-range-start]', startDate);
    await setValue(page, '[data-work-main-range-end]', endDate);
    await sleep(200);
    await page.evaluate(() => document.querySelector('[data-work-save]')?.click());
    check('保存主任务时间段', await waitFor(page, () => !document.querySelector('[data-work-main-range-start]'), 12000));
    const afterRange = await api(page, '/api/reminder/work/tasks');
    const mainDto = (afterRange.body?.data?.tasks || []).find((t) => t.id === mainId);
    check('主任务时间段按开始/结束日期保存',
      !!mainDto
        && new Date(mainDto.start_at).getTime() === new Date(startIso).getTime()
        && new Date(mainDto.end_at).getTime() === new Date(endIso).getTime(),
      JSON.stringify({ start_at: mainDto?.start_at, end_at: mainDto?.end_at, startIso, endIso }));

    await waitFor(page, (id) => !!document.querySelector(`[data-work-task="main"][data-work-id="${id}"] [data-work-range-label]`), 12000, mainId);
    await sleep(200);
    const rangeLabel = await page.evaluate((id) => {
      const main = document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
      const block = main?.querySelector('[data-work-main-range]');
      return {
        label: block?.querySelector('[data-work-range-label]')?.textContent?.trim() || '',
        blockVisible: !!block && block.getClientRects().length > 0,
      };
    }, mainId);
    check('主任务卡片显示已设置的时间段，折叠时也可见',
      rangeLabel.blockVisible
        && rangeLabel.label.includes(`${month + 1}月1日`)
        && rangeLabel.label.includes(`${month + 1}月${lastDay}日`),
      JSON.stringify({ label: rangeLabel.label, startDate, endDate }));

    // 再次打开主任务时间段，确认当前值回显、可以继续修改。
    await page.evaluate((id) => {
      document.querySelector(`[data-work-task="main"][data-work-id="${id}"] [data-work-range-edit]`)?.click();
    }, mainId);
    await waitFor(page, () => !!document.querySelector('[data-work-main-range-start]'), 8000);
    const reopened = await page.evaluate(() => ({
      start: document.querySelector('[data-work-main-range-start]')?.value || '',
      end: document.querySelector('[data-work-main-range-end]')?.value || '',
    }));
    check('主任务时间段可再次打开并回显',
      reopened.start === startDate && reopened.end === endDate, JSON.stringify(reopened));
    await cancelModal(page);

    // 新增子任务：默认当前时间，min/max 限制在主任务时间段内。
    await page.evaluate((id) => {
      document.querySelector(`[data-work-task="main"][data-work-id="${id}"] [data-work-add-subtask]`)?.click();
    }, mainId);
    check('新增子任务编辑框打开', await waitFor(page, () => !!document.querySelector('[data-work-due-input]'), 8000));
    const createState = await page.evaluate((ranges) => {
      const input = document.querySelector('[data-work-due-input]');
      const valueTime = input?.value ? new Date(input.value).getTime() : NaN;
      return {
        value: input?.value || '',
        min: input?.getAttribute('min') || '',
        max: input?.getAttribute('max') || '',
        hint: document.querySelector('[data-work-parent-range-hint]')?.textContent?.trim() || '',
        withinRange: Number.isFinite(valueTime) && valueTime >= new Date(ranges.startIso).getTime() && valueTime <= new Date(ranges.endIso).getTime(),
        nearNow: Number.isFinite(valueTime) && Math.abs(valueTime - Date.now()) < 5 * 60 * 1000,
      };
    }, { startIso, endIso });
    check('新增子任务默认显示当前时间', createState.withinRange && createState.nearNow, JSON.stringify(createState));
    check('新增子任务时间选择限制在主任务时间段内',
      createState.min === `${startDate}T00:00`
        && createState.max === `${endDate}T23:59`
        && createState.hint.includes('主任务时间段')
        && createState.hint.includes(`${month + 1}月1日`),
      JSON.stringify({ min: createState.min, max: createState.max, hint: createState.hint }));
    await cancelModal(page);

    // 展开主任务，编辑既有子任务：保留时间段内时间，并显示范围提示。
    await page.evaluate((id) => {
      document.querySelector(`[data-work-task="main"][data-work-id="${id}"] [data-work-collapse-toggle]`)?.click();
    }, mainId);
    await sleep(300);
    await page.evaluate((id) => {
      document.querySelector(`[data-work-task="subtask"][data-work-id="${id}"] [data-work-edit]`)?.click();
    }, childId);
    check('既有子任务编辑框打开', await waitFor(page, () => !!document.querySelector('[data-work-due-input]'), 8000));
    const editState = await page.evaluate((ranges) => {
      const input = document.querySelector('[data-work-due-input]');
      const valueTime = input?.value ? new Date(input.value).getTime() : NaN;
      return {
        value: input?.value || '',
        min: input?.getAttribute('min') || '',
        max: input?.getAttribute('max') || '',
        hint: document.querySelector('[data-work-parent-range-hint]')?.textContent?.trim() || '',
        withinRange: Number.isFinite(valueTime) && valueTime >= new Date(ranges.startIso).getTime() && valueTime <= new Date(ranges.endIso).getTime(),
      };
    }, { startIso, endIso });
    check('既有子任务保留原有时间并限制在主任务时间段内',
      editState.withinRange
        && editState.min === `${startDate}T00:00`
        && editState.max === `${endDate}T23:59`
        && editState.hint.includes('主任务时间段'),
      JSON.stringify(editState));
    await cancelModal(page);

    // 后端也要兜底：新建/修改子任务到范围外要被拒绝。
    const badCreate = await api(page, '/api/reminder/work/tasks', 'POST', {
      title: `范围外-${STAMP}`, parent_id: mainId, due_at: outsideIso,
    });
    check('后端拒绝新建时间段外的子任务', badCreate.status >= 400 || badCreate.body?.code !== 0,
      JSON.stringify(badCreate.body).slice(0, 300));
    const tree = await api(page, '/api/reminder/work/tasks');
    const childDto = (tree.body?.data?.tasks || []).flatMap((t) => t.children || []).find((t) => t.id === childId);
    const badUpdate = await api(page, `/api/reminder/work/tasks/${childId}`, 'PATCH', {
      title: childDto?.title, notes: childDto?.notes, due_at: outsideIso,
      repeat_rule: 'none', version: childDto?.version,
    });
    check('后端拒绝把子任务改到时间段外', badUpdate.status >= 400 || badUpdate.body?.code !== 0,
      JSON.stringify(badUpdate.body).slice(0, 300));

    // 全部完成：主任务结束，整张卡片灰化（含完成勾选）。
    await api(page, `/api/reminder/work/tasks/${childId}/progress`, 'POST', { progress: 100 });
    await api(page, `/api/reminder/work/tasks/${singleId}/progress`, 'POST', { progress: 100 });
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitFor(page, (id) => !!document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`), 12000, mainId);
    await page.evaluate((id) => {
      document.querySelector(`[data-work-task="main"][data-work-id="${id}"] [data-work-collapse-toggle]`)?.click();
    }, mainId);
    await sleep(400);
    const grayState = await page.evaluate(({ mainId: mid, childId: cid, singleId: sid }) => {
      const main = document.querySelector(`[data-work-task="main"][data-work-id="${mid}"]`);
      const child = document.querySelector(`[data-work-task="subtask"][data-work-id="${cid}"]`);
      const single = document.querySelector(`[data-work-task="main"][data-work-id="${sid}"]`);
      return {
        mainEnded: main?.getAttribute('data-work-ended'),
        mainClass: main?.classList.contains('work-main-ended'),
        filter: main ? getComputedStyle(main).filter : '',
        rangeBlock: !!main?.querySelector('[data-work-main-range]'),
        childWaiting: child?.getAttribute('data-work-waiting'),
        childToggle: !!child?.querySelector('[data-work-toggle]'),
        childToggleDisabled: !!child?.querySelector('[data-work-toggle]')?.disabled,
        singleEnded: single?.getAttribute('data-work-ended'),
        singleToggleClass: single?.querySelector('[data-work-toggle]')?.className || '',
      };
    }, { mainId, childId, singleId });
    check('全部完成后主任务为灰色结束态，整卡应用灰度滤镜',
      grayState.mainEnded === 'true' && grayState.mainClass && /grayscale\(/.test(grayState.filter),
      JSON.stringify(grayState));
    check('结束卡片里的子任务完成勾选被包含在灰度内（仍可取消完成）',
      grayState.childToggle && grayState.childToggleDisabled === false && grayState.childWaiting === 'false',
      JSON.stringify(grayState));
    check('单主任务完成后完成按钮也是灰色（不再绿色）',
      grayState.singleEnded === 'true'
        && grayState.singleToggleClass.includes('work-chip-ended')
        && !grayState.singleToggleClass.includes('work-chip-done'),
      JSON.stringify(grayState));

    await page.screenshot({ path: '/tmp/work-reminder-range-ended.png', fullPage: true });

    // 清理
    for (const id of [mainId, singleId]) await api(page, `/api/reminder/work/tasks/${id}`, 'DELETE');
    const after = await api(page, '/api/reminder/work/tasks');
    check('自检数据已清理', (after.body?.data?.tasks || []).length === 0,
      JSON.stringify(after.body?.data?.tasks || []).slice(0, 300));

    const unexpectedErrors = ctx.errors.filter((e) => !e.includes('status of 400 (Bad Request)'))
    check('没有意外页面错误', unexpectedErrors.length === 0, JSON.stringify(unexpectedErrors))
    console.log('页面错误（其中两次为范围外负向测试的 400）:', ctx.errors);
  }, { width: 1440, height: 900 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('出错:', err?.message || err); process.exit(1); });
