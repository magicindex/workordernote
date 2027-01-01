/**
 * 工作提醒卡片高度统一（用户 2026-12-31 截图）：
 *   「调整所有卡片与新建卡片高度一致，标题、备注溢出部分用...代替，鼠标放在文字上弹窗显示完整信息」。
 *
 * 检查：
 *   · 默认折叠的主任务卡片（有子任务/无子任务、长标题/长备注、已结束、带重复标签）与新建卡片等高；
 *   · 展开后的子任务卡片（短/长标题备注、重复提醒、等待下次循环）彼此等高；
 *   · 标题、备注都是单行省略（nowrap + hidden + ellipsis），超出部分显示省略号；
 *   · 标题、备注都有原生 title 提示，悬停可看完整文本。
 *
 * 全程只动本用例自己创建的任务，开始/结束都清理。
 */
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const PREFIX = `卡片排版自检-${STAMP}`;
const LONG_TITLE = `${PREFIX}-填报：年度广播电视技术系统例行检修计划-垦利分公司-特别长的主任务标题用于测试省略号`;
const LONG_NOTES = '第一行备注说明\nhttps://example.com/path/very-long-url?x=1&y=2\n第三行继续补充很长的内容，用来测试换行与省略号\n第四行关键信息\n第五行收尾';
const NEW_TITLE = `${PREFIX}-新建卡片`;
const SUB_SHORT = `${PREFIX}-子任务短标题`;
const SUB_LONG_TITLE = `${PREFIX}-子任务-${LONG_TITLE}`;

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

const waitFor = async (page, fn, timeout = 12000, arg = null) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (await page.evaluate(fn, arg)) return true;
    await sleep(200);
  }
  return false;
};

const setInput = (page, selector, value) => page.evaluate(({ selector, value }) => {
  const el = document.querySelector(selector);
  if (!el) return false;
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}, { selector, value });

const clickEl = (page, selector) => page.evaluate((selector) => {
  const el = document.querySelector(selector);
  if (!el) return false;
  el.click();
  return true;
}, selector);

