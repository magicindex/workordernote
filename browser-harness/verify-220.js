/**
 * 养车录：类型专属明细 + 保养里程提醒（用户 2026-12-21）
 *
 * 钉住：
 *   1. 多辆车「全部车辆」时，面板列出各车保养提醒；点车辆进入单车详情；
 *   2. 当前保养里程（最近一次保养记录的里程）+ 固定保养里程 = 下一次保养里程，
 *      同时显示当前里程与剩余 / 超期；默认固定保养 5,000 km，可按车辆修改并持久化；
 *   3. 保养、维修、保险等类型各自显示不同的明细字段和顺序，表单字段名也跟着类型变；
 *   4. 没有保养记录时给出「记一笔保养」入口；
 *   5. 手机宽度下不横向溢出。
 *
 * 收尾删除本次造的全部记录并还原固定保养里程配置。
 */
const path = require('path');
const { withTab, sleep, waitFor } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = String(Date.now());
const VEHICLE_A = `保养测试-${STAMP}`;
const VEHICLE_B = `保养备注-${STAMP}`;
const VEHICLE_C = `无保养-${STAMP}`;
const TITLE_MAINT = `A保养-${STAMP}`;
const TITLE_REPAIR = `A维修-${STAMP}`;
const TITLE_INSURANCE = `A保险-${STAMP}`;
const TITLE_B = `B保养-${STAMP}`;
const TITLE_C = `C维修-${STAMP}`;
const CONFIG_KEY = 'carlog_maintenance_intervals';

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

const clickSel = (page, selector) => page.evaluate((s) => document.querySelector(s)?.click(), selector);

const clickVehicleSwitch = (page, vehicle) => page.evaluate((value) => {
  const btn = [...document.querySelectorAll('[data-carlog-vehicle-switch]')]
    .find((el) => el.getAttribute('data-carlog-vehicle-switch') === value);
  btn?.click();
  return !!btn;
}, vehicle);

const textOf = (page, selector) => page.$eval(selector, (el) => (el.textContent || '').trim()).catch(() => '');

const waitSel = async (page, selector, timeout = 10000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.$(selector)) return true;
    await sleep(150);
  }
  return false;
};

const waitValue = async (page, selector, expected, timeout = 8000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.$eval(selector, (el) => el.value).catch(() => '') === expected) return true;
    await sleep(200);
  }
  return false;
};

const recordLabels = (page, id) => page.$$eval(
  `[data-carlog-record="${id}"] [data-carlog-detail-label]`,
  (els) => els.map((el) => (el.textContent || '').trim()),
);

