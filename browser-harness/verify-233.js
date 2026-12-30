/**
 * 清单字体颜色（用户 2026-12-30）：
 *   · 新建/编辑清单都有「字体颜色」：主题（默认）+ 5 个色名，可恢复主题；
 *   · 字体颜色只写 list.text_color，清单颜色 color 仍用于侧栏图标/日历色块；
 *   · 任务标题默认跟随主题，设置字体颜色后立即生效（不需要刷新）。
 *
 * 自检会创建一个临时清单和一条任务，结束时删除；不改已有清单。
 */
const { withTab, sleep, waitFor } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const LIST_NAME = `字体色自检-${STAMP}`;
const TASK_TITLE = `字体色任务-${STAMP}`;
const COLOR_RGB = {
  blue: 'rgb(49, 130, 246)',
  violet: 'rgb(139, 92, 246)',
  rose: 'rgb(244, 63, 94)',
  amber: 'rgb(245, 158, 11)',
  emerald: 'rgb(16, 185, 129)',
};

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
  try { json = JSON.parse(text); } catch { /* 仅 JSON 接口 */ }
  return { status: res.status, body: json };
}, { base: BASE, p, method, body });

async function setInput(page, selector, value) {
  await page.evaluate(({ selector, value }) => {
    const el = document.querySelector(selector);
    if (!el) throw new Error('找不到输入框: ' + selector);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, { selector, value });
  await sleep(120);
}

async function modalOpen(page) {
  return page.evaluate(() => !!document.querySelector('.fixed.inset-0.z-50'));
}

async function waitModalClosed(page) {
  for (let i = 0; i < 50; i += 1) {
    if (!(await modalOpen(page))) return true;
    await sleep(150);
  }
  return false;
}

async function openListEditor(page, name) {
  const opened = await page.evaluate((name) => {
    const row = [...document.querySelectorAll('aside.sidebar .group\\/list')]
      .find((el) => (el.textContent || '').includes(name));
    if (!row) return false;
    const r = row.getBoundingClientRect();
    row.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true,
      clientX: Math.round(r.left + 60), clientY: Math.round(r.top + r.height / 2),
    }));
    return true;
  }, name);
  if (!opened) return false;
  await sleep(350);
  const clicked = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('[role="menuitem"]')]
      .find((b) => (b.textContent || '').trim().startsWith('修改'));
    if (!btn) return false;
    btn.click();
    return true;
  });
  if (!clicked) return false;
  return waitFor(page, () => !!document.querySelector('[data-list-font-color]'), { timeout: 8000 });
}

async function sidebarIconColor(page, name) {
  return page.evaluate((name) => {
    for (const row of document.querySelectorAll('.group\\/list')) {
      const link = row.querySelector('a');
      if (!link || !(link.textContent || '').includes(name)) continue;
      const icon = link.querySelector('[data-list-icon]');
      return icon ? getComputedStyle(icon).color : null;
    }
    return null;
  }, name);
}

async function titleColor(page, title) {
  return page.evaluate((title) => {
    const h3 = [...document.querySelectorAll('article.reminder-row h3')]
      .find((el) => (el.textContent || '').includes(title));
    return h3 ? getComputedStyle(h3).color : '';
  }, title);
}

