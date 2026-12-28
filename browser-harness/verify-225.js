/**
 * 信用卡账单明细（用户 2026-12-29）：
 * 「累计消费」列改成「本期还款」，屏幕账单和打印账单都要同步改。
 *
 * 造一张卡 + 一笔刷卡 → 打开「账单」→ 读屏幕表格和打印表格的表头 → 删除卡片。
 */
const { withTab, sleep, waitFor } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const CARD = `账单列名自检-${STAMP}`;
const BANK = 'cmbchina';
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
const waitSel = async (page, selector, timeout = 12000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.$(selector)) return true;
    await sleep(200);
  }
  return false;
};

(async () => {
  console.log(`目标：${BASE}`);
  let cardId = null;
  let originalFeature = null;
  await withTab(async (page) => {
    await login(page, BASE);
    await page.setViewport({ width: 1440, height: 900 });
    try {
      const meta = ((await api(page, '/api/configs/user/meta')).body?.data || [])
        .find((c) => c.key === 'credit_card_enabled');
      originalFeature = meta?.value ?? 'true';
      if (originalFeature !== 'true') {
        await api(page, '/api/configs', 'PUT', { key: 'credit_card_enabled', value: 'true' });
        await sleep(2600);
      }
      const created = await api(page, '/api/reminder/cards', 'POST', {
        name: CARD, bank: BANK, statement_day: 5, due_day: 25, limit_cents: 1000000,
      });
      const card = created.body?.data || null;
      cardId = card?.id || null;
      check('造一张自检卡', !!cardId, JSON.stringify(created.body).slice(0, 240));
      if (!cardId) return;
      const charged = await api(page, `/api/reminder/cards/${cardId}/charges`, 'POST', {
        amount_cents: 12300, note: '列名自检刷卡',
      });
      check('给这张卡记一笔刷卡', charged.status === 200 && !!charged.body?.data?.id,
        JSON.stringify(charged.body).slice(0, 200));

      await page.goto(`${BASE}/admin/list/${card.list_id}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitSel(page, '[data-card-panel]', 15000);
      await sleep(500);
      await page.evaluate(() => document.querySelector('[data-card-bill]')?.click());
      check('账单弹窗打开', await waitSel(page, '[data-card-bill-table]', 15000));
      await sleep(500);

      const screenHeaders = await page.evaluate(() => [...document.querySelectorAll('[data-card-bill-table] thead th')]
        .map((th) => (th.textContent || '').trim()).filter(Boolean));
      const printHeaders = await page.evaluate(() => [...document.querySelectorAll('#print-root .print-bill table thead th')]
        .map((th) => (th.textContent || '').trim()).filter(Boolean));
      check('屏幕账单明细表头含「本期还款」、不再有「累计消费」',
        screenHeaders.includes('本期还款') && !screenHeaders.includes('累计消费'),
        JSON.stringify(screenHeaders));
      check('打印账单明细表头含「本期还款」、不再有「累计消费」',
        printHeaders.includes('本期还款') && !printHeaders.includes('累计消费'),
        JSON.stringify(printHeaders));
    } finally {
      if (cardId) await api(page, `/api/reminder/cards/${cardId}`, 'DELETE');
      if (originalFeature !== null && originalFeature !== 'true') {
        await api(page, '/api/configs', 'PUT', { key: 'credit_card_enabled', value: originalFeature });
      }
    }
  }, { width: 1440, height: 900 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('出错:', err?.message || err); process.exit(1); });
