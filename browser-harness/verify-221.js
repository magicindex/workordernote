/**
 * 养车录：车辆管理与多车切换（用户 2026-12-21）
 *
 * 钉住：
 *   1. 页头「车辆管理」可以添加车辆，添加后自动切到新车；
 *   2. 顶部车辆切换条可在多辆车之间切换，进入不同车辆后统计/记录跟着变；
 *   3. 车辆管理弹窗列出每辆车的记录数、累计花费、当前里程和下一次保养；
 *   4. 重命名会同步更新名下记录、车辆列表和顶部切换条；
 *   5. 有记录的车删除会被拦下并说明原因；空车辆可以删除；
 *   6. 重复添加同名车辆被拦下；
 *   7. 手机宽度下不横向溢出。
 */
const path = require('path');
const { withTab, sleep, waitFor } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = String(Date.now());
const VEHICLE_A = `管理A-${STAMP}`;
const VEHICLE_B = `管理B-${STAMP}`;
const VEHICLE_B2 = `管理B改-${STAMP}`;
const VEHICLE_C = `管理空-${STAMP}`;
const TITLE_A = `A记录-${STAMP}`;
const TITLE_B = `B记录-${STAMP}`;
const CONFIG_KEY = 'carlog_vehicles';

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
    return;
  }
  failed++;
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
  let data = null;
  try { data = JSON.parse(text); } catch { /* 非 JSON 响应按 null 处理 */ }
  return { status: res.status, body: data };
}, { base: BASE, p, method, body });

const setField = (page, selector, value) => page.evaluate(({ selector, value }) => {
  const el = document.querySelector(selector);
  if (!el) return false;
  const proto = el instanceof HTMLTextAreaElement
    ? HTMLTextAreaElement.prototype
    : el instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}, { selector, value });

const clickSel = (page, selector) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return false;
  el.click();
  return true;
}, selector);

const textOf = (page, selector) => page.$eval(selector, (el) => (el.textContent || '').trim()).catch(() => '');

const waitSel = async (page, selector, timeout = 10000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.$(selector)) return true;
    await sleep(150);
  }
  return false;
};

const waitGone = async (page, selector, timeout = 10000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (!(await page.$(selector))) return true;
    await sleep(150);
  }
  return false;
};