async function waitTitleColor(page, title, expected, timeout = 8000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if ((await titleColor(page, title)) === expected) return true;
    await sleep(200);
  }
  return false;
}

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page) => {
    await page.setViewport({ width: 1440, height: 1000 });
    await login(page, BASE);
    await page.evaluate(() => localStorage.removeItem('ui_rail_collapsed'));
    await page.goto(BASE + '/admin', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(900);

    let listId = 0;
    let taskId = 0;
    try {
      // 打开新建清单：字体颜色默认主题，6 个选项（主题 + 5 色）。
      await page.evaluate(() => document.querySelector('button[aria-label="新建清单"]')?.click());
      check('新建清单弹窗打开', await waitFor(page, () => !!document.querySelector('[data-list-name]'), { timeout: 8000 }));
      const createPicker = await page.evaluate(() => ({
        count: document.querySelectorAll('[data-list-font-color]').length,
        themeChecked: document.querySelector('[data-list-font-color="theme"]')?.getAttribute('aria-checked'),
        text: document.querySelector('.fixed.inset-0.z-50')?.textContent || '',
      }));
      check('新建弹窗有字体颜色：默认主题 + 5 个颜色',
        createPicker.count === 6 && createPicker.themeChecked === 'true' && createPicker.text.includes('字体颜色'),
        JSON.stringify(createPicker));

      await setInput(page, '[data-list-name]', LIST_NAME);
      await page.evaluate(() => document.querySelector('[data-list-color="blue"]')?.click());
      await page.evaluate(() => document.querySelector('[data-list-font-color="violet"]')?.click());
      await sleep(150);
      await page.evaluate(() => document.querySelector('[data-create-submit]')?.click());
      await waitModalClosed(page);

      for (let i = 0; i < 40; i += 1) {
        const lists = (await api(page, '/api/reminder/lists')).body?.data || [];
        const found = lists.find((l) => l.name === LIST_NAME);
        if (found) { listId = found.id; break; }
        await sleep(200);
      }
      const createdList = ((await api(page, '/api/reminder/lists')).body?.data || []).find((l) => l.id === listId);
      check('新建清单字体色写入 text_color，清单色仍是 color',
        !!createdList && createdList.color === 'blue' && createdList.text_color === 'violet',
        JSON.stringify(createdList));

      const due = new Date();
      due.setHours(23, 30, 0, 0);
      const made = await api(page, '/api/reminder/items', 'POST', {
        title: TASK_TITLE, list_id: listId, due_at: due.toISOString(), repeat_rule: 'none', channels: ['inapp'],
      });
      taskId = made.body?.data?.id || 0;
      check('临时任务创建成功并带回清单字体色',
        !!taskId && made.body?.data?.list_text_color === 'violet', JSON.stringify(made.body?.data || {}).slice(0, 200));

      await page.goto(`${BASE}/admin/list/${listId}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitFor(page, () => [...document.querySelectorAll('article.reminder-row h3')]
        .some((el) => (el.textContent || '').includes('字体色任务-')), { timeout: 20000 });
      await sleep(500);
      const bodyColor = await page.evaluate(() => getComputedStyle(document.body).color);
      check('任务标题使用清单字体色 violet',
        await waitTitleColor(page, TASK_TITLE, COLOR_RGB.violet, 4000),
        `${await titleColor(page, TASK_TITLE)} vs ${COLOR_RGB.violet}`);
      check('侧栏清单图标仍使用清单色 blue（与字体色分离）',
        (await sidebarIconColor(page, LIST_NAME)) === COLOR_RGB.blue,
        String(await sidebarIconColor(page, LIST_NAME)));

      // 编辑弹窗：确认当前字体色选中，改成 rose 后任务标题立刻跟着变。
      check('右键「修改」打开编辑弹窗', await openListEditor(page, LIST_NAME));
      const editPicker = await page.evaluate(() => ({
        count: document.querySelectorAll('[data-list-font-color]').length,
        violet: document.querySelector('[data-list-font-color="violet"]')?.getAttribute('aria-checked'),
        blue: document.querySelector('[data-list-color="blue"]')?.getAttribute('aria-checked'),
      }));
      check('编辑弹窗字体颜色预选 violet，清单色仍为 blue',
        editPicker.count === 6 && editPicker.violet === 'true' && editPicker.blue === 'true',
        JSON.stringify(editPicker));
      await page.evaluate(() => document.querySelector('[data-list-font-color="rose"]')?.click());
      await sleep(150);
      await page.evaluate(() => {
        const modal = document.querySelector('.fixed.inset-0.z-50');
        [...modal.querySelectorAll('button')].find((b) => (b.textContent || '').trim().startsWith('保存'))?.click();
      });
      await waitModalClosed(page);
      let roseSaved = false;
      for (let i = 0; i < 40; i += 1) {
        const lists = (await api(page, '/api/reminder/lists')).body?.data || [];
        if ((lists.find((l) => l.id === listId)?.text_color || '') === 'rose') { roseSaved = true; break; }
        await sleep(200);
      }
      check('编辑字体色 rose 写入 text_color', roseSaved);
      check('任务标题立即变成 rose（未刷新）',
        await waitTitleColor(page, TASK_TITLE, COLOR_RGB.rose, 8000),
        `${await titleColor(page, TASK_TITLE)} vs ${COLOR_RGB.rose}`);
      check('字体色变更后侧栏清单图标仍为 blue',
        (await sidebarIconColor(page, LIST_NAME)) === COLOR_RGB.blue,
        String(await sidebarIconColor(page, LIST_NAME)));

      // 改回主题：text_color 清空，任务标题回到主题色。
      check('再次打开编辑弹窗', await openListEditor(page, LIST_NAME));
      await page.evaluate(() => document.querySelector('[data-list-font-color="theme"]')?.click());
      await sleep(150);
      await page.evaluate(() => {
        const modal = document.querySelector('.fixed.inset-0.z-50');
        [...modal.querySelectorAll('button')].find((b) => (b.textContent || '').trim().startsWith('保存'))?.click();
      });
      await waitModalClosed(page);
      let themeSaved = false;
      for (let i = 0; i < 40; i += 1) {
        const lists = (await api(page, '/api/reminder/lists')).body?.data || [];
        if ((lists.find((l) => l.id === listId)?.text_color || '') === '') { themeSaved = true; break; }
        await sleep(200);
      }
      check('恢复主题后 text_color 清空', themeSaved);
      check('任务标题回到主题色',
        await waitTitleColor(page, TASK_TITLE, bodyColor, 8000),
        `${await titleColor(page, TASK_TITLE)} vs ${bodyColor}`);
      const finalList = ((await api(page, '/api/reminder/lists')).body?.data || []).find((l) => l.id === listId);
      check('字体色来回切换不影响清单色 color',
        finalList?.color === 'blue', JSON.stringify(finalList));
    } finally {
      if (!listId) {
        const lists = (await api(page, '/api/reminder/lists')).body?.data || [];
        listId = lists.find((l) => l.name === LIST_NAME)?.id || 0;
      }
      if (taskId) await api(page, `/api/reminder/items/${taskId}`, 'DELETE');
      if (listId) await api(page, `/api/reminder/lists/${listId}`, 'DELETE');
    }
  }, { width: 1440, height: 1000 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('出错:', err?.message || err); process.exit(1); });
