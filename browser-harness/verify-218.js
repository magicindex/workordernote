/**
 * 养车录固定页面（用户 2026-12-21）：
 *
 *   「增加固定页面：放在栏目-功能开关卡片中：养车录；内容是养车记录、维修记录、
 *     改装、保养、审车、保险、修车、装饰等，实现简单记账、车辆保养里程花费、耗材等记录。
 *     设计 UI 简单易用。」
 *
 * 钉住这几件事：
 *   1. 偏好设置「栏目 → 功能开关」里有「养车录」开关（默认开），开关能关能开；
 *   2. 关掉后侧栏入口隐藏、数据不丢；打开后系统清单出现入口、能点进页面；
 *   3. 页面能记一笔（类型 / 项目 / 日期 / 车辆 / 里程 / 花费 / 耗材 / 商家 / 备注），
 *      空项目会提示；保存后列表与接口一致；
 *   4. 顶部按车辆筛选，记录按类型合并成卡片（每个类型一张），累计花费、今年花费、最近里程、平均每次跟着车辆重算；
 *   5. 编辑、删除走应用内确认框，删除后接口与列表都消失；
 *   6. 手机宽度不横向溢出，右下角悬浮 + 打开记账表单，清单弹层里有「养车录」；
 *   7. 收尾删掉自检记录、还原开关。
 *
 * 用法：APP_URL=http://127.0.0.1:8940 node verify-218.js
 */
const path = require('path');
const fs = require('fs');
const { withTab, sleep, waitFor } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = String(Date.now());
const VEHICLE = `养车自检-${STAMP}`;
const OTHER_VEHICLE = `别的车-${STAMP}`;
const TITLE1 = `自检补胎-${STAMP}`;
const TITLE2 = `自检保养-${STAMP}`;
const TITLE3 = `自检装饰-${STAMP}`;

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
  return { status: res.status, body: data, text };
}, { base: BASE, p, method, body });

const clickSel = (page, selector) => page.evaluate((s) => {
  document.querySelector(s)?.click();
}, selector);

const clickVehicleSwitch = (page, vehicle) => page.evaluate((value) => {
  const btn = [...document.querySelectorAll('[data-carlog-vehicle-switch]')]
    .find((el) => el.getAttribute('data-carlog-vehicle-switch') === value);
  btn?.click();
  return !!btn;
}, vehicle);

const waitSel = async (page, selector, timeout = 10000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.$(selector)) return true;
    await sleep(150);
  }
  return false;
};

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

const textOf = (page, selector) => page.$eval(selector, (el) => (el.textContent || '').trim()).catch(() => '');

const listCarRecords = async (page) => {
  const res = await api(page, '/api/carlog/records');
  return res.body?.data || [];
};

