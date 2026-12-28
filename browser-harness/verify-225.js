/**
 * 信用卡账单明细（用户 2026-12-29）：
 *   「累计消费」列改成「本期还款」；每行只按「本期」刷卡累计，合计行取卡片上方
 *   「当前账单还款」金额（含手填银行账单金额），屏幕和打印都要同步。
 *
 * 造一张卡、一笔本期刷卡、一笔下次刷卡、手填本期账单 → 打开「账单」→ 核对单元格/合计 → 删除卡片。
 */
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const CARD = `账单列名自检-${STAMP}`;
const BANK = 'cmbchina';
const CURRENT_NOTE = '列名自检-本期';
const NEXT_NOTE = '列名自检-下次';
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
const tableRows = (page, selector) => page.$$eval(selector, (rows) => rows.map((tr) => [...tr.querySelectorAll('td')]
  .map((td) => (td.textContent || '').trim())));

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
      const day = new Date().getDate();
      const canMix = day > 1;
      // 账单日设成今天、还款日设成明天（月底则同一天），让今天仍落在本期；
      // 之后再改成昨天，今天已过账单日，新刷的就会归到下一期。
      const dueDay = day < 31 ? day + 1 : 31;
      const created = await api(page, '/api/reminder/cards', 'POST', {
        name: CARD, bank: BANK, statement_day: day, due_day: dueDay, limit_cents: 1000000,
      });
      const card = created.body?.data || null;
      cardId = card?.id || null;
      check('造一张自检卡', !!cardId, JSON.stringify(created.body).slice(0, 240));
      if (!cardId) return;

      const chargeA = await api(page, `/api/reminder/cards/${cardId}/charges`, 'POST', {
        amount_cents: 12300, note: CURRENT_NOTE,
      });
      check('记一笔本期刷卡（本期 123.00）', chargeA.status === 200 && chargeA.body?.data?.bucket === 'current',
        JSON.stringify(chargeA.body).slice(0, 220));
      if (canMix) {
        // 把账单日改成昨天：今天已过账单日，新刷的一笔归到下一期；上一笔仍是本期。
        const moved = await api(page, `/api/reminder/cards/${cardId}`, 'PATCH', {
          statement_day: day - 1, due_day: dueDay,
        });
        check('改账单日后仍能保存', moved.status === 200, JSON.stringify(moved.body).slice(0, 220));
      }
      const chargeB = await api(page, `/api/reminder/cards/${cardId}/charges`, 'POST', {
        amount_cents: 20000, note: NEXT_NOTE,
      });
      check('再记一笔刷卡（下次 200.00）',
        chargeB.status === 200 && chargeB.body?.data?.bucket === (canMix ? 'next' : 'current'),
        JSON.stringify(chargeB.body).slice(0, 220));

      const cards = (await api(page, '/api/reminder/cards')).body?.data || [];
      const currentCard = cards.find((c) => c.id === cardId);
      const period = currentCard?.current?.period || '';
      const statement = await api(page, `/api/reminder/cards/${cardId}/statements/${period}`, 'PUT', {
        amount_cents: 50000, minimum_cents: 0, note: '列名自检账单',
      });
      check('手填本期账单 500.00', statement.status === 200, JSON.stringify(statement.body).slice(0, 220));

      await page.goto(`${BASE}/admin/list/${card.list_id}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await waitSel(page, '[data-card-panel]', 15000);
      await sleep(500);
      await page.evaluate(() => document.querySelector('[data-card-bill]')?.click());
      check('账单弹窗打开', await waitSel(page, '[data-card-bill-table]', 15000));
      await sleep(500);

      const headers = await page.$$eval(`[data-card-bill-item="${cardId}"] [data-card-bill-table] thead th`, (els) => els
        .map((th) => (th.textContent || '').trim()).filter(Boolean));
      const summaryLabels = await page.$$eval(`[data-card-bill-item="${cardId}"] .grid-cols-2 > div`, (els) => els
        .map((div) => (div.querySelector('p')?.textContent || '').trim()).filter(Boolean));
      const screenRows = await tableRows(page, `[data-card-bill-item="${cardId}"] [data-card-bill-table] tbody tr`);
      const screenFoot = await tableRows(page, `[data-card-bill-item="${cardId}"] [data-card-bill-table] tfoot tr`);
      const printHeaders = await page.$$eval('#print-root .print-bill table thead th', (els) => els
        .map((th) => (th.textContent || '').trim()).filter(Boolean));
      const printSummaryLabels = await page.$$eval('#print-root .bill-print-stats span', (els) => els
        .map((span) => (span.textContent || '').trim()).filter(Boolean));
      const printRows = await page.$$eval('#print-root .bill-print-card', (sections) => {
        const out = [];
        for (const section of sections) {
          for (const tr of section.querySelectorAll('table tbody tr')) {
            out.push([...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim()));
          }
        }
        return out;
      });
      const printFoot = await page.$$eval('#print-root .bill-print-card table tfoot tr', (rows) => rows
        .map((tr) => [...tr.querySelectorAll('td')].map((td) => (td.textContent || '').trim())));
      const rowCurrent = screenRows.find((cells) => cells[1] === CURRENT_NOTE);
      const rowNext = screenRows.find((cells) => cells[1] === NEXT_NOTE);
      const printCurrent = printRows.find((cells) => cells[1] === CURRENT_NOTE);
      const printNext = printRows.find((cells) => cells[1] === NEXT_NOTE);

      check('屏幕账单明细表头含「本期还款」、不再有「累计消费」',
        headers.includes('本期还款') && !headers.includes('累计消费'), JSON.stringify(headers));
      check('打印账单明细表头含「本期还款」、不再有「累计消费」',
        printHeaders.includes('本期还款') && !printHeaders.includes('累计消费'), JSON.stringify(printHeaders));
      check('卡片汇总字段：本期刷卡账单额 / 下期刷卡账单额',
        summaryLabels.includes('本期刷卡账单额') && summaryLabels.includes('下期刷卡账单额')
          && !summaryLabels.includes('本期刷卡') && !summaryLabels.includes('下次刷卡'),
        JSON.stringify(summaryLabels));
      check('打印卡片汇总也改成：本期刷卡账单额 / 下期刷卡账单额',
        printSummaryLabels.includes('本期刷卡账单额') && printSummaryLabels.includes('下期刷卡账单额'),
        JSON.stringify(printSummaryLabels));
      check('每行按本期刷卡累计：本期 123.00；下次行不再增加（仍 123.00）',
        rowCurrent?.[4] === '¥123.00' && rowNext?.[4] === (canMix ? '¥123.00' : '¥323.00'),
        JSON.stringify({ rowCurrent, rowNext, canMix }));
      check('屏幕合计：消费 323.00；本期还款取卡片当前账单还款 500.00',
        screenFoot?.[0]?.[1] === '¥323.00' && screenFoot?.[0]?.[2] === '¥500.00',
        JSON.stringify(screenFoot));
      check('打印账单同样按本期累计，合计行取当前账单还款 500.00',
        printCurrent?.[4] === '¥123.00' && printNext?.[4] === (canMix ? '¥123.00' : '¥323.00')
          && printFoot?.[0]?.[2] === '¥500.00',
        JSON.stringify({ printCurrent, printNext, printFoot }));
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