const vehicleList = async (page) => {
  const cfg = (await api(page, '/api/configs')).body?.data || {};
  try {
    const list = JSON.parse(cfg[CONFIG_KEY] || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

const waitVehicleList = async (page, predicate, timeout = 10000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (predicate(await vehicleList(page))) return true;
    await sleep(200);
  }
  return false;
};

const waitRecordVehicle = async (page, title, vehicle, timeout = 10000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const rows = (await api(page, '/api/carlog/records')).body?.data || [];
    const row = rows.find((item) => item.title === title);
    if (row?.vehicle === vehicle) return true;
    await sleep(200);
  }
  return false;
};

const clickVehicleSwitch = (page, vehicle) => page.evaluate((value) => {
  const btn = [...document.querySelectorAll('[data-carlog-vehicle-switch]')]
    .find((el) => el.getAttribute('data-carlog-vehicle-switch') === value);
  if (!btn) return false;
  btn.click();
  return true;
}, vehicle);

const switchIsActive = (page, vehicle) => page.evaluate((value) => [...document.querySelectorAll('[data-carlog-vehicle-switch]')]
  .find((el) => el.getAttribute('data-carlog-vehicle-switch') === value)
  ?.getAttribute('aria-pressed') === 'true', vehicle);

const openManager = async (page) => {
  await clickSel(page, '[data-carlog-manage-vehicles]');
  return waitSel(page, '[data-carlog-vehicle-manager]', 8000);
};

const addVehicleViaUI = async (page, name) => {
  await setField(page, '[data-carlog-vehicle-add-input]', name);
  await clickSel(page, '[data-carlog-vehicle-add-submit]');
  return waitGone(page, '[data-carlog-vehicle-manager]', 10000);
};

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page) => {
    await login(page, BASE);
    const cfgBefore = (await api(page, '/api/configs')).body?.data || {};
    const originalFlag = cfgBefore.carlog_enabled ?? 'true';
    await api(page, '/api/configs', 'PUT', { key: 'carlog_enabled', value: 'true' });

    try {
      await page.goto(`${BASE}/admin/carlog`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitSel(page, '[data-carlog-page]', 10000);
      await sleep(800);

      check('页头有车辆管理入口', await waitSel(page, '[data-carlog-manage-vehicles]', 8000));
      check('车辆管理弹窗能打开', await openManager(page));
      check('第一次添加 A 车成功后弹窗关闭', await addVehicleViaUI(page, VEHICLE_A));
      await sleep(500);
      check('再次打开车辆管理并添加 B 车', await openManager(page) && await addVehicleViaUI(page, VEHICLE_B));
      await sleep(500);
      check('添加后车辆列表里有 A、B',
        await waitVehicleList(page, (list) => list.includes(VEHICLE_A) && list.includes(VEHICLE_B)));

      const seedA = await api(page, '/api/carlog/records', 'POST', {
        vehicle: VEHICLE_A, category: 'maintenance', title: TITLE_A,
        date: '2026-12-01', mileage: 10000, cost_cents: 10000, parts: '机油', shop: '4S 店',
      });
      const seedB = await api(page, '/api/carlog/records', 'POST', {
        vehicle: VEHICLE_B, category: 'maintenance', title: TITLE_B,
        date: '2026-12-02', mileage: 20000, cost_cents: 20000, parts: '机油', shop: '4S 店',
      });
      check('A、B 记录都造好', seedA.body?.code === 0 && seedB.body?.code === 0);

      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitSel(page, '[data-carlog-page]', 10000);
      await waitSel(page, '[data-carlog-vehicle-switcher]', 10000);
      await sleep(500);
      const switchKeys = await page.$$eval('[data-carlog-vehicle-switch]', (els) =>
        els.map((el) => el.getAttribute('data-carlog-vehicle-switch')));
      check('顶部出现多车切换条，包含全部车辆和 A、B',
        switchKeys.includes('all') && switchKeys.includes(VEHICLE_A) && switchKeys.includes(VEHICLE_B),
        JSON.stringify(switchKeys));
      const cardRow = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('[data-carlog-vehicle-switch]')];
        const rects = cards.map((card) => card.getBoundingClientRect());
        return {
          count: cards.length,
          oneRow: new Set(rects.map((rect) => Math.round(rect.top))).size === 1,
          tallest: Math.max(0, ...rects.map((rect) => Math.round(rect.height))),
        };
      });
      check('多辆车的车辆卡片排成一行（小卡片，不换行）',
        cardRow.count >= 3 && cardRow.oneRow && cardRow.tallest <= 56, JSON.stringify(cardRow));

      await clickVehicleSwitch(page, VEHICLE_A);
      await sleep(400);
      check('切到 A 车：切换条高亮 A，累计花费只算 A 的 ¥100.00',
        await switchIsActive(page, VEHICLE_A)
          && (await textOf(page, '[data-carlog-stat-value="total"]')) === '¥100.00'
          && (await page.$$('[data-carlog-record]')).length === 1
          && (await page.$eval('[data-carlog-record]', (el) => el.textContent || '')).includes(TITLE_A));
      await clickVehicleSwitch(page, VEHICLE_B);
      await sleep(400);
      check('切到 B 车：累计花费只算 B 的 ¥200.00',
        await switchIsActive(page, VEHICLE_B)
          && (await textOf(page, '[data-carlog-stat-value="total"]')) === '¥200.00'
          && (await page.$$('[data-carlog-record]')).length === 1
          && (await page.$eval('[data-carlog-record]', (el) => el.textContent || '')).includes(TITLE_B));

      check('车辆管理里列出 A、B 两辆车', await openManager(page)
        && await waitSel(page, `[data-carlog-vehicle-row="${VEHICLE_A}"]`, 8000)
        && await waitSel(page, `[data-carlog-vehicle-row="${VEHICLE_B}"]`, 8000));
      const rowB = await textOf(page, `[data-carlog-vehicle-row="${VEHICLE_B}"]`);
      check('弹窗里的车辆概况含记录数、累计花费、当前里程与下一次保养',
        rowB.includes('1 条记录') && rowB.includes('¥200.00') && rowB.includes('20,000 km') && rowB.includes('25,000 km'), rowB);

      await clickSel(page, `[data-carlog-vehicle-row-rename="${VEHICLE_B}"]`);
      await waitSel(page, '[data-carlog-vehicle-rename-input]', 5000);
      await setField(page, '[data-carlog-vehicle-rename-input]', VEHICLE_B2);
      await clickSel(page, '[data-carlog-vehicle-rename-save]');
      check('重命名 B 后弹窗里出现新车名',
        await waitSel(page, `[data-carlog-vehicle-row="${VEHICLE_B2}"]`, 10000));
      check('B 的记录同步改成新名字', await waitRecordVehicle(page, TITLE_B, VEHICLE_B2));
      check('重命名后车辆列表里不再有旧名，改为 B2',
        await waitVehicleList(page, (list) => list.includes(VEHICLE_B2) && !list.includes(VEHICLE_B)));

      await clickSel(page, `[data-carlog-vehicle-row-delete="${VEHICLE_B2}"]`);
      await sleep(300);
      check('有记录的 B2 删除被拦下并说明原因',
        (await textOf(page, '[data-carlog-vehicle-manager-error]')).includes('1 条记录')
          && !(await page.$('[role="dialog"]')));

      await setField(page, '[data-carlog-vehicle-add-input]', VEHICLE_C);
      await clickSel(page, '[data-carlog-vehicle-add-submit]');
      check('添加空车辆 C 后弹窗关闭', await waitGone(page, '[data-carlog-vehicle-manager]', 10000));
      await sleep(400);
      check('切到空车辆 C 时显示这辆车还没有记录',
        await waitSel(page, '[data-carlog-vehicle-empty]', 5000)
          && await switchIsActive(page, VEHICLE_C));

      check('打开车辆管理准备删除 C', await openManager(page)
        && await waitSel(page, `[data-carlog-vehicle-row="${VEHICLE_C}"]`, 8000));
      await clickSel(page, `[data-carlog-vehicle-row-delete="${VEHICLE_C}"]`);
      check('删除空车辆前先弹应用内确认框', await waitSel(page, '[role="dialog"]', 5000));
      await page.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"]');
        const btn = [...(dialog?.querySelectorAll('button') || [])].find((b) => /删除/.test(b.textContent || ''));
        btn?.click();
      });
      check('确认后空车辆 C 从列表消失',
        await waitVehicleList(page, (list) => !list.includes(VEHICLE_C))
          && await waitGone(page, `[data-carlog-vehicle-row="${VEHICLE_C}"]`, 8000));

      await setField(page, '[data-carlog-vehicle-add-input]', VEHICLE_A);
      await clickSel(page, '[data-carlog-vehicle-add-submit]');
      await sleep(300);
      check('重复添加同名车辆被拦下', (await textOf(page, '[data-carlog-vehicle-manager-error]')).includes('已存在同名车辆'));

      await clickSel(page, `[data-carlog-vehicle-row-switch="${VEHICLE_A}"]`);
      check('弹窗里点切换后关闭并切到 A 车',
        await waitGone(page, '[data-carlog-vehicle-manager]', 5000)
          && await switchIsActive(page, VEHICLE_A)
          && (await textOf(page, '[data-carlog-stat-value="total"]')) === '¥100.00');

      await page.setViewport({ width: 390, height: 844 });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitSel(page, '[data-carlog-page]', 10000);
      await waitSel(page, '[data-carlog-vehicle-switcher]', 10000);
      await sleep(500);
      check('手机宽度下车辆切换条不造成横向溢出',
        !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
      const mobileRow = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('[data-carlog-vehicle-switch]')];
        const rects = cards.map((card) => card.getBoundingClientRect());
        return {
          oneRow: new Set(rects.map((rect) => Math.round(rect.top))).size === 1,
        };
      });
      check('手机端多辆车仍保持一行（可横向滑动）', mobileRow.oneRow, JSON.stringify(mobileRow));
      await page.screenshot({ path: path.join(__dirname, '..', 'tmp', 'carlog-vehicle-switcher-mobile.png'), fullPage: true });
    } finally {
      try {
        const rows = (await api(page, '/api/carlog/records')).body?.data || [];
        for (const row of rows) {
          if (String(row.title || '').includes(STAMP)) {
            await api(page, `/api/carlog/records/${row.id}`, 'DELETE');
          }
        }
        for (const name of [VEHICLE_A, VEHICLE_B, VEHICLE_B2, VEHICLE_C]) {
          await api(page, '/api/carlog/vehicles/delete', 'POST', { name });
        }
        await api(page, '/api/configs', 'PUT', { key: 'carlog_enabled', value: originalFlag });
      } catch { /* 收尾失败不掩盖主流程结果 */ }
    }
  }, { width: 1440, height: 1000 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('出错:', err?.message || err);
  process.exit(1);
});
