/**
 * 「工作提醒」固定页面（用户 2026-12-30）：
 *   · 系统清单里新增固定项：工作提醒；一个主任务下挂子任务；
 *   · 每个子任务单独设置提醒时间、完成进度与重复周期；
 *   · 只有单主任务（无子任务）时，提醒时间与周期设在主任务上；
 *   · 同时检查偏好设置里的栏目开关与系统栏目位置里都有「工作提醒」。
 *
 * 全程用自己的任务，开始/结束都清理，不碰其它数据。
 */
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const MAIN_TITLE = `工作提醒自检-主任务-${STAMP}`;
const SUB_TITLE = `工作提醒自检-子任务-${STAMP}`;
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

const setInput = (page, selector, value) => page.evaluate(({ selector, value }) => {
  const el = document.querySelector(selector);
  if (!el) return false;
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}, { selector, value });

const setSelect = (page, selector, value) => page.evaluate(({ selector, value }) => {
  const el = document.querySelector(selector);
  if (!el) return false;
  el.value = value;
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}, { selector, value });

const clickEl = (page, selector) => page.evaluate((selector) => {
  const el = document.querySelector(selector);
  if (!el) return false;
  el.click();
  return true;
}, selector);

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page, ctx) => {
    await login(page, BASE);
    await page.setViewport({ width: 1440, height: 900 });

    // 清理上一次可能留下的自检工作提醒。
    try {
      const list = await api(page, '/api/reminder/work/tasks');
      for (const task of (list.body?.data?.tasks || [])) {
        await api(page, `/api/reminder/work/tasks/${task.id}`, 'DELETE');
      }
    } catch { /* 清理失败不拦 */ }

    // 系统清单里有「工作提醒」固定入口。
    await page.evaluate(() => document.querySelector('[data-nav-system]')?.click());
    await sleep(300);
    const nav = await page.evaluate(() => [...document.querySelectorAll('[data-nav-system-item]')]
      .map((a) => ({ key: a.getAttribute('data-nav-system-item'), text: (a.textContent || '').trim() })));
    check('系统清单里有固定项目「工作提醒」',
      nav.some((n) => n.key === 'work' && n.text === '工作提醒'), JSON.stringify(nav));

    await page.goto(`${BASE}/admin/work`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    check('工作提醒页面打开', await waitFor(page, () => !!document.querySelector('[data-work-page]'), 15000));
    const headerText = await page.evaluate(() => document.querySelector('[data-work-page]')?.innerText || '');
    check('页面显示功能说明「统一维护本职工作清单，对各项工作配置时间，到期准时提醒」',
      headerText.includes('统一维护本职工作清单，对各项工作配置时间，到期准时提醒'));
    check('页头显示工作提醒图标', await page.evaluate(() => !!document.querySelector('[data-work-page] [data-page-icon] svg')));

    // 新建一个只有主任务（还没有子任务）的工作提醒：提醒时间/周期要能设在主任务上。
    await clickEl(page, '[data-work-add]');
    check('新建主任务弹窗打开', await waitFor(page, () => !!document.querySelector('[data-work-title-input]'), 8000));
    await setInput(page, '[data-work-title-input]', MAIN_TITLE);
    await setInput(page, '[data-work-due-input]', '2026-12-31T09:30');
    await sleep(150);
    check('单主任务可设置提醒时间', await page.evaluate(() => {
      const el = document.querySelector('[data-work-due-input]');
      return !!el && el.value === '2026-12-31T09:30';
    }));
    await setSelect(page, '[data-work-repeat-input]', 'weekly');
    await clickEl(page, '[data-work-progress-quick="50"]');
    await clickEl(page, '[data-work-save]');
    check('主任务保存成功', await waitFor(page, (title) => [...document.querySelectorAll('[data-work-task="main"] [data-work-title]')]
      .some((el) => (el.textContent || '').trim() === title), 12000, MAIN_TITLE));

    const mainCardState = () => page.evaluate((title) => {
      const card = [...document.querySelectorAll('[data-work-task="main"]')]
        .find((el) => (el.querySelector('[data-work-title]')?.textContent || '').trim() === title);
      if (!card) return null;
      const reminder = card.querySelector('[data-work-main-reminder]');
      return {
        hasReminder: !!reminder,
        due: reminder?.querySelector('[data-work-due]')?.textContent?.trim() || '',
        repeat: reminder?.querySelector('[data-work-repeat]')?.textContent?.trim() || '',
        progress: reminder?.querySelector('[data-work-progress]')?.textContent?.trim() || '',
        hint: card.querySelector('[data-work-main-hint]')?.textContent?.trim() || '',
      };
    }, MAIN_TITLE);
    let mainState = await mainCardState();
    check('无子任务时主任务显示提醒时间/重复周期/进度',
      !!mainState?.hasReminder && mainState.due.includes('09:30') && mainState.repeat === '每周' && mainState.progress === '50%',
      JSON.stringify(mainState));

    // 主任务下新增子任务：子任务单独设提醒时间、重复周期、进度。
    await page.evaluate((title) => {
      const card = [...document.querySelectorAll('[data-work-task="main"]')]
        .find((el) => (el.querySelector('[data-work-title]')?.textContent || '').trim() === title);
      card?.querySelector('[data-work-add-subtask]')?.click();
    }, MAIN_TITLE);
    check('新增子任务弹窗打开', await waitFor(page, () => !!document.querySelector('[data-work-title-input]'), 8000));
    await setInput(page, '[data-work-title-input]', SUB_TITLE);
    await setInput(page, '[data-work-due-input]', '2027-01-02T15:00');
    await sleep(150);
    await setSelect(page, '[data-work-repeat-input]', 'daily');
    await clickEl(page, '[data-work-progress-quick="75"]');
    await clickEl(page, '[data-work-save]');
    check('子任务保存成功', await waitFor(page, (title) => [...document.querySelectorAll('[data-work-task="subtask"] [data-work-title]')]
      .some((el) => (el.textContent || '').trim() === title), 12000, SUB_TITLE));

    mainState = await mainCardState();
    check('挂了子任务后主任务不再显示自己的提醒设置，并提示由子任务负责',
      !!mainState && !mainState.hasReminder && mainState.hint.includes('子任务'), JSON.stringify(mainState));

    const subState = await page.evaluate((title) => {
      const card = [...document.querySelectorAll('[data-work-task="subtask"]')]
        .find((el) => (el.querySelector('[data-work-title]')?.textContent || '').trim() === title);
      if (!card) return null;
      return {
        due: card.querySelector('[data-work-due]')?.textContent?.trim() || '',
        repeat: card.querySelector('[data-work-repeat]')?.textContent?.trim() || '',
        progress: card.querySelector('[data-work-progress]')?.textContent?.trim() || '',
      };
    }, SUB_TITLE);
    check('子任务单独显示提醒时间/重复周期/完成进度',
      !!subState && subState.due.includes('15:00')
        && (subState.due.includes('1月2日') || subState.due.includes('明天') || subState.due.includes('今天'))
        && subState.repeat === '每天' && subState.progress === '75%',
      JSON.stringify(subState));

    // 后端状态：主任务自己的提醒时间/周期已清掉，子任务保留自己的设置与进度。
    const tree = await api(page, '/api/reminder/work/tasks');
    const mainDto = (tree.body?.data?.tasks || []).find((t) => t.title === MAIN_TITLE);
    const subDto = mainDto?.children?.find((t) => t.title === SUB_TITLE);
    check('接口里主任务已有子任务后不保留自己的提醒时间/周期',
      !!mainDto && mainDto.due_at === null && mainDto.repeat_rule === 'none' && mainDto.effective_progress === 75,
      JSON.stringify(mainDto).slice(0, 400));
    check('接口里子任务保留提醒时间、重复周期与进度',
      !!subDto && !!subDto.due_at && subDto.repeat_rule === 'daily' && subDto.progress === 75,
      JSON.stringify(subDto).slice(0, 400));

    // 工作提醒不混进普通「全部」列表。
    const normal = await api(page, '/api/reminder/items?view=all');
    check('工作提醒不混进普通「全部」列表',
      !(normal.body?.data || []).some((r) => r.title === MAIN_TITLE || r.title === SUB_TITLE),
      JSON.stringify((normal.body?.data || []).map((r) => r.title)).slice(0, 300));

    // 重复子任务完成一次：本轮结束、等待下一次循环（进度显示 100%，下一次 due 已排好）。
    await page.evaluate((title) => {
      const card = [...document.querySelectorAll('[data-work-task="subtask"]')]
        .find((el) => (el.querySelector('[data-work-title]')?.textContent || '').trim() === title);
      card?.querySelector('[data-work-toggle]')?.click();
    }, SUB_TITLE);
    const rolled = await waitFor(page, (title) => {
      const card = [...document.querySelectorAll('[data-work-task="subtask"]')]
        .find((el) => (el.querySelector('[data-work-title]')?.textContent || '').trim() === title);
      return !!card && card.getAttribute('data-work-waiting') === 'true';
    }, 12000, SUB_TITLE);
    check('重复子任务行显示「等待下次循环」且完成勾选锁定', await page.evaluate((title) => {
      const card = [...document.querySelectorAll('[data-work-task="subtask"]')]
        .find((el) => (el.querySelector('[data-work-title]')?.textContent || '').trim() === title);
      if (!card) return false;
      const toggle = card.querySelector('[data-work-toggle]');
      return !!card.querySelector('[data-work-waiting-label]') && !!toggle && toggle.disabled === true;
    }, SUB_TITLE));
    const treeRolled = await api(page, '/api/reminder/work/tasks');
    const subRolled = (treeRolled.body?.data?.tasks || [])
      .flatMap((t) => t.children || []).find((t) => t.title === SUB_TITLE);
    check('重复子任务完成后进入等待下一次循环（本轮显示完成、下一次时间已排好）',
      rolled && !!subRolled
        && subRolled.waiting_next_cycle === true
        && subRolled.effective_completed === true
        && subRolled.effective_progress === 100
        && subRolled.progress === 0
        && subRolled.due_at !== subDto.due_at,
      JSON.stringify(subRolled).slice(0, 400));

    // 把子任务改成不重复，再勾完成：进度 100%，主任务由子任务平均得出 100%。
    const latest = await api(page, '/api/reminder/work/tasks');
    const latestMain = (latest.body?.data?.tasks || []).find((t) => t.title === MAIN_TITLE);
    const latestSub = (latestMain?.children || []).find((t) => t.title === SUB_TITLE);
    const patched = await api(page, `/api/reminder/work/tasks/${latestSub.id}`, 'PATCH', {
      title: latestSub.title, notes: latestSub.notes, due_at: latestSub.due_at,
      repeat_rule: 'none', repeat_notify_minutes: 0, version: latestSub.version,
    });
    check('子任务可改为不重复', patched.status === 200, JSON.stringify(patched.body).slice(0, 300));
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitFor(page, (title) => [...document.querySelectorAll('[data-work-task="main"] [data-work-title]')]
      .some((el) => (el.textContent || '').trim() === title), 12000, MAIN_TITLE);
    // 主任务卡片默认折叠，刷新后先展开再操作子任务。
    await page.evaluate((title) => {
      const card = [...document.querySelectorAll('[data-work-task="main"]')]
        .find((el) => (el.querySelector('[data-work-title]')?.textContent || '').trim() === title);
      card?.querySelector('[data-work-collapse-toggle]')?.click();
    }, MAIN_TITLE);
    await sleep(300);
    await waitFor(page, (title) => [...document.querySelectorAll('[data-work-task="subtask"] [data-work-title]')]
      .some((el) => (el.textContent || '').trim() === title), 12000, SUB_TITLE);
    await page.evaluate((title) => {
      const card = [...document.querySelectorAll('[data-work-task="subtask"]')]
        .find((el) => (el.querySelector('[data-work-title]')?.textContent || '').trim() === title);
      card?.querySelector('[data-work-toggle]')?.click();
    }, SUB_TITLE);
    const completed = await waitFor(page, (title) => {
      const card = [...document.querySelectorAll('[data-work-task="subtask"]')]
        .find((el) => (el.querySelector('[data-work-title]')?.textContent || '').trim() === title);
      return !!card && card.querySelector('[data-work-progress]')?.textContent?.trim() === '100%';
    }, 12000, SUB_TITLE);
    check('子任务完成后进度变为 100%', completed);
    const treeDone = await api(page, '/api/reminder/work/tasks');
    const mainDone = (treeDone.body?.data?.tasks || []).find((t) => t.title === MAIN_TITLE);
    check('全部子任务完成后主任务自动完成（派生进度 100%）',
      !!mainDone && mainDone.effective_progress === 100 && mainDone.effective_completed === true,
      JSON.stringify(mainDone).slice(0, 400));

    // 偏好设置「栏目」里有工作提醒开关；系统栏目位置里有工作提醒一行。
    const meta = await api(page, '/api/configs/user/meta');
    check('后台栏目配置里有 work_reminder_enabled 开关',
      (meta.body?.data || []).some((c) => c.key === 'work_reminder_enabled'),
      JSON.stringify((meta.body?.data || []).map((c) => c.key)).slice(0, 400));
    await page.goto(`${BASE}/admin/settings`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(1000);
    await page.evaluate(() => document.querySelector('[data-settings-tab="modules"]')?.click());
    await sleep(600);
    const hasToggle = await page.evaluate(() => document.body.innerText.includes('工作提醒'));
    check('偏好设置「栏目」里能看到工作提醒开关', hasToggle);
    const placement = await page.evaluate(() => document.querySelector('[data-system-placement-row="work"]')?.textContent || '');
    check('系统栏目位置里有「工作提醒」', placement.includes('工作提醒'), placement);

    // 工作提醒专用图标：默认 workplan，可在「偏好设置 → 栏目」里换，侧栏跟着变。
    const metaIcon = (meta.body?.data || []).find((c) => c.key === 'work_reminder_icon');
    const originalIcon = metaIcon?.value || 'workplan';
    check('后台栏目配置里有 work_reminder_icon，且可选值含专用图标 workplan',
      !!metaIcon && Array.isArray(metaIcon.options) && metaIcon.options.includes('workplan'),
      JSON.stringify(metaIcon || null).slice(0, 300));
    const iconPrefs = await page.evaluate(() => document.querySelector('[data-work-icon-prefs]')?.textContent || '');
    check('偏好设置「栏目」里有工作提醒图标设置', iconPrefs.includes('工作提醒图标'), iconPrefs);
    const navIconHtml = () => page.evaluate(() => document.querySelector('[data-nav-system-item="work"] .nav-symbol')?.innerHTML || '');
    const beforeNavIcon = await navIconHtml();
    await clickEl(page, '[data-work-icon-change]');
    check('图标选择弹窗打开', await waitFor(page, () => !!document.querySelector('[data-icon-option="workplan"]'), 8000));
    check('弹窗里可选到专用图标 workplan', await page.evaluate(() => !!document.querySelector('[data-icon-option="workplan"]')));
    const pickedIcon = originalIcon === 'star' ? 'flag' : 'star';
    await clickEl(page, `[data-icon-option="${pickedIcon}"]`);
    await sleep(150);
    await clickEl(page, '[data-icon-confirm]');
    const waitIconSaved = async (want) => {
      for (let i = 0; i < 30; i += 1) {
        const m = await api(page, '/api/configs/user/meta');
        const got = (m.body?.data || []).find((c) => c.key === 'work_reminder_icon')?.value;
        if (got === want) return true;
        await sleep(200);
      }
      return false;
    };
    check('更换图标后保存成功（work_reminder_icon）', await waitIconSaved(pickedIcon));
    const afterNavIcon = await navIconHtml();
    check('更换图标后侧栏的工作提醒图标跟着变', !!afterNavIcon && afterNavIcon !== beforeNavIcon);
    await clickEl(page, '[data-work-icon-change]');
    await waitFor(page, () => !!document.querySelector('[data-icon-reset]'), 8000);
    await clickEl(page, '[data-icon-reset]');
    check('恢复默认图标后回到 workplan', await waitIconSaved('workplan'));
    if (originalIcon !== 'workplan') {
      await api(page, '/api/configs', 'PUT', { key: 'work_reminder_icon', value: originalIcon });
    }

    // 删除主任务（连带子任务）。
    await page.goto(`${BASE}/admin/work`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitFor(page, (title) => [...document.querySelectorAll('[data-work-task="main"] [data-work-title]')]
      .some((el) => (el.textContent || '').trim() === title), 12000, MAIN_TITLE);
    await page.evaluate((title) => {
      const card = [...document.querySelectorAll('[data-work-task="main"]')]
        .find((el) => (el.querySelector('[data-work-title]')?.textContent || '').trim() === title);
      card?.querySelector('[data-work-delete]')?.click();
    }, MAIN_TITLE);
    await sleep(400);
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('[role="dialog"] button')]
        .find((b) => (b.textContent || '').trim() === '删除');
      btn?.click();
    });
    const removed = await waitFor(page, (title) => ![...document.querySelectorAll('[data-work-task="main"] [data-work-title]')]
      .some((el) => (el.textContent || '').trim() === title), 12000, MAIN_TITLE);
    check('删除主任务后子任务一并消失', removed);
    const after = await api(page, '/api/reminder/work/tasks');
    check('删除后工作提醒列表为空', (after.body?.data?.tasks || []).length === 0,
      JSON.stringify(after.body?.data?.tasks || []).slice(0, 300));

    // 功能开关与其他固定栏目同一套：关掉入口隐藏，重新打开恢复；测完还原。
    const metaNow = await api(page, '/api/configs/user/meta');
    const workCfg = (metaNow.body?.data || []).find((c) => c.key === 'work_reminder_enabled');
    const original = workCfg?.value ?? 'true';
    const navHasWork = async () => {
      await page.evaluate(() => document.querySelector('[data-nav-system]')?.click());
      await sleep(350);
      return page.evaluate(() => !!document.querySelector('[data-nav-system-item="work"]'));
    };
    await api(page, '/api/configs', 'PUT', { key: 'work_reminder_enabled', value: 'false' });
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(1000);
    check('关闭工作提醒开关后侧栏入口隐藏', !(await navHasWork()));
    await api(page, '/api/configs', 'PUT', { key: 'work_reminder_enabled', value: original });
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(1000);
    check('重新打开开关后侧栏入口恢复', await navHasWork());

    console.log('页面错误:', ctx.errors);
  }, { width: 1440, height: 900 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('出错:', err?.message || err); process.exit(1); });
