/**
 * 手机版新建卡片精简（用户 2027-01-01：「优化一下手机页面 新建 卡片，要求精简」）。
 *
 * 保留全部功能，只压缩手机端排版：
 *   - 手机端（≤640px）芯片高度 26px、间距 3px、内边距 6px、卡片内边距 10px，
 *     390px / 360px 下 任务/记事/今天/明天/清单/更多 排成一行；
 *     清单名用 4 个字（生产默认清单是「工作安排」这种长度），再放一个长名清单
 *     把下拉撑到最宽 80px（生产就是多清单），验证 360px 下也不换行；
 *   - 320px 下不横向溢出（「更多」可自然换行）；
 *   - 手机端「更多」按钮隐藏图标（文字仍清晰）；
 *   - 桌面端保持原样：芯片高度 32px、卡片内边距 20px、「更多」图标仍显示。
 *
 * 会建一个 4 字临时清单来验证长清单名排版，结束后删掉。
 */
const fs = require('fs');
const path = require('path');
const { withTab, sleep, waitFor } = require('./harness');
const { login, APP, openQuickAdd } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const SHOTS = path.join(__dirname, 'shots');
const STAMP = Date.now();
// 4 个字，和生产默认清单「工作安排」等宽。
const TEMP_LIST = `自检${String(STAMP).slice(-2)}`;
// 长名清单只用来把下拉撑到最宽 80px，复现生产多清单场景。
const LONG_LIST = `超长清单名自检${String(STAMP).slice(-2)}`;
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

const measure = (page) => page.evaluate(() => {
  const card = document.querySelector('.quick-card');
  if (!card) return null;
  const chips = [...card.querySelectorAll('button.quick-chip, select.quick-chip')]
    .filter((el) => el.offsetParent !== null)
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        text: (el.textContent || '').trim().replace(/\s+/g, ' '),
        top: Math.round(r.top), left: Math.round(r.left), right: Math.round(r.right),
        width: Math.round(r.width), height: Math.round(r.height),
      };
    });
  const tops = [...new Set(chips.map((c) => c.top))];
  const more = [...card.querySelectorAll('button.quick-chip')]
    .find((b) => (b.textContent || '').trim() === '更多');
  const moreSvg = more?.querySelector('svg');
  const cs = getComputedStyle(card);
  const cardRect = card.getBoundingClientRect();
  const listSel = card.querySelector('select[aria-label="选择清单"]');
  const listOption = listSel && listSel.options[listSel.selectedIndex];
  return {
    texts: chips.map((c) => c.text),
    chipHeights: chips.map((c) => c.height),
    rows: tops.length,
    cardHeight: Math.round(cardRect.height),
    padding: parseFloat(cs.paddingTop),
    moreIconVisible: !!moreSvg && getComputedStyle(moreSvg).display !== 'none',
    listText: listOption ? (listOption.textContent || '').trim() : '',
    listWidth: listSel ? Math.round(listSel.getBoundingClientRect().width) : 0,
    overflow: chips.some((c) => c.right > Math.round(cardRect.right) + 1),
    pageOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  };
});

const openTodayQuickAdd = async (page) => {
  await page.goto(BASE + '/admin/home', { waitUntil: 'domcontentloaded', timeout: 30000 });
  await sleep(1200);
  await page.evaluate(() => document.querySelector('[data-tab-today]')?.click());
  await sleep(1200);
  const opened = await openQuickAdd(page);
  await sleep(600);
  return opened;
};

