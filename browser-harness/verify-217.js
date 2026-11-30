/**
 * 首页看板的时间段任务：结束时间与倒计时必须用 end_at，不能用开始/到期的 due_at。
 *
 * 用户 2026-11-30 截图：同一条「12/8 08:24 – 12/12 23:59」的时间段任务，
 * 首页看板写「结束 12月8日 08:24；剩余 7 天」，列表/日历/详情写「12/12 23:59；剩余 12 天」。
 * 钉住：首页看板的「结束」取 end_at，倒计时也按 end_at 算。
 *
 * 用法：APP_URL=http://127.0.0.1:5199 node verify-217.js
 */
const { withTab, sleep, waitFor } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const TITLE = `自检时间段显示-${Date.now()}`;

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  if (ok) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`); }
}

function pad(n) { return String(n).padStart(2, '0'); }
/** 本地 +08:00 的时间串；days 是相对今天的天数偏移。 */
function isoAt(days, hour, minute) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hour)}:${pad(minute)}:00+08:00`;
}

(async () => {
  const start = isoAt(3, 8, 24);
  const end = isoAt(7, 23, 59);
  const endDate = new Date(end);
  const endLabel = `${endDate.getMonth() + 1}月${endDate.getDate()}日`;

  await withTab(async (page, ctx) => {
    await login(page, BASE);

    const created = await page.evaluate(async ({ base, title, start, end }) => {
      const token = localStorage.getItem('reminders.token');
      const res = await fetch(base + '/api/reminder/items', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title, kind: 'task', due_at: start, start_at: start, end_at: end,
          repeat_rule: 'none', channels: ['inapp'],
        }),
      });
      return res.json().catch(() => null);
    }, { base: BASE, title: TITLE, start, end });
    const id = created?.data?.id;
    check('造一条 3 天后开始、7 天后结束的时间段任务', !!id, JSON.stringify(created).slice(0, 160));

    try {
      await page.goto(BASE + '/admin/home', { waitUntil: 'domcontentloaded' });
      await waitFor(page, (title) => [...document.querySelectorAll('[data-home-item]')]
        .some((el) => el.textContent.includes(title)), { timeout: 20000 });
      await sleep(600);

      const row = await page.evaluate((title) => {
        const el = [...document.querySelectorAll('[data-home-item]')]
          .find((node) => node.textContent.includes(title));
        if (!el) return null;
        return {
          due: el.querySelector('[data-home-due]')?.textContent?.trim() || '',
          remaining: el.querySelector('[data-home-remaining]')?.textContent?.trim() || '',
          created: el.querySelector('[data-home-created]')?.textContent?.trim() || '',
          text: el.textContent.replace(/\s+/g, ' ').trim(),
        };
      }, TITLE);
      check('首页看板能找到这条任务', !!row, JSON.stringify(row));

      if (row) {
        check('结束时间用 end_at（' + endLabel + ' 23:59）',
          row.due.includes(endLabel) && row.due.includes('23:59'), row.due);
        check('结束时间不是开始时间（不写成 08:24）', !row.due.includes('08:24'), row.due);
        const m = /剩余\s*(\d+)\s*天/.exec(row.remaining);
        const days = m ? Number(m[1]) : -1;
        check('倒计时按 end_at 算（≥ 5 天，不是开始时间的 ~3 天）', days >= 5, row.remaining);
        check('创建时间仍显示', row.created.startsWith('创建 '), row.created);
      }
    } finally {
      if (id) {
        await page.evaluate(async ({ base, id }) => {
          const token = localStorage.getItem('reminders.token');
          await fetch(`${base}/api/reminder/items/${id}`, {
            method: 'DELETE', headers: { Authorization: 'Bearer ' + token },
          });
        }, { base: BASE, id }).catch(() => {});
      }
    }

    const cleanup = await page.evaluate(async ({ base, title }) => {
      const token = localStorage.getItem('reminders.token');
      const res = await fetch(base + '/api/reminder/items?view=all&status=all', {
        headers: { Authorization: 'Bearer ' + token },
      });
      const body = await res.json().catch(() => null);
      const rows = Array.isArray(body?.data) ? body.data : (body?.data?.items || []);
      return rows.filter((r) => String(r.title || '').startsWith(title.split('-')[0])).length;
    }, { base: BASE, title: TITLE });
    check('自检任务已清理', cleanup === 0, `残留 ${cleanup} 条`);
    check('页面无本次改动引入的报错', ctx.errors.filter(
      (e) => !e.includes('404') && !e.includes('403') && !e.includes('manifest'),
    ).length === 0, ctx.errors.join(' | '));
  }, { width: 1440, height: 1000 });

  console.log(`\nverify-217: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