const parseMap = (raw) => {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
};

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page) => {
    await login(page, BASE);
    const cfgBefore = (await api(page, '/api/configs')).body?.data || {};
    const originalFlag = cfgBefore.carlog_enabled ?? 'true';
    const originalIntervals = cfgBefore[CONFIG_KEY];
    await api(page, '/api/configs', 'PUT', { key: 'carlog_enabled', value: 'true' });

    let ids = {};
    try {
      const seeds = [
        {
          key: 'maint', vehicle: VEHICLE_A, category: 'maintenance', title: TITLE_MAINT,
          date: '2026-12-01', mileage: 10000, cost_cents: 36000,
          parts: '机油、机滤', shop: '4S 店', note: '保养明细',
        },
        {
          key: 'repair', vehicle: VEHICLE_A, category: 'repair', title: TITLE_REPAIR,
          date: '2026-12-10', mileage: 11000, cost_cents: 3500,
          parts: '刹车片', shop: '维修店', note: '维修明细',
        },
        {
          key: 'insurance', vehicle: VEHICLE_A, category: 'insurance', title: TITLE_INSURANCE,
          date: '2026-06-15', mileage: 96000, cost_cents: 95000,
          parts: '交强险、商业险', shop: '平安保险', note: '保单号 PA123456',
        },
        {
          key: 'b', vehicle: VEHICLE_B, category: 'maintenance', title: TITLE_B,
          date: '2026-12-18', mileage: 30000, cost_cents: 30000,
          parts: '机油', shop: '4S 店', note: '',
        },
        {
          key: 'c', vehicle: VEHICLE_C, category: 'repair', title: TITLE_C,
          date: '2026-12-11', mileage: 20000, cost_cents: 1000,
          parts: '补胎片', shop: '路边店', note: '',
        },
      ];
      for (const seed of seeds) {
        const body = { ...seed };
        delete body.key;
        const res = await api(page, '/api/carlog/records', 'POST', body);
        ids[seed.key] = res.body?.data?.id;
      }

      await page.goto(`${BASE}/admin/carlog`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitSel(page, '[data-carlog-page]', 10000);
      await waitSel(page, '[data-carlog-maintenance]', 10000);
      await sleep(700);

      check('多辆车默认「全部车辆」时显示各车保养提醒',
        await page.$eval('[data-carlog-maintenance]', (el) => el.getAttribute('data-carlog-maintenance-mode')).catch(() => '') === 'list'
          && (await page.$$('[data-carlog-maintenance-row]')).length >= 3,
        `mode=${await page.$eval('[data-carlog-maintenance]', (el) => el.getAttribute('data-carlog-maintenance-mode')).catch(() => '')}`);

      const rowA = await page.$eval(`[data-carlog-maintenance-row="${VEHICLE_A}"]`, (el) => el.textContent || '').catch(() => '');
      const rowB = await page.$eval(`[data-carlog-maintenance-row="${VEHICLE_B}"]`, (el) => el.textContent || '').catch(() => '');
      const rowC = await page.$eval(`[data-carlog-maintenance-row="${VEHICLE_C}"]`, (el) => ({
        text: el.textContent || '',
        hasBase: el.getAttribute('data-carlog-maintenance-row-has-base'),
      })).catch(() => null);
      check('A 车下一次保养 = 最近保养 10,000 + 默认 5,000 = 15,000',
        rowA.includes('15,000') && rowA.includes('10,000') && rowA.includes('5,000'), rowA);
      check('B 车下一次保养 = 30,000 + 默认 5,000 = 35,000',
        rowB.includes('35,000') && rowB.includes('30,000'), rowB);
      check('没有保养记录的 C 车显示无保养里程', rowC?.hasBase === 'false' && rowC.text.includes('还没有保养里程'), JSON.stringify(rowC));

      await clickSel(page, `[data-carlog-maintenance-row="${VEHICLE_A}"]`);
      check('点保养提醒里的车辆后进入该车详情',
        await waitFor(page, () => document.querySelector('[data-carlog-maintenance]')?.getAttribute('data-carlog-maintenance-mode') === 'detail', { timeout: 8000 }));
      await sleep(400);
      check('顶部车辆切换条切到 A 车',
        await page.evaluate((value) => [...document.querySelectorAll('[data-carlog-vehicle-switch]')]
          .find((el) => el.getAttribute('data-carlog-vehicle-switch') === value)
          ?.getAttribute('aria-pressed') === 'true', VEHICLE_A));
      check('A 车下一次保养里程显示 15,000 km',
        (await textOf(page, '[data-carlog-next-maintenance]')).includes('15,000'),
        await textOf(page, '[data-carlog-next-maintenance]'));
      const formula = (await textOf(page, '[data-carlog-maintenance-formula]')).replace(/\s+/g, ' ');
      check('保养公式列出当前保养 10,000 + 固定 5,000 = 下一次 15,000',
        formula.includes('10,000') && formula.includes('5,000') && formula.includes('15,000'), formula);
      check('当前里程 11,000、剩余 4,000 正确（不拿较旧的 96,000 当当前里程）',
        (await page.$eval('[data-carlog-maintenance]', (el) => (el.textContent || '').replace(/\s+/g, ' '))).includes('当前里程 11,000 km')
          && (await textOf(page, '[data-carlog-maintenance-status]')) === '还剩 4,000 km',
        await textOf(page, '[data-carlog-maintenance-status]'));
      check('默认固定保养里程输入框为 5000',
        await page.$eval('[data-carlog-maintenance-interval]', (el) => el.value).catch(() => '') === '5000');

      const maintLabels = await recordLabels(page, ids.maint);
      const repairLabels = await recordLabels(page, ids.repair);
      const insuranceLabels = await recordLabels(page, ids.insurance);
      check('保养记录用「保养里程 / 耗材 / 门店」表格',
        JSON.stringify(maintLabels) === JSON.stringify(['保养里程', '耗材', '门店']), JSON.stringify(maintLabels));
      check('维修记录用「维修里程 / 更换配件 / 维修门店」表格',
        JSON.stringify(repairLabels) === JSON.stringify(['维修里程', '更换配件', '维修门店']), JSON.stringify(repairLabels));
      check('保险记录用「保险公司 / 保单 / 投保里程」表格并改变字段顺序',
        JSON.stringify(insuranceLabels) === JSON.stringify(['保险公司', '保单 / 险种', '投保里程']), JSON.stringify(insuranceLabels));

      await clickSel(page, '[data-carlog-add]');
      check('记一笔表单能打开', await waitSel(page, '[data-carlog-form]', 8000));
      await clickSel(page, '[data-carlog-form-category="insurance"]');
      await sleep(200);
      check('选保险后表单字段名跟着变成保险公司 / 保单 / 投保里程',
        (await textOf(page, '[data-carlog-shop-label]')).includes('保险公司')
          && (await textOf(page, '[data-carlog-parts-label]')).includes('保单')
          && (await textOf(page, '[data-carlog-mileage-label]')).includes('投保')
          && (await textOf(page, '[data-carlog-note-label]')).includes('保障'));
      await clickSel(page, '[data-carlog-form-category="maintenance"]');
      await sleep(200);
      check('切回保养后表单字段名变回耗材 / 门店',
        (await textOf(page, '[data-carlog-parts-label]')).includes('耗材')
          && (await textOf(page, '[data-carlog-shop-label]')).includes('门店'));
      await page.evaluate(() => {
        const form = document.querySelector('[data-carlog-form]');
        const btn = [...(form?.querySelectorAll('button') || [])].find((b) => /取消/.test(b.textContent || ''));
        btn?.click();
      });
      await sleep(300);

      await setField(page, '[data-carlog-maintenance-interval]', '6000');
      let saved6000 = false;
      let cfg = {};
      for (let i = 0; i < 40; i++) {
        const res = await api(page, '/api/configs');
        cfg = res.body?.data || {};
        if (Number(parseMap(cfg[CONFIG_KEY])[VEHICLE_A]) === 6000) {
          saved6000 = true;
          break;
        }
        await sleep(200);
      }
      check('修改固定保养里程为 6000 后保存到个人配置', saved6000, JSON.stringify(parseMap(cfg[CONFIG_KEY])));
      check('固定保养里程改成 6000 后下一次保养变成 16,000',
        (await textOf(page, '[data-carlog-next-maintenance]')).includes('16,000'),
        await textOf(page, '[data-carlog-next-maintenance]'));

      await setField(page, '[data-carlog-maintenance-interval]', '0');
      await sleep(500);
      check('非法保养里程被拦下并恢复为 6000',
        await page.$eval('[data-carlog-maintenance-interval]', (el) => el.value).catch(() => '') === '6000'
          && Number(parseMap(cfg[CONFIG_KEY])[VEHICLE_A]) === 6000);

      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitSel(page, '[data-carlog-page]', 10000);
      await waitSel(page, `[data-carlog-maintenance-row="${VEHICLE_A}"]`, 10000);
      await clickSel(page, `[data-carlog-maintenance-row="${VEHICLE_A}"]`);
      await sleep(500);
      check('刷新后按车辆保存的 6000 仍在，下一次仍是 16,000',
        await waitValue(page, '[data-carlog-maintenance-interval]', '6000')
          && (await textOf(page, '[data-carlog-next-maintenance]')).includes('16,000'),
        `${await textOf(page, '[data-carlog-next-maintenance]')} / ${await page.$eval('[data-carlog-maintenance-interval]', (el) => el.value).catch(() => '')}`);

      await clickVehicleSwitch(page, VEHICLE_C);
      await sleep(400);
      check('切到没有保养记录的 C 车后出现「记一笔保养」入口',
        await waitFor(page, () => !!document.querySelector('[data-carlog-maintenance-add]'), { timeout: 8000 }));
      await clickSel(page, '[data-carlog-maintenance-add]');
      check('从保养提醒新建时直接带出保养类型和该车辆',
        await waitSel(page, '[data-carlog-form]', 8000)
          && await page.$eval('[data-carlog-form-category="maintenance"]', (el) => el.getAttribute('aria-checked')).catch(() => '') === 'true'
          && await page.$eval('[data-carlog-vehicle]', (el) => el.value).catch(() => '') === VEHICLE_C);
      await page.evaluate(() => {
        const form = document.querySelector('[data-carlog-form]');
        const btn = [...(form?.querySelectorAll('button') || [])].find((b) => /取消/.test(b.textContent || ''));
        btn?.click();
      });
      await sleep(300);

      await page.setViewport({ width: 390, height: 844 });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitSel(page, '[data-carlog-page]', 10000);
      await waitSel(page, '[data-carlog-maintenance]', 10000);
      await sleep(600);
      check('手机宽度下养车录不横向溢出',
        !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
      await page.screenshot({ path: path.join(__dirname, '..', 'tmp', 'carlog-maintenance-reminder-mobile.png'), fullPage: true });
    } finally {
      try {
        const rows = (await api(page, '/api/carlog/records')).body?.data || [];
        for (const row of rows) {
          if (String(row.title || '').includes(STAMP)) {
            await api(page, `/api/carlog/records/${row.id}`, 'DELETE');
          }
        }
        await api(page, '/api/configs', 'PUT', { key: 'carlog_enabled', value: originalFlag });
        await api(page, '/api/configs', 'PUT', {
          key: CONFIG_KEY,
          value: originalIntervals === undefined ? '{}' : originalIntervals,
        });
      } catch { /* 收尾失败不掩盖主流程结果 */ }
    }
  }, { width: 1440, height: 1000 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('出错:', err?.message || err);
  process.exit(1);
});