async function dismissAlerts(page) {
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /知道了|稍后提醒/.test(x.textContent || ''));
    if (b && /知道了/.test(b.textContent || '')) b.click();
  }).catch(() => {});
  await sleep(300);
}

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page) => {
    await login(page, BASE);
    await dismissAlerts(page);

    const cfgBefore = (await api(page, '/api/configs')).body?.data || {};
    const originalFlag = cfgBefore.carlog_enabled ?? 'true';
    await api(page, '/api/configs', 'PUT', { key: 'carlog_enabled', value: 'true' });

    try {
      // ---------------- 1. 偏好设置 → 栏目 → 功能开关 ----------------
      await page.goto(`${BASE}/admin/settings`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitSel(page, '[data-settings-tab="modules"]', 10000);
      await clickSel(page, '[data-settings-tab="modules"]');
      check('「栏目」页能打开', await waitSel(page, '[data-settings-panel="config"]', 8000));
      check('功能开关卡片里有「养车录」', await waitSel(page, '[data-config-key="carlog_enabled"]', 8000)
        && (await textOf(page, '[data-config-key="carlog_enabled"]')).includes('养车录'));
      check('「养车录」开关默认是开', await page.$eval(
        '[data-config-key="carlog_enabled"] button[role="switch"]',
        (el) => el.getAttribute('aria-checked'),
      ).catch(() => '') === 'true');
      check('「系统栏目放在哪里」里也有养车录', (await page.$$('[data-system-placement-row="carlog"]')).length === 1);

      // 展开系统清单，点入口进页面。
      check('侧栏「系统清单」里有养车录入口', (await page.$$('[data-nav-carlog]')).length === 1);
      const navVisible = () => page.$eval('[data-nav-carlog]', (el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      }).catch(() => false);
      if (!(await navVisible())) {
        await clickSel(page, '[data-nav-system]');
        await sleep(300);
      }
      check('系统清单展开后能看到「养车录」', await navVisible());
      await clickSel(page, '[data-nav-carlog]');
      check('点入口进入 /admin/carlog', await waitFor(page, () => location.pathname === '/admin/carlog', { timeout: 8000 }));
      check('养车录页面能打开', await waitSel(page, '[data-carlog-page]', 8000));
      await sleep(500);

      // ---------------- 2. 记一笔（含空项目校验） ----------------
      await clickSel(page, '[data-carlog-add]');
      check('点「记一笔」弹出表单', await waitSel(page, '[data-carlog-form]', 8000));
      await clickSel(page, '[data-carlog-save]');
      check('空项目会被拦下并说明原因', await waitSel(page, '[data-carlog-form-error]', 3000)
        && (await textOf(page, '[data-carlog-form-error]')).includes('项目'));

      await clickSel(page, '[data-carlog-form-category="repair"]');
      check('表单能选类型（维修）', await page.$eval(
        '[data-carlog-form-category="repair"]',
        (el) => el.getAttribute('aria-checked'),
      ).catch(() => '') === 'true');
      await setField(page, '[data-carlog-title]', TITLE1);
      await setField(page, '[data-carlog-date]', '2026-12-10');
      await setField(page, '[data-carlog-vehicle]', VEHICLE);
      await setField(page, '[data-carlog-mileage]', '20000');
      await setField(page, '[data-carlog-cost]', '35');
      await setField(page, '[data-carlog-parts]', '补胎片');
      await setField(page, '[data-carlog-shop]', '路边维修店');
      await setField(page, '[data-carlog-note]', '左后轮慢撒气');
      await clickSel(page, '[data-carlog-save]');
      check('保存后表单关闭', await waitFor(page, () => !document.querySelector('[data-carlog-form]'), { timeout: 10000 }));
      await sleep(400);

      let rows = await listCarRecords(page);
      const uiCreated = rows.find((r) => r.title === TITLE1);
      check('保存的养车记录进接口，字段都对',
        !!uiCreated && uiCreated.vehicle === VEHICLE && uiCreated.category === 'repair'
          && uiCreated.date === '2026-12-10' && uiCreated.mileage === 20000
          && uiCreated.cost_cents === 3500 && uiCreated.parts === '补胎片'
          && uiCreated.shop === '路边维修店' && uiCreated.note === '左后轮慢撒气',
        JSON.stringify(uiCreated || {}).slice(0, 220));
      check('刚保存的记录马上出现在页面', (await page.$$(`[data-carlog-record="${uiCreated?.id}"]`)).length === 1);

      // 再通过接口补一条保养、一条另一辆车的装饰，用来验筛选、统计与跨车辆隔离。
      const second = await api(page, '/api/carlog/records', 'POST', {
        vehicle: VEHICLE, category: 'maintenance', title: TITLE2, date: '2026-12-15',
        mileage: 20500, cost_cents: 46600, parts: '机油 4L、机滤', shop: '4S 店',
      });
      const third = await api(page, '/api/carlog/records', 'POST', {
        vehicle: OTHER_VEHICLE, category: 'decoration', title: TITLE3, date: '2026-12-12',
        mileage: 8000, cost_cents: 1000,
      });
      check('接口能补造第二、第三条记录',
        second.body?.code === 0 && third.body?.code === 0,
        JSON.stringify({ second: second.body?.message, third: third.body?.message }));

      // ---------------- 3. 车辆 / 类型筛选 + 统计口径 ----------------
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitSel(page, '[data-carlog-page]', 10000);
      await sleep(700);
      await waitSel(page, '[data-carlog-vehicle-switcher]', 10000);
      await clickVehicleSwitch(page, VEHICLE);
      await sleep(400);
      check('按车辆筛选后只有这辆车的 2 条', (await page.$$('[data-carlog-record]')).length === 2
        && (await textOf(page, '[data-carlog-filter-count]')).includes('2 笔'));
      check('累计花费按当前筛选重算（35 + 466 = 501）', await textOf(page, '[data-carlog-stat-value="total"]') === '¥501.00',
        await textOf(page, '[data-carlog-stat-value="total"]'));
      check('今年花费与累计一致', await textOf(page, '[data-carlog-stat-value="year"]') === '¥501.00');
      check('最近里程取最新一条有里程的记录（20,500 km）', await textOf(page, '[data-carlog-stat-value="mileage"]') === '20,500 km',
        await textOf(page, '[data-carlog-stat-value="mileage"]'));
      check('平均每次 = 501 / 2 = 250.50', await textOf(page, '[data-carlog-stat-value="average"]') === '¥250.50');
      const typeCards = await page.$$eval('[data-carlog-type-card]', (els) => els.map((el) => ({
        category: el.getAttribute('data-carlog-type-card'),
        count: el.querySelectorAll('[data-carlog-record]').length,
        text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
      })));
      check('记录按类型合并成卡片（维修、保养各一张）',
        typeCards.length === 2
          && typeCards.find((card) => card.category === 'repair')?.count === 1
          && typeCards.find((card) => card.category === 'maintenance')?.count === 1
          && typeCards.find((card) => card.category === 'maintenance')?.text.includes('466'),
        JSON.stringify(typeCards));

      // ---------------- 4. 编辑 / 删除 ----------------
      const maintenanceId = second.body?.data?.id;
      await clickSel(page, `[data-carlog-edit="${maintenanceId}"]`);
      check('点编辑打开表单并带回原值', await waitSel(page, '[data-carlog-form]', 8000)
        && await page.$eval('[data-carlog-title]', (el) => el.value).catch(() => '') === TITLE2);
      await setField(page, '[data-carlog-title]', `${TITLE2}-已改`);
      await setField(page, '[data-carlog-cost]', '500');
      await clickSel(page, '[data-carlog-save]');
      check('编辑后表单关闭', await waitFor(page, () => !document.querySelector('[data-carlog-form]'), { timeout: 10000 }));
      await sleep(400);
      check('编辑后的记录与统计都更新（535）',
        await textOf(page, '[data-carlog-stat-value="total"]') === '¥535.00'
          && await textOf(page, '[data-carlog-type-total="maintenance"]') === '¥500.00'
          && (await page.$$eval('[data-carlog-record]', (els) => els.map((e) => e.textContent || '').join('\n'))).includes(`${TITLE2}-已改`));
      rows = await listCarRecords(page);
      const edited = rows.find((r) => r.id === maintenanceId);
      check('接口里的标题和花费也改了',
        edited?.title === `${TITLE2}-已改` && edited?.cost_cents === 50000,
        JSON.stringify(edited || {}).slice(0, 180));

      await clickSel(page, `[data-carlog-delete="${maintenanceId}"]`);
      await waitSel(page, '[role="dialog"]', 5000);
      check('删除前弹出应用内确认框', (await page.$$('[role="dialog"]')).length === 1);
      await page.evaluate(() => {
        const dialog = document.querySelector('[role="dialog"]');
        const btn = [...(dialog?.querySelectorAll('button') || [])].find((b) => /删除/.test(b.textContent || ''));
        btn?.click();
      });
      let recordGone = false;
      for (let i = 0; i < 40; i++) {
        if (!(await page.$(`[data-carlog-record="${maintenanceId}"]`))) {
          recordGone = true;
          break;
        }
        await sleep(250);
      }
      check('确认后记录从页面消失', recordGone);
      await sleep(400);
      rows = await listCarRecords(page);
      check('确认删除后接口里也不再有这条', !rows.some((r) => r.id === maintenanceId));
      check('删除后当前车辆还剩 1 条', (await page.$$('[data-carlog-record]')).length === 1);

      // ---------------- 5. 手机端 ----------------
      await page.setViewport({ width: 390, height: 844 });
      await page.goto(`${BASE}/admin/carlog`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitSel(page, '[data-carlog-page]', 10000);
      await sleep(700);
      check('手机宽度下页面不横向溢出', !(await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      )));
      const fab = await page.$eval('[data-mobile-fab]', (el) => ({
        action: el.getAttribute('data-mobile-fab-action'),
        visible: getComputedStyle(el).display !== 'none',
      })).catch(() => null);
      check('养车录手机悬浮 + 动作是「记一笔养车」', fab?.action === 'car' && fab?.visible === true,
        JSON.stringify(fab));
      await clickSel(page, '[data-mobile-fab]');
      check('点悬浮 + 直接打开记账表单', await waitSel(page, '[data-carlog-form]', 5000));
      await page.evaluate(() => {
        const form = document.querySelector('[data-carlog-form]');
        const btn = [...(form?.querySelectorAll('button') || [])].find((b) => /取消/.test(b.textContent || ''));
        btn?.click();
      });
      await sleep(300);

      await clickSel(page, '[data-tab-lists]');
      await waitSel(page, '[data-lists-sheet]', 5000);
      const hasSheetRow = await page.evaluate(() => [...document.querySelectorAll('[data-lists-sheet] [data-list-name]')]
        .some((el) => el.getAttribute('data-list-name') === '养车录'));
      check('手机「清单」弹层里有「养车录」', hasSheetRow);
      await clickSel(page, '[data-lists-sheet-close]');
      await sleep(300);

      // ---------------- 6. 功能开关关掉 → 入口隐藏、数据保留；再打开恢复 ----------------
      await page.setViewport({ width: 1440, height: 1000 });
      await page.goto(`${BASE}/admin/settings`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitSel(page, '[data-settings-tab="modules"]', 10000);
      await clickSel(page, '[data-settings-tab="modules"]');
      await waitSel(page, '[data-config-key="carlog_enabled"]', 8000);
      await clickSel(page, '[data-config-key="carlog_enabled"] button[role="switch"]');
      check('关掉养车录开关后，侧栏入口立刻消失', await waitFor(page,
        () => document.querySelectorAll('[data-nav-carlog]').length === 0, { timeout: 10000 }));
      rows = await listCarRecords(page);
      check('关掉开关不删数据', rows.some((r) => r.title === TITLE1));
      check('接口里的开关值变成 false',
        ((await api(page, '/api/configs')).body?.data?.carlog_enabled) === 'false');

      await clickSel(page, '[data-config-key="carlog_enabled"] button[role="switch"]');
      check('再打开开关，侧栏入口回来', await waitFor(page,
        () => document.querySelectorAll('[data-nav-carlog]').length === 1, { timeout: 10000 }));
      check('再打开后数据还在', (await listCarRecords(page)).some((r) => r.title === TITLE1));

      // 留一张页面截图，方便发布说明取材。
      await page.goto(`${BASE}/admin/carlog`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitSel(page, '[data-carlog-page]', 8000);
      await sleep(600);
      await waitSel(page, '[data-carlog-vehicle-switcher]', 8000);
      await clickVehicleSwitch(page, VEHICLE).catch(() => false);
      await sleep(500);
      const shotDir = path.join(__dirname, '..', 'tmp');
      fs.mkdirSync(shotDir, { recursive: true });
      await page.screenshot({ path: path.join(shotDir, 'carlog-desktop.png'), fullPage: true });
    } finally {
      // 收尾：删掉本次自检的所有记录（按唯一时间戳匹配），并还原开关。
      try {
        const records = await listCarRecords(page);
        for (const record of records) {
          if (String(record.title || '').includes(STAMP)) {
            await api(page, `/api/carlog/records/${record.id}`, 'DELETE');
          }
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
