/**
 * 偏好设置 → 栏目 → 功能开关：把「垃圾箱自动清空」放到最下面
 * （用户 2027-01-01 截图：「调换一下位置 ，垃圾箱放最下面」）。
 *
 * 只检查展示顺序，不改配置、不造数据。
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
const waitFor = async (page, fn, timeout = 12000, arg = null) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.evaluate(fn, arg)) return true;
    await sleep(200);
  }
  return false;
};

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page) => {
    await page.setViewport({ width: 1440, height: 1000 });
    await login(page, BASE);
    await page.goto(`${BASE}/admin/settings`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    check('偏好设置页打开', await waitFor(page, () => !!document.querySelector('[data-settings-tab="modules"]'), 15000));
    await page.evaluate(() => document.querySelector('[data-settings-tab="modules"]')?.click());
    await sleep(500);
    check('功能开关列表加载', await waitFor(page,
      () => !!document.querySelector('[data-modules-two-cols] [data-config-key="trash_auto_clear_days"]'),
      8000));

    const rows = await page.evaluate(() => {
      const left = document.querySelector('[data-modules-two-cols]')?.children?.[0];
      if (!left) return [];
      return [...left.querySelectorAll('[data-config-key]')]
        .filter((el) => el.offsetParent !== null)
        .map((el) => ({
          key: el.getAttribute('data-config-key'),
          label: (el.querySelector('.text-sm.font-semibold')?.textContent || '').trim(),
        }));
    });
    const keys = rows.map((r) => r.key);
    check('功能开关列表打开并读到各项', keys.length >= 8, JSON.stringify(keys));
    check('垃圾箱自动清空在功能开关最下面',
      keys[keys.length - 1] === 'trash_auto_clear_days'
      && rows[rows.length - 1]?.label === '垃圾箱自动清空',
      JSON.stringify(rows.slice(-3)));
    check('工作提醒紧挨在垃圾箱上面',
      keys[keys.length - 2] === 'work_reminder_enabled'
      && rows[rows.length - 2]?.label === '工作提醒',
      JSON.stringify(rows.slice(-3)));
    check('其它功能开关都还在',
      ['credit_card_enabled', 'notebook_enabled', 'ceremony_enabled', 'timetable_enabled', 'carlog_enabled', 'nudge_enabled', 'work_reminder_enabled']
        .every((key) => keys.includes(key)),
      JSON.stringify(keys));
    check('垃圾箱行仍是输入框 + 保存按钮',
      await page.evaluate(() => {
        const row = document.querySelector('[data-config-key="trash_auto_clear_days"]');
        return !!row?.querySelector('input[type="number"]')
          && !!(row?.querySelector('button') && row.innerText.includes('保存'));
      }));
  }, { width: 1440, height: 1000 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((err) => {
  console.error('运行失败：', err?.message || err);
  process.exit(1);
});