(async () => {
  if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });
  await withTab(async (page) => {
    // ---------- 1. 桌面端：保持原样 ----------
    await page.setViewport({ width: 1440, height: 900 });
    await login(page, BASE);
    await page.goto(BASE + '/admin', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitFor(page, () => !!document.querySelector('.quick-card'), { timeout: 20000 });
    await sleep(900);
    await openQuickAdd(page);
    await sleep(500);
    const desktop = await measure(page);
    check('桌面端：芯片高度仍是 32px、卡片内边距仍是 20px',
      desktop && desktop.chipHeights.every((h) => h === 32) && desktop.padding === 20,
      JSON.stringify({ chipHeights: desktop?.chipHeights, padding: desktop?.padding }));
    check('桌面端：「更多」按钮仍带图标（桌面样式未变）',
      desktop?.moreIconVisible === true, String(desktop?.moreIconVisible));

    // ---------- 2. 手机端 390px / 360px：主行排成一行 ----------
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    const created = await api(page, '/api/reminder/lists', 'POST', { name: TEMP_LIST, color: 'blue' });
    const tempListId = created.body?.data?.id ?? null;
    const createdLong = await api(page, '/api/reminder/lists', 'POST', { name: LONG_LIST, color: 'emerald' });
    const longListId = createdLong.body?.data?.id ?? null;
    check('已建 4 字与长名两个临时清单（4 字待选、长名把下拉撑到 80px）',
      !!tempListId && !!longListId,
      JSON.stringify({ tempListId, longListId, long: LONG_LIST, body: createdLong.body }).slice(0, 200));
    const opened = await openTodayQuickAdd(page);
    check('手机端：能打开新建卡片', opened === true);

    const originalListValue = await page.evaluate(() =>
      document.querySelector('.quick-card select[aria-label="选择清单"]')?.value || '');
    const picked = await page.evaluate((name) => {
      const sel = document.querySelector('.quick-card select[aria-label="选择清单"]');
      if (!sel) return { ok: false, reason: '没有清单下拉' };
      const opt = [...sel.options].find((o) => (o.textContent || '').trim() === name);
      if (!opt) {
        return { ok: false, reason: '下拉里没有临时清单', options: [...sel.options].map((o) => (o.textContent || '').trim()) };
      }
      sel.value = opt.value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true, value: sel.value };
    }, TEMP_LIST);
    await sleep(400);
    check('390px：能在新建卡片里选到 4 字临时清单', picked.ok === true, JSON.stringify(picked));

    const m390 = await measure(page);
    check('390px：任务/记事/今天/明天/清单/更多 六个控件都在',
      m390 && ['任务', '记事', '今天', '明天', '更多'].every((t) => m390.texts.includes(t)),
      JSON.stringify(m390?.texts));
    check('390px：主行六个控件排成一行',
      m390 && m390.rows === 1, JSON.stringify({ rows: m390?.rows, chipHeights: m390?.chipHeights }));
    check('390px：芯片高度压到 26px、卡片内边距 10px、卡片高度 ≤110px',
      m390 && m390.chipHeights.every((h) => h <= 26) && m390.padding === 10 && m390.cardHeight <= 110,
      JSON.stringify({ chipHeights: m390?.chipHeights, padding: m390?.padding, cardHeight: m390?.cardHeight }));
    check('390px：更多按钮隐藏图标（手机端更精简）',
      m390?.moreIconVisible === false, String(m390?.moreIconVisible));
    check('390px：无横向溢出', m390 && !m390.overflow && !m390.pageOverflow);
    check('390px：4 字清单名完整显示，不把主行挤换行',
      m390 && m390.listText === TEMP_LIST && m390.rows === 1,
      JSON.stringify({ listText: m390?.listText, listWidth: m390?.listWidth, rows: m390?.rows }));
    await page.screenshot({ path: path.join(SHOTS, 'quick-compact-390.png') });

    await page.setViewport({ width: 360, height: 844, isMobile: true, hasTouch: true });
    await sleep(600);
    const m360 = await measure(page);
    check('360px：多清单（下拉最宽 80px）下主行仍排成一行、无横向溢出',
      m360 && m360.rows === 1 && m360.listText === TEMP_LIST && m360.listWidth >= 79
        && m360.cardHeight <= 110 && !m360.overflow && !m360.pageOverflow,
      JSON.stringify({ rows: m360?.rows, listText: m360?.listText, listWidth: m360?.listWidth,
        cardHeight: m360?.cardHeight, overflow: m360?.overflow }));
    await page.screenshot({ path: path.join(SHOTS, 'quick-compact-360.png') });

    await page.setViewport({ width: 320, height: 844, isMobile: true, hasTouch: true });
    await sleep(600);
    const m320 = await measure(page);
    check('320px：允许「更多」自然换行，但六个控件都在且不横向溢出',
      m320 && m320.texts.length === 6 && !m320.overflow && !m320.pageOverflow,
      JSON.stringify({ texts: m320?.texts, rows: m320?.rows, overflow: m320?.overflow }));

    // ---------- 3. 收尾：恢复清单选择并删掉临时清单 ----------
    await page.evaluate((v) => {
      const sel = document.querySelector('.quick-card select[aria-label="选择清单"]');
      if (!sel || !v) return;
      sel.value = v;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }, originalListValue);
    await sleep(250);
    if (tempListId || longListId) {
      const removedList = tempListId ? await api(page, `/api/reminder/lists/${tempListId}`, 'DELETE') : { status: 0 };
      const removedLong = longListId ? await api(page, `/api/reminder/lists/${longListId}`, 'DELETE') : { status: 0 };
      check('临时清单已清理', removedList.status === 200 && removedLong.status === 200,
        JSON.stringify({ temp: removedList.status, long: removedLong.status }));
    }

    await page.setViewport({ width: 1440, height: 900 });
  });
  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((err) => {
  console.error('运行失败：', err?.message || err);
  process.exit(2);
});
