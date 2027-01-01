/**
 * 手机版新建（用户 2027-01-01）：
 *   手机端把「本周末 / 选择日期 / 不重复 / 重要」收进「更多」面板，
 *   主行只留 任务/记事、今天、明天、清单、更多；
 *   桌面端保持原样（四项仍在芯片行，「更多」里只有备注）。
 *
 * 只点界面，不新增/修改服务端数据（截图除外）。
 */
const fs = require('fs');
const path = require('path');
const { withTab, sleep, waitFor } = require('./harness');
const { login, APP, openQuickAdd } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const SHOTS = path.join(__dirname, 'shots');
let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  if (ok) { passed += 1; console.log(`  ✓ ${name}`); return; }
  failed += 1;
  console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`);
}

const clickMore = async (page) => {
  await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button.quick-chip')]
      .find((b) => (b.textContent || '').trim() === '更多');
    btn && btn.click();
  });
  await sleep(400);
};

(async () => {
  if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });
  await withTab(async (page) => {
    // ---------- 1. 桌面端：保持原样 ----------
    await page.setViewport({ width: 1440, height: 900 });
    await login(page, BASE);
    await page.goto(BASE + '/admin', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitFor(page, () => !!document.querySelector('.quick-card'), { timeout: 20000 });
    await sleep(1000);
    await openQuickAdd(page);
    await sleep(500);

    const desktop = await page.evaluate(() => {
      const card = document.querySelector('.quick-card');
      const visible = (el) => !!el && el.offsetParent !== null;
      const outside = (el) => !!el && !el.closest('[data-quick-panel]');
      const weekend = [...card.querySelectorAll('button.quick-chip')]
        .find((b) => (b.textContent || '').trim() === '本周末');
      const important = [...card.querySelectorAll('button.quick-chip')]
        .find((b) => /重要/.test(b.textContent || ''));
      return {
        weekend: visible(weekend) && outside(weekend),
        date: visible(card.querySelector('[data-quick-date]')) && outside(card.querySelector('[data-quick-date]')),
        repeat: visible(card.querySelector('[data-quick-repeat]')) && outside(card.querySelector('[data-quick-repeat]')),
        important: visible(important) && outside(important),
      };
    });
    check('桌面端：本周末 / 选择日期 / 不重复 / 重要 仍在主行',
      desktop.weekend && desktop.date && desktop.repeat && desktop.important, JSON.stringify(desktop));

    await clickMore(page);
    const desktopPanel = await page.evaluate(() => {
      const panel = document.querySelector('[data-quick-panel]');
      return {
        open: !!panel,
        hasMobileRow: !!panel?.querySelector('[data-quick-more-mobile]'),
        hasDate: !!panel?.querySelector('[data-quick-date]'),
        hasRepeat: !!panel?.querySelector('[data-quick-repeat]'),
        hasNotes: !!panel?.querySelector('textarea[data-quick-panel-notes]'),
      };
    });
    check('桌面端：「更多」面板仍只有备注（没有手机版那排控件）',
      desktopPanel.open && !desktopPanel.hasMobileRow && !desktopPanel.hasDate
        && !desktopPanel.hasRepeat && desktopPanel.hasNotes,
      JSON.stringify(desktopPanel));

    // ---------- 2. 手机端 390px：四项收进「更多」 ----------
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.goto(BASE + '/admin/home', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await sleep(1200);
    await page.evaluate(() => document.querySelector('[data-tab-today]')?.click());
    await sleep(1400);
    const opened = await openQuickAdd(page);
    await sleep(600);
    check('手机端：能打开新建卡片', opened === true);

    const mobileMain = await page.evaluate(() => {
      const card = document.querySelector('.quick-card');
      const texts = [...card.querySelectorAll('button.quick-chip, select.quick-chip')]
        .filter((el) => el.offsetParent !== null)
        .map((el) => (el.textContent || '').trim());
      return {
        texts,
        hasWeekend: texts.includes('本周末'),
        hasDate: !!card.querySelector('[data-quick-date]'),
        hasRepeat: !!card.querySelector('[data-quick-repeat]'),
        hasPriority: !!card.querySelector('[data-quick-priority]'),
        hasToday: texts.includes('今天'),
        hasTomorrow: texts.includes('明天'),
        hasMore: texts.includes('更多'),
      };
    });
    check('手机端：主行不再显示 本周末 / 选择日期 / 不重复 / 重要',
      !mobileMain.hasWeekend && !mobileMain.hasDate && !mobileMain.hasRepeat && !mobileMain.hasPriority,
      JSON.stringify(mobileMain));
    check('手机端：今天 / 明天 / 更多 仍在主行',
      mobileMain.hasToday && mobileMain.hasTomorrow && mobileMain.hasMore, JSON.stringify(mobileMain.texts));

    await clickMore(page);
    await waitFor(page, () => !!document.querySelector('[data-quick-panel]'), { timeout: 8000 });
    const mobilePanel = await page.evaluate(() => {
      const panel = document.querySelector('[data-quick-panel]');
      const row = panel?.querySelector('[data-quick-more-mobile]');
      const text = (panel?.textContent || '').replace(/\s+/g, ' ');
      const chips = [...(row?.querySelectorAll('button.quick-chip') || [])];
      const card = document.querySelector('.quick-card');
      const cardRect = card.getBoundingClientRect();
      const overflow = [...card.querySelectorAll('.quick-chip')]
        .filter((el) => el.offsetParent !== null)
        .some((el) => el.getBoundingClientRect().right > cardRect.right + 1);
      return {
        open: !!panel,
        hasRow: !!row,
        weekend: chips.some((b) => (b.textContent || '').trim() === '本周末'),
        date: !!row?.querySelector('[data-quick-date]'),
        repeat: !!row?.querySelector('[data-quick-repeat]'),
        priority: !!row?.querySelector('[data-quick-priority]'),
        text: {
          weekend: text.includes('本周末'),
          date: text.includes('选择日期'),
          repeat: text.includes('不重复'),
          important: text.includes('重要'),
        },
        notes: !!panel?.querySelector('textarea[data-quick-panel-notes]'),
        submit: !!panel?.querySelector('button.btn-primary'),
        overflow,
      };
    });
    check('手机端：点「更多」后四项都在面板里',
      mobilePanel.open && mobilePanel.hasRow && mobilePanel.weekend && mobilePanel.date
        && mobilePanel.repeat && mobilePanel.priority,
      JSON.stringify(mobilePanel));
    check('手机端：面板里能看到 本周末 / 选择日期 / 不重复 / 重要',
      mobilePanel.text.weekend && mobilePanel.text.date && mobilePanel.text.repeat && mobilePanel.text.important,
      JSON.stringify(mobilePanel.text));
    check('手机端：备注和底部「添加提醒」按钮仍在',
      mobilePanel.notes && mobilePanel.submit, JSON.stringify({ notes: mobilePanel.notes, submit: mobilePanel.submit }));
    check('手机端：面板展开后芯片不横向溢出', mobilePanel.overflow === false);

    // ---------- 3. 面板里的控件仍然可用 ----------
    await page.evaluate(() => {
      const row = document.querySelector('[data-quick-more-mobile]');
      const btn = [...row.querySelectorAll('button.quick-chip')]
        .find((b) => (b.textContent || '').trim() === '本周末');
      btn?.click();
    });
    await sleep(400);
    const afterWeekend = await page.evaluate(() => {
      const row = document.querySelector('[data-quick-more-mobile]');
      const btn = [...row.querySelectorAll('button.quick-chip')]
        .find((b) => (b.textContent || '').trim() === '本周末');
      return {
        active: btn?.classList.contains('active'),
        dateText: (row.querySelector('[data-quick-date]')?.textContent || '').trim(),
      };
    });
    check('手机端：点「本周末」能选中（日期芯片仍显示「选择日期」）',
      afterWeekend.active === true && afterWeekend.dateText === '选择日期', JSON.stringify(afterWeekend));

    await page.evaluate(() => {
      const sel = document.querySelector('[data-quick-more-mobile] [data-quick-repeat]');
      if (!sel) return;
      sel.value = 'weekly';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await sleep(300);
    const repeatValue = await page.evaluate(() =>
      document.querySelector('[data-quick-more-mobile] [data-quick-repeat]')?.value);
    check('手机端：面板里的重复下拉可用（选到每周）', repeatValue === 'weekly', String(repeatValue));

    await page.evaluate(() =>
      document.querySelector('[data-quick-more-mobile] [data-quick-priority]')?.click());
    await sleep(300);
    const priorityActive = await page.evaluate(() =>
      document.querySelector('[data-quick-more-mobile] [data-quick-priority]')?.classList.contains('active'));
    check('手机端：面板里的「重要」可切换', priorityActive === true, String(priorityActive));

    await page.evaluate(() =>
      document.querySelector('[data-quick-more-mobile] [data-quick-date]')?.click());
    const pickerOpen = await waitFor(page, () => !!document.querySelector('[data-picker-title]'), { timeout: 8000 });
    check('手机端：面板里的「选择日期」能打开日期选择器', pickerOpen === true);
    await page.screenshot({ path: path.join(SHOTS, 'quick-more-mobile-390.png') });

    await page.setViewport({ width: 1440, height: 900 });
  });
  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((err) => {
  console.error('运行失败：', err?.message || err);
  process.exit(2);
});
