/**
 * 养车录紧凑布局（用户 2026-12-26：「太浪费空间了…每个类型一个卡片，上面汽车做成小卡片…多辆汽车一字排开」）。
 *
 * 钉住：
 *   1. 顶部车辆做成小卡片，多辆车排在同一行；
 *   2. 记录按类型合并：每个类型一张卡片，卡片内可以有多条记录；
 *   3. 类型卡片按固定顺序排列，并显示条数与合计；
 *   4. 手机宽度下不横向溢出，车辆仍保持一行。
 *
 * 只建自检记录，结尾删除；不改任何配置。
 * 用法：APP_URL=http://127.0.0.1:8950 node verify-223.js
 */
const path = require('path');
const { withTab, sleep, waitFor } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const VEHICLE_A = `布局自检A-${STAMP}`;
const VEHICLE_B = `布局自检B-${STAMP}`;
const TITLES = {
  maintenanceA1: `保养A1-${STAMP}`,
  maintenanceA2: `保养A2-${STAMP}`,
  repairA: `维修A-${STAMP}`,
  decorationB: `装饰B-${STAMP}`,
  repairB: `维修B-${STAMP}`,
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
  try { json = JSON.parse(text); } catch { /* 非 JSON */ }
  return { status: res.status, body: json, text };
}, { base: BASE, p, method, body });
const textOf = (page, selector) => page.$eval(selector, (el) => (el.textContent || '').trim()).catch(() => '');

(async () => {
  console.log(`目标：${BASE}`);
  let ids = [];
  await withTab(async (page) => {
    await login(page, BASE);
    await page.setViewport({ width: 1440, height: 900 });
    try {
      const rows = [
        { vehicle: VEHICLE_A, category: 'maintenance', title: TITLES.maintenanceA1, date: '2026-12-20', mileage: 10000, cost_cents: 10000 },
        { vehicle: VEHICLE_A, category: 'maintenance', title: TITLES.maintenanceA2, date: '2026-12-18', mileage: 15000, cost_cents: 20000 },
        { vehicle: VEHICLE_A, category: 'repair', title: TITLES.repairA, date: '2026-12-17', mileage: 16000, cost_cents: 30000 },
        { vehicle: VEHICLE_B, category: 'decoration', title: TITLES.decorationB, date: '2026-12-16', mileage: 5000, cost_cents: 5000 },
        { vehicle: VEHICLE_B, category: 'repair', title: TITLES.repairB, date: '2026-12-15', mileage: 6000, cost_cents: 7000 },
      ];
      for (const row of rows) {
        const res = await api(page, '/api/carlog/records', 'POST', { ...row, parts: '', shop: '', note: '' });
        if (res.body?.data?.id) ids.push(res.body.data.id);
      }
      check('造好两辆车、5 条记录（保养 2/维修 2/装饰 1）', ids.length === 5, JSON.stringify(ids));

      await page.goto(BASE + '/admin/carlog', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitFor(page, () => !!document.querySelector('[data-carlog-type-card]'), { timeout: 15000 });
      await sleep(900);

      const cards = await page.$$eval('[data-carlog-type-card]', (els) => els.map((el) => {
        const category = el.getAttribute('data-carlog-type-card');
        return {
          category,
          count: el.querySelectorAll('[data-carlog-record]').length,
          total: (el.querySelector(`[data-carlog-type-total="${category}"]`)?.textContent || '').trim(),
          text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
        };
      }));
      check('记录按类型合并成 3 张卡片，顺序为保养、维修、装饰',
        cards.map((card) => card.category).join(',') === 'maintenance,repair,decoration',
        JSON.stringify(cards.map((card) => card.category)));
      check('同类型的多条记录合并到一张卡片（保养 2 条，维修跨两车 2 条，装饰 1 条）',
        cards.find((card) => card.category === 'maintenance')?.count === 2
          && cards.find((card) => card.category === 'repair')?.count === 2
          && cards.find((card) => card.category === 'decoration')?.count === 1
          && cards.find((card) => card.category === 'maintenance')?.text.includes(TITLES.maintenanceA1)
          && cards.find((card) => card.category === 'maintenance')?.text.includes(TITLES.maintenanceA2)
          && cards.find((card) => card.category === 'repair')?.text.includes(TITLES.repairA)
          && cards.find((card) => card.category === 'repair')?.text.includes(TITLES.repairB),
        JSON.stringify(cards));
      check('每张类型卡片显示条数与合计（保养 ¥300、维修 ¥370、装饰 ¥50）',
        cards.find((card) => card.category === 'maintenance')?.total === '¥300.00'
          && cards.find((card) => card.category === 'repair')?.total === '¥370.00'
          && cards.find((card) => card.category === 'decoration')?.total === '¥50.00',
        JSON.stringify(cards.map((card) => ({ category: card.category, total: card.total }))));
      check('总记录 5 笔，累计花费 ¥720', await textOf(page, '[data-carlog-filter-count]') === '共 5 笔'
        && await textOf(page, '[data-carlog-stat-value="total"]') === '¥720.00',
        `${await textOf(page, '[data-carlog-filter-count]')} / ${await textOf(page, '[data-carlog-stat-value="total"]')}`);

      const recordLayout = await page.$$eval('[data-carlog-type-card="maintenance"] [data-carlog-record]', (els) => els.map((el) => {
        const detail = el.querySelector('[data-carlog-detail-row]');
        return {
          height: Math.round(el.getBoundingClientRect().height),
          detailDisplay: detail ? getComputedStyle(detail).display : '',
        };
      }));
      check('保养卡片的 2 条记录改成紧凑内联（明细 flex，每条高度 ≤ 80px）',
        recordLayout.length === 2
          && recordLayout.every((row) => row.detailDisplay === 'flex' && row.height <= 80),
        JSON.stringify(recordLayout));

      const vehicleCards = await page.$$eval('[data-carlog-vehicle-switch]', (els) => els.map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          value: el.getAttribute('data-carlog-vehicle-switch'),
          top: Math.round(rect.top),
          height: Math.round(rect.height),
          text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
        };
      }));
      check('顶部车辆小卡片一行排开，含「全部车辆」和两辆车',
        vehicleCards.length === 3
          && new Set(vehicleCards.map((card) => card.top)).size === 1
          && Math.max(...vehicleCards.map((card) => card.height)) <= 56
          && vehicleCards.every((card) => card.text.includes('笔')),
        JSON.stringify(vehicleCards));
      await page.screenshot({ path: path.join(__dirname, '..', 'tmp', 'carlog-compact-layout-desktop.png'), fullPage: true });

      await page.setViewport({ width: 390, height: 844 });
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
      await sleep(900);
      const mobile = await page.evaluate(() => {
        const cards = [...document.querySelectorAll('[data-carlog-vehicle-switch]')];
        const rects = cards.map((card) => card.getBoundingClientRect());
        return {
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          cards: cards.length,
          oneRow: new Set(rects.map((rect) => Math.round(rect.top))).size === 1,
          typeCards: document.querySelectorAll('[data-carlog-type-card]').length,
        };
      });
      check('手机宽度不横向溢出，车辆仍一行，类型卡片仍按类型合并',
        !mobile.overflow && mobile.cards === 3 && mobile.oneRow && mobile.typeCards === 3,
        JSON.stringify(mobile));
      await page.screenshot({ path: path.join(__dirname, '..', 'tmp', 'carlog-compact-layout-mobile.png'), fullPage: true });
    } finally {
      for (const id of ids) await api(page, `/api/carlog/records/${id}`, 'DELETE');
    }
  }, { width: 1440, height: 900 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('出错:', err?.message || err); process.exit(1); });
