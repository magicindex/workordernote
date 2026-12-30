/**
 * 系统清单栏目右键（用户 2026-12-30）：
 *   · 图标统一走通用图标库（含底部图标，后端白名单同步）；
 *   · 右键 / 长按系统栏目：更换图标、重命名；
 *   · 工作提醒仍用 work_reminder_icon，其它栏目用 system_list_icons；
 *   · 名称只改侧栏 / 手机清单显示（system_list_names）。
 */
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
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

async function metaValue(page, key) {
  const res = await api(page, '/api/configs/user/meta');
  const item = (res.body?.data || []).find((c) => c.key === key);
  return item ? { value: item.value, exists: true } : { value: '', exists: false };
}

async function ensureSystemOpen(page) {
  const visible = await page.evaluate(() => {
    const menu = document.querySelector('[data-nav-system-menu]');
    return !!menu && menu.offsetParent !== null;
  });
  if (!visible) {
    await page.evaluate(() => document.querySelector('[data-nav-system]')?.click());
    await sleep(300);
  }
}

async function rightClick(page, selector) {
  const el = await page.$(selector);
  if (!el) throw new Error('找不到右键目标: ' + selector);
  await page.evaluate((sel) => document.querySelector(sel)?.scrollIntoView({ block: 'center', behavior: 'auto' }), selector);
  await sleep(150);
  const box = await el.boundingBox();
  if (!box) throw new Error('目标不可见: ' + selector);
  await page.mouse.click(box.x + Math.min(box.width / 2, 60), box.y + Math.min(box.height / 2, 8), { button: 'right' });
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

async function setInput(page, selector, value) {
  await page.evaluate(({ selector, value }) => {
    const el = document.querySelector(selector);
    if (!el) throw new Error('找不到输入框: ' + selector);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }, { selector, value });
  await sleep(150);
}

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page, ctx) => {
    await login(page, BASE);
    await page.setViewport({ width: 1440, height: 1000 });

    const originalWorkIcon = (await metaValue(page, 'work_reminder_icon')).value || 'workplan';
    const originalIcons = (await metaValue(page, 'system_list_icons')).value || '{}';
    const originalNames = (await metaValue(page, 'system_list_names')).value || '{}';

    await page.goto(`${BASE}/admin/work`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(600);
    await ensureSystemOpen(page);

    const defaults = await page.evaluate(() => [...document.querySelectorAll('[data-nav-system-item]')].map((el) => ({
      key: el.getAttribute('data-nav-system-item'),
      iconKey: el.querySelector('[data-system-icon-key]')?.getAttribute('data-system-icon-key') || '',
      label: (el.querySelector('.flex-1')?.textContent || '').trim(),
    })));
    const expected = {
      timetable: 'timetable', carlog: 'car', work: originalWorkIcon,
      cards: 'card', notebook: 'notebook', ceremony: 'ceremony', nudges: 'bell',
    };
    check('系统栏目图标统一走通用图标库',
      defaults.length >= 4 && defaults.every((d) => expected[d.key] === d.iconKey),
      JSON.stringify(defaults));
    check('系统栏目默认可见',
      ['work', 'notebook', 'ceremony', 'nudges'].every((k) => defaults.some((d) => d.key === k)),
      JSON.stringify(defaults));

    // 工作提醒：右键 → 更换图标，弹窗必须是通用图标库（含底部图标）。
    await rightClick(page, '[data-nav-system-item="work"]');
    check('工作提醒右键菜单出现', await waitFor(page, () => !!document.querySelector('[role="menu"]'), 5000));
    const workMenu = await page.evaluate(() => [...document.querySelectorAll('[role="menuitem"]')].map((b) => (b.textContent || '').trim()));
    check('工作提醒右键菜单有更换图标 / 重命名',
      workMenu.includes('更换图标') && workMenu.includes('重命名'), JSON.stringify(workMenu));
    await clickMenuItem(page, '更换图标');
    check('系统图标选择弹窗打开', await waitFor(page, () => !!document.querySelector('[data-icon-option="workplan"]'), 8000));
    const picker = await page.evaluate(() => ({
      hasWorkplan: !!document.querySelector('[data-icon-option="workplan"]'),
      hasBell: !!document.querySelector('[data-icon-option="bell"]'),
      hasTimetable: !!document.querySelector('[data-icon-option="timetable"]'),
      hasHome: !!document.querySelector('[data-icon-option="home"]'),
      hasParty: !!document.querySelector('[data-icon-option="party"]'),
    }));
    check('工作提醒图标弹窗是完整通用图标库（含课程表/提醒/家庭/派对等底部图标）',
      picker.hasWorkplan && picker.hasBell && picker.hasTimetable && picker.hasHome && picker.hasParty,
      JSON.stringify(picker));
    await page.evaluate(() => document.querySelector('[data-icon-option="bell"]')?.click());
    await sleep(150);
    await page.evaluate(() => document.querySelector('[data-icon-confirm]')?.click());
    let workChanged = false;
    for (let i = 0; i < 40; i += 1) {
      await sleep(200);
      if ((await metaValue(page, 'work_reminder_icon')).value === 'bell') { workChanged = true; break; }
    }
    check('工作提醒可保存通用图标库底部图标 bell', workChanged);
    await waitFor(page, () => !document.querySelector('[data-icon-confirm]'), 5000);
    await sleep(200);
    await ensureSystemOpen(page);
    check('工作提醒侧栏图标同步为 bell',
      await page.evaluate(() => document.querySelector('[data-nav-system-item="work"] [data-system-icon-key]')?.getAttribute('data-system-icon-key') === 'bell'));
    check('工作提醒页面头图标同步为 bell',
      await page.evaluate(() => (document.querySelector('[data-page-icon] svg')?.innerHTML || '').includes('M15.5 8.5')));

    // 工作提醒：右键 → 重命名。
    await rightClick(page, '[data-nav-system-item="work"]');
    await clickMenuItem(page, '重命名');
    check('系统栏目重命名弹窗打开', await waitFor(page, () => !!document.querySelector('[data-system-rename-input]'), 8000));
    await setInput(page, '[data-system-rename-input]', '工作安排测试');
    await page.evaluate(() => document.querySelector('[data-system-rename-save]')?.click());
    let workRenamed = false;
    for (let i = 0; i < 40; i += 1) {
      await sleep(200);
      const names = (await metaValue(page, 'system_list_names')).value;
      if (names.includes('工作安排测试')) { workRenamed = true; break; }
    }
    check('工作提醒重命名落库', workRenamed);
    await ensureSystemOpen(page);
    check('工作提醒侧栏显示自定义名称',
      await page.evaluate(() => (document.querySelector('[data-nav-system-item="work"] .flex-1')?.textContent || '').trim() === '工作安排测试'));
    await waitFor(page, () => !document.querySelector('[data-system-rename-input]'), 5000);
    await sleep(250);

    // 另一个栏目：课程表换通用图标 + 重命名，验证共用图标库与 system_list_icons。
    await rightClick(page, '[data-nav-system-item="timetable"]');
    await clickMenuItem(page, '更换图标');
    await waitFor(page, () => !!document.querySelector('[data-icon-option="home"]'), 8000);
    await page.evaluate(() => document.querySelector('[data-icon-option="home"]')?.click());
    await sleep(150);
    await page.evaluate(() => document.querySelector('[data-icon-confirm]')?.click());
    let timetableIcon = false;
    for (let i = 0; i < 40; i += 1) {
      await sleep(200);
      if ((await metaValue(page, 'system_list_icons')).value.includes('"timetable":"home"')) { timetableIcon = true; break; }
    }
    check('其它系统栏目图标写入 system_list_icons', timetableIcon);
    await waitFor(page, () => !document.querySelector('[data-icon-confirm]'), 5000);
    await sleep(200);
    await ensureSystemOpen(page);
    check('课程表侧栏图标同步为 home',
      await page.evaluate(() => document.querySelector('[data-nav-system-item="timetable"] [data-system-icon-key]')?.getAttribute('data-system-icon-key') === 'home'));

    await rightClick(page, '[data-nav-system-item="timetable"]');
    await clickMenuItem(page, '重命名');
    await waitFor(page, () => !!document.querySelector('[data-system-rename-input]'), 8000);
    await setInput(page, '[data-system-rename-input]', '课表测试');
    await page.evaluate(() => document.querySelector('[data-system-rename-save]')?.click());
    let timetableName = false;
    for (let i = 0; i < 40; i += 1) {
      await sleep(200);
      if ((await metaValue(page, 'system_list_names')).value.includes('"timetable":"课表测试"')) { timetableName = true; break; }
    }
    check('课程表重命名落库', timetableName);
    await ensureSystemOpen(page);
    check('课程表侧栏显示自定义名称',
      await page.evaluate(() => (document.querySelector('[data-nav-system-item="timetable"] .flex-1')?.textContent || '').trim() === '课表测试'));
    await waitFor(page, () => !document.querySelector('[data-system-rename-input]'), 5000);
    await sleep(200);

    // 刷新后偏好仍在（bootstrap 已带 system_list_icons / system_list_names）。
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(800);
    await ensureSystemOpen(page);
    check('刷新后自定义名称与图标保留',
      await page.evaluate(() => {
        const work = document.querySelector('[data-nav-system-item="work"]');
        const timetable = document.querySelector('[data-nav-system-item="timetable"]');
        return (work?.querySelector('.flex-1')?.textContent || '').trim() === '工作安排测试'
          && work?.querySelector('[data-system-icon-key]')?.getAttribute('data-system-icon-key') === 'bell'
          && (timetable?.querySelector('.flex-1')?.textContent || '').trim() === '课表测试'
          && timetable?.querySelector('[data-system-icon-key]')?.getAttribute('data-system-icon-key') === 'home';
      }));

    // 清理：恢复原始配置。
    await api(page, '/api/configs', 'PUT', { key: 'work_reminder_icon', value: originalWorkIcon });
    await api(page, '/api/configs', 'PUT', { key: 'system_list_icons', value: originalIcons });
    await api(page, '/api/configs', 'PUT', { key: 'system_list_names', value: originalNames });
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(500);
    await ensureSystemOpen(page);
    check('恢复原始配置后侧栏回到默认',
      await page.evaluate(() => (document.querySelector('[data-nav-system-item="work"] .flex-1')?.textContent || '').trim() === '工作提醒'
        && (document.querySelector('[data-nav-system-item="timetable"] .flex-1')?.textContent || '').trim() === '课程表'));

    const unexpected = ctx.errors.filter((e) => !e.includes('status of 400 (Bad Request)'));
    check('没有意外页面错误', unexpected.length === 0, JSON.stringify(unexpected));
    console.log('页面错误:', ctx.errors);
  }, { width: 1440, height: 1000 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('出错:', err?.message || err); process.exit(1); });
