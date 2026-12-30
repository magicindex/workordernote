/**
 * 工作提醒卡片结束态（用户 2026-12-30）：
 *   · 全部完成后卡片变灰、排到底部，结束组按提醒时间（下一次循环时间）远近排序；
 *   · 结束时仍可编辑（打开编辑框）；
 *   · 到达下一次循环时间后恢复颜色/活动状态。
 *
 * 全程用自己的任务，开始/结束都清理。
 */
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = Date.now();
const T = {
  near: `结束态自检-近-${STAMP}`,
  far: `结束态自检-远-${STAMP}`,
  wait: `结束态自检-等待循环-${STAMP}`,
  done: `结束态自检-已完成-${STAMP}`,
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
  await withTab(async (page, ctx) => {
    await login(page, BASE);
    await page.setViewport({ width: 1440, height: 900 });

    let list = await api(page, '/api/reminder/work/tasks');
    for (const task of (list.body?.data?.tasks || [])) {
      await api(page, `/api/reminder/work/tasks/${task.id}`, 'DELETE');
    }

    const now = Date.now();
    const create = (title, due, repeat = 'none') => api(page, '/api/reminder/work/tasks', 'POST', {
      title, due_at: new Date(due).toISOString(), repeat_rule: repeat,
    });
    const near = await create(T.near, now + 24 * 60 * 60 * 1000);
    const far = await create(T.far, now + 3 * 24 * 60 * 60 * 1000);
    const wait = await create(T.wait, now + 2 * 60 * 60 * 1000, 'daily');
    const done = await create(T.done, now - 24 * 60 * 60 * 1000);

    const ids = [near, far, wait, done].map((res) => res.body?.data?.id || 0);
    check('造四个主任务', ids.every(Boolean), JSON.stringify(ids));
    if (!ids.every(Boolean)) return;

    // wait 完成后进入「等待下一次循环」；done 是永久结束。
    const waitDone = await api(page, `/api/reminder/work/tasks/${ids[2]}/progress`, 'POST', { progress: 100 });
    const doneDone = await api(page, `/api/reminder/work/tasks/${ids[3]}/progress`, 'POST', { progress: 100 });
    check('完成等待循环卡与一次性卡',
      waitDone.status === 200 && doneDone.status === 200 && waitDone.body?.data?.waiting_next_cycle === true,
      JSON.stringify(waitDone.body).slice(0, 300));

    await page.goto(`${BASE}/admin/work`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    check('工作提醒页面打开', await waitFor(page, () => !!document.querySelector('[data-work-page]'), 15000));
    check('四个卡片出现', await waitFor(page, (idsIn) => idsIn.every((id) => !!document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`)), 12000, ids));

    const orderNow = await page.evaluate(() => [...document.querySelectorAll('[data-work-task="main"] [data-work-title]')]
      .map((el) => (el.textContent || '').trim()));
    check('未结束的按提醒时间近→远，结束的排到底部（等待循环在前、永久结束在后）',
      orderNow.join(',') === [T.near, T.far, T.wait, T.done].join(','),
      JSON.stringify(orderNow));

    const stateOf = (id) => page.evaluate((taskId) => {
      const card = document.querySelector(`[data-work-task="main"][data-work-id="${taskId}"]`);
      if (!card) return null;
      return {
        ended: card.getAttribute('data-work-ended'),
        waiting: card.getAttribute('data-work-waiting'),
        endedClass: card.classList.contains('work-main-ended'),
        label: card.querySelector('[data-work-ended-label]')?.textContent?.trim() || '',
        bg: getComputedStyle(card).backgroundColor,
      };
    }, id);
    const waitState = await stateOf(ids[2]);
    const doneState = await stateOf(ids[3]);
    const nearState = await stateOf(ids[0]);
    check('等待下一次循环的卡片是灰色结束状态并显示下次循环时间',
      !!waitState && waitState.ended === 'true' && waitState.waiting === 'true'
        && waitState.endedClass && waitState.label.includes('等待下次循环'),
      JSON.stringify(waitState));
    check('一次性卡片完成后是灰色「已结束」',
      !!doneState && doneState.ended === 'true' && doneState.waiting === 'false'
        && doneState.endedClass && doneState.label.includes('已结束'),
      JSON.stringify(doneState));
    check('未结束卡片不变灰', !!nearState && nearState.ended === 'false' && !nearState.endedClass,
      JSON.stringify(nearState));
    check('结束卡片与活动卡片背景色不同', !!waitState && !!nearState && waitState.bg !== nearState.bg,
      JSON.stringify({ ended: waitState?.bg, active: nearState?.bg }));

    // 灰色结束态依然可编辑：打开编辑框，标题输入框可用；进度在本轮结束后锁定并给出提示。
    await page.evaluate((taskId) => {
      document.querySelector(`[data-work-task="main"][data-work-id="${taskId}"] [data-work-edit]`)?.click();
    }, ids[2]);
    const editOpened = await waitFor(page, () => !!document.querySelector('[data-work-title-input]'), 8000);
    const editState = await page.evaluate(() => {
      const title = document.querySelector('[data-work-title-input]');
      const progress = document.querySelector('[data-work-progress-range]');
      const hint = document.querySelector('[data-work-waiting-hint]');
      return {
        opened: !!title,
        titleEditable: !!title && !title.disabled,
        progressDisabled: !!progress && progress.disabled,
        hint: hint?.textContent?.trim() || '',
      };
    });
    check('结束后的卡片依然能打开编辑框且标题可编辑',
      editOpened && editState.opened && editState.titleEditable, JSON.stringify(editState));
    check('等待下一次循环的子任务/主任务进度锁定并提示原因',
      editState.progressDisabled && editState.hint.includes('等待下次循环'), JSON.stringify(editState));
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '取消');
      btn?.click();
    });
    await sleep(300);

    // 模拟下一次循环的提醒时间到达：把等待卡的 due_at 拨到过去，刷新后应恢复活动/颜色。
    const tree = await api(page, '/api/reminder/work/tasks');
    const waitDto = (tree.body?.data?.tasks || []).find((t) => t.title === T.wait);
    const restored = await api(page, `/api/reminder/work/tasks/${waitDto.id}`, 'PATCH', {
      title: waitDto.title, notes: waitDto.notes,
      due_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
      repeat_rule: 'daily', repeat_notify_minutes: 0, version: waitDto.version,
    });
    check('下一次循环时间到达（模拟 due_at 到过去）后状态更新', restored.status === 200,
      JSON.stringify(restored.body).slice(0, 300));
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await waitFor(page, (idsIn) => idsIn.every((id) => !!document.querySelector(`[data-work-task="main"][data-work-id="${id}"]`)), 12000, ids);
    await sleep(300);
    const waitRestored = await stateOf(ids[2]);
    check('到达下一次循环时间后灰色结束态恢复为活动', !!waitRestored
      && waitRestored.ended === 'false' && waitRestored.waiting === 'false' && !waitRestored.endedClass,
      JSON.stringify(waitRestored));
    const orderRestored = await page.evaluate(() => [...document.querySelectorAll('[data-work-task="main"] [data-work-title]')]
      .map((el) => (el.textContent || '').trim()));
    check('恢复后的卡片按提醒时间重新排到活动区（到期的排最前）',
      orderRestored.join(',') === [T.wait, T.near, T.far, T.done].join(','),
      JSON.stringify(orderRestored));

    // 清理
    for (const id of ids) await api(page, `/api/reminder/work/tasks/${id}`, 'DELETE');
    const after = await api(page, '/api/reminder/work/tasks');
    check('自检数据已清理', (after.body?.data?.tasks || []).length === 0,
      JSON.stringify(after.body?.data?.tasks || []).slice(0, 300));

    console.log('页面错误:', ctx.errors);
  }, { width: 1440, height: 900 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('出错:', err?.message || err); process.exit(1); });