/** 本地日期加 8 小时后的 YYYY-MM-DD（测试机与页面都在 Asia/Shanghai）。 */
const localDay = (d) => new Date(d.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page) => {
    await login(page, BASE);
    await page.setViewport({ width: 1440, height: 900 });

    const cleanup = async () => {
      const list = await api(page, '/api/reminder/work/tasks');
      for (const task of (list.body?.data?.tasks || [])) {
        if ((task.title || '').startsWith('卡片排版自检-')) {
          await api(page, `/api/reminder/work/tasks/${task.id}`, 'DELETE');
        }
      }
    };
    await cleanup();

    const now = new Date();
    const startAt = `${localDay(now)}T00:00:00+08:00`;
    const endAt = `${localDay(new Date(now.getTime() + 7 * 86400000))}T23:59:59+08:00`;
    const dueAt = `${localDay(new Date(now.getTime() + 86400000))}T12:00:00+08:00`;
    const dueAt2 = `${localDay(new Date(now.getTime() + 86400000))}T15:00:00+08:00`;

    const mk = async (payload) => {
      const res = await api(page, '/api/reminder/work/tasks', 'POST', { repeat_rule: 'none', ...payload });
      return res.body?.data || null;
    };

    // 一、有子任务的主任务：短标题（时间段未设置）与超长标题备注（时间段已设置、全部子任务完成 → 已结束）。
    const mainShort = await mk({ title: `${PREFIX}-短标题主任务`, notes: '' });
    const mainLong = await mk({ title: LONG_TITLE, notes: LONG_NOTES, start_at: startAt, end_at: endAt });
    // 二、单主任务：短 / 长，带重复与再次提醒；提醒信息行内容最长的情形。
    const soloShort = await mk({
      title: `${PREFIX}-单主任务短标题`, notes: '',
      due_at: dueAt, repeat_rule: 'daily', repeat_notify_minutes: 60,
    });
    const soloLong = await mk({
      title: LONG_TITLE, notes: LONG_NOTES,
      due_at: dueAt, repeat_rule: 'weekly', repeat_notify_minutes: 30,
    });
    check('造 4 个不同形态的主任务', !!(mainShort?.id && mainLong?.id && soloShort?.id && soloLong?.id),
      JSON.stringify({ mainShort: mainShort?.id, mainLong: mainLong?.id, soloShort: soloShort?.id, soloLong: soloLong?.id }));

    const childShort = await mk({ parent_id: mainShort.id, title: SUB_SHORT, notes: '', due_at: dueAt });
    const childLong = await mk({
      parent_id: mainLong.id, title: SUB_LONG_TITLE, notes: LONG_NOTES,
      due_at: dueAt, repeat_rule: 'daily', repeat_notify_minutes: 30,
    });
    const childDone = await mk({
      parent_id: mainLong.id, title: `${PREFIX}-子任务已完成`, notes: '', due_at: dueAt2,
    });
    check('造 3 个子任务（含重复提醒/长标题备注）', !!(childShort?.id && childLong?.id && childDone?.id),
      JSON.stringify({ childShort: childShort?.id, childLong: childLong?.id, childDone: childDone?.id }));

    // 让 mainLong 的全部子任务完成：主任务显示「已结束」，同时长重复子任务进入「等待下次循环」。
    if (childLong?.id) await api(page, `/api/reminder/work/tasks/${childLong.id}/progress`, 'POST', { progress: 100 });
    if (childDone?.id) await api(page, `/api/reminder/work/tasks/${childDone.id}/progress`, 'POST', { progress: 100 });

    // 三、真正通过页面「新建主任务」创建一张默认卡片，作为高度基准。
    await page.goto(`${BASE}/admin/work`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    check('工作提醒页面打开', await waitFor(page, () => !!document.querySelector('[data-work-page]'), 15000));
    await clickEl(page, '[data-work-add]');
    check('新建主任务弹窗打开', await waitFor(page, () => !!document.querySelector('[data-work-title-input]'), 8000));
    await setInput(page, '[data-work-title-input]', NEW_TITLE);
    await clickEl(page, '[data-work-save]');
    check('新建主任务保存成功', await waitFor(page, (title) => [...document.querySelectorAll('[data-work-task="main"] [data-work-title]')]
      .some((el) => (el.textContent || '').trim() === title), 12000, NEW_TITLE));
    const allAfterCreate = await api(page, '/api/reminder/work/tasks');
    const newCard = (allAfterCreate.body?.data?.tasks || []).find((t) => t.title === NEW_TITLE);
    check('找到新建卡片', !!newCard?.id, String(newCard?.id || 0));
    if (!newCard?.id) {
      await cleanup();
      return;
    }

    const ids = {
      mainShort: mainShort.id,
      mainLong: mainLong.id,
      soloShort: soloShort.id,
      soloLong: soloLong.id,
      newCard: newCard.id,
    };
    const mainIds = Object.values(ids);

    const measureMain = (width) => page.evaluate(async ({ base, width, ids, mainIds }) => {
      // 等布局与 Vue 渲染稳定。
      await new Promise((r) => setTimeout(r, 250));
      const cards = mainIds.map((id) => document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`));
      const heights = cards.map((el) => (el ? +el.getBoundingClientRect().height.toFixed(2) : -1));
      const newCard = document.querySelector(`[data-work-task="main"][data-work-id="${ids.newCard}"]`);
      const cardBy = (id) => document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`);
      const styleOf = (el) => {
        if (!el) return null;
        const s = getComputedStyle(el);
        return {
          whiteSpace: s.whiteSpace,
          overflow: s.overflow,
          textOverflow: s.textOverflow,
          title: el.getAttribute('title'),
          sw: el.scrollWidth,
          cw: el.clientWidth,
        };
      };
      const mainLong = cardBy(ids.mainLong);
      const soloLong = cardBy(ids.soloLong);
      const newEl = cardBy(ids.newCard);
      return {
        width,
        heights,
        min: Math.min(...heights),
        max: Math.max(...heights),
        newHeight: newCard ? +newCard.getBoundingClientRect().height.toFixed(2) : -1,
        ended: mainLong?.getAttribute('data-work-ended') === 'true',
        mainLong: {
          title: styleOf(mainLong?.querySelector('[data-work-title]')),
          notes: styleOf(mainLong?.querySelector('[data-work-notes]')),
        },
        soloLong: {
          title: styleOf(soloLong?.querySelector('[data-work-title]')),
          notes: styleOf(soloLong?.querySelector('[data-work-notes]')),
        },
        newCard: {
          title: styleOf(newEl?.querySelector('[data-work-title]')),
          height: newEl ? +newEl.getBoundingClientRect().height.toFixed(2) : -1,
        },
        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    }, { base: BASE, width, ids, mainIds });

    const isOneLineEllipsis = (s, full) => !!s
      && s.whiteSpace === 'nowrap'
      && s.overflow === 'hidden'
      && s.textOverflow === 'ellipsis'
      && s.title === full;
    const hasEllipsisOverflow = (s) => !!s && s.sw > s.cw;

    // 默认折叠态：主任务卡片应与新建卡片等高。
    for (const width of [1440, 1084]) {
      await page.setViewport({ width, height: 900 });
      await sleep(350);
      const m = await measureMain(width);
      check(`${width}px：5 张主任务卡片（含新建卡片）等高`,
        m.min > 0 && m.max - m.min <= 0.5 && Math.abs(m.newHeight - m.min) <= 0.5,
        JSON.stringify({ heights: m.heights, newHeight: m.newHeight, min: m.min, max: m.max }));
      check(`${width}px：已结束卡片处于默认折叠态`, m.ended === true, String(m.ended));
      check(`${width}px：主任务标题单行省略，title 提示为完整标题`,
        isOneLineEllipsis(m.mainLong.title, LONG_TITLE), JSON.stringify(m.mainLong.title));
      check(`${width}px：主任务备注单行省略，title 提示为完整备注`,
        isOneLineEllipsis(m.mainLong.notes, LONG_NOTES), JSON.stringify(m.mainLong.notes));
      check(`${width}px：长主任务标题/备注确实被省略号截断`,
        hasEllipsisOverflow(m.mainLong.title) && hasEllipsisOverflow(m.mainLong.notes),
        JSON.stringify({ title: m.mainLong.title, notes: m.mainLong.notes }));
      check(`${width}px：无子任务长标题/备注卡片同样单行省略`,
        isOneLineEllipsis(m.soloLong.title, LONG_TITLE) && isOneLineEllipsis(m.soloLong.notes, LONG_NOTES),
        JSON.stringify(m.soloLong));
      check(`${width}px：新建卡片标题悬停也带完整文本`,
        isOneLineEllipsis(m.newCard.title, NEW_TITLE), JSON.stringify(m.newCard));
      check(`${width}px：页面无横向溢出`, m.pageOverflow <= 1, String(m.pageOverflow));
    }

    // 展开有子任务的主任务，检查子任务卡片高度/省略/悬停信息。
    await page.setViewport({ width: 1084, height: 900 });
    await sleep(300);
    await page.evaluate((ids) => {
      for (const id of [ids.mainShort, ids.mainLong]) {
        document.querySelector(`[data-work-task="main"][data-work-id="${id}"] [data-work-collapse-toggle]`)?.click();
      }
    }, ids);
    await sleep(500);

    const sub = await page.evaluate((ids) => {
      // 只统计本用例创建的两个主任务下面的子任务；运营/生产数据里可能还有别的
      // 主任务（它们的子任务也在这个 DOM 里，但被 v-show 隐藏，高度是 0）。
      const cards = [ids.mainShort, ids.mainLong].flatMap((id) => [
        ...document.querySelectorAll(`[data-work-task="main"][data-work-id="${id}"] [data-work-task="subtask"]`),
      ]);
      const heights = cards.map((el) => +el.getBoundingClientRect().height.toFixed(2));
      const styleOf = (el) => {
        if (!el) return null;
        const s = getComputedStyle(el);
        return {
          whiteSpace: s.whiteSpace,
          overflow: s.overflow,
          textOverflow: s.textOverflow,
          title: el.getAttribute('title'),
          sw: el.scrollWidth,
          cw: el.clientWidth,
        };
      };
      const longCard = cards.find((el) => el.getAttribute('data-work-id') === String(ids.childLong));
      return {
        count: cards.length,
        heights,
        min: Math.min(...heights),
        max: Math.max(...heights),
        longTitle: styleOf(longCard?.querySelector('[data-work-title]')),
        longNotes: styleOf(longCard?.querySelector('[data-work-notes]')),
        waiting: !!longCard?.querySelector('[data-work-waiting-label]'),
        repeat: !!longCard?.querySelector('[data-work-repeat]'),
      };
    }, { ...ids, childLong: childLong.id });

    check('展开后出现 3 张子任务卡片', sub.count === 3, String(sub.count));
    check('子任务卡片高度彼此一致', sub.min > 0 && sub.max - sub.min <= 0.5,
      JSON.stringify({ heights: sub.heights, min: sub.min, max: sub.max }));
    check('子任务标题单行省略，title 提示为完整标题',
      isOneLineEllipsis(sub.longTitle, SUB_LONG_TITLE), JSON.stringify(sub.longTitle));
    check('子任务备注单行省略，title 提示为完整备注',
      isOneLineEllipsis(sub.longNotes, LONG_NOTES), JSON.stringify(sub.longNotes));
    check('子任务标题/备注确实被省略号截断',
      hasEllipsisOverflow(sub.longTitle) && hasEllipsisOverflow(sub.longNotes),
      JSON.stringify({ title: sub.longTitle, notes: sub.longNotes }));
    check('重复子任务仍显示重复与「等待下次循环」标签', sub.repeat && sub.waiting,
      JSON.stringify({ repeat: sub.repeat, waiting: sub.waiting }));

    await cleanup();
  }, { width: 1440, height: 900 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed === 0 ? 0 : 1);
})().catch((err) => {
  console.error('运行失败：', err?.message || err);
  process.exit(1);
});
