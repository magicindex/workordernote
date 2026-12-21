/**
 * 仪式感卡片自动字色（用户 2026-12-21：「自动适配卡片文字颜色，根据背景颜色 自动调整
 * 字体颜色和标志颜色 以显示清晰为准」）。
 *
 * 钉住这几件事：
 *   1) 低透明度的背景图卡（图片 + 蒙板 + 透明度叠出暗底）自动用白字，旧版按
 *      「透明度 ≤55% 就用主题深字」会把字压在暗底上看不清；
 *   2) 不透明亮图（无蒙板）自动改用深字，旧版所有背景图卡一律白字；
 *   3) 没有背景图的浅色透明卡会跟着页面背景明暗换字色（暗页面 → 白字，亮页面 → 深字），
 *      页面背景变化时无需刷新；
 *   4) 图标、标题、倒计时用同一套自动字色；
 *   5) 年份 / 农历年 / 「还有」「天」不再在卡片透明度之上再叠一层透明度；
 *   6) 收尾删掉自检卡片。
 *
 * 页面背景只在当前标签页 html 上临时改 CSS 变量，不写服务端配置。
 *
 * 用法：APP_URL=http://127.0.0.1:8940 node verify-219.js
 */
const fs = require('fs');
const path = require('path');
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
const STAMP = String(Date.now());
const TILES = {
  travel: `自动字-透图-${STAMP}`,
  birthday: `自动字-生日图-${STAMP}`,
  bright: `自动字-亮图-${STAMP}`,
  lightFade: `自动字-浅透-${STAMP}`,
  darkFade: `自动字-深透-${STAMP}`,
};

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
  try { data = JSON.parse(text); } catch { /* 非 JSON 响应 */ }
  return { status: res.status, body: data, text };
}, { base: BASE, p, method, body });

const rgb = (color) => {
  const m = String(color || '').match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/)
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
};
const isWhite = (color) => {
  const c = rgb(color)
  return !!c && c[0] >= 248 && c[1] >= 248 && c[2] >= 248
};
const isDark = (color) => {
  const c = rgb(color)
  return !!c && c[0] + c[1] + c[2] < 420
};

/** 给当前标签页设置页面背景的 CSS 变量（和主题/偏好里的页面背景同一套变量）。 */
async function setPageBackground(page, start, end) {
  await page.evaluate(({ start, end }) => {
    const root = document.documentElement
    root.style.setProperty('--page-bg-start', start)
    root.style.setProperty('--page-bg-end', end)
    root.style.setProperty('--page-bg-tint', '0 0 0')
    root.style.setProperty('--page-bg-alpha', '0')
  }, { start, end })
  await sleep(800);
}

/** 读一张卡片的实际字色 / 图标色 / 倒计时色。 */
const readCard = (page, title) => page.evaluate((title) => {
  const card = [...document.querySelectorAll('[data-ceremony-card]')]
    .find((c) => (c.querySelector('[data-ceremony-title]')?.textContent || '').trim() === title)
  if (!card) return null
  const titleEl = card.querySelector('[data-ceremony-title]')
  const iconEl = card.querySelector('[data-ceremony-icon]')
  const heroEl = card.querySelector('[data-ceremony-countdown]')
  const yearEls = [...card.querySelectorAll('.ceremony-date-year')]
  const leadEl = card.querySelector('.ceremony-lead')
  const unitEl = card.querySelector('.ceremony-unit')
  return {
    cardInk: getComputedStyle(card).color,
    titleInk: titleEl ? getComputedStyle(titleEl).color : '',
    iconInk: iconEl ? getComputedStyle(iconEl).color : '',
    heroInk: heroEl ? getComputedStyle(heroEl).color : '',
    yearInks: yearEls.map((el) => getComputedStyle(el).color),
    yearOpacities: yearEls.map((el) => getComputedStyle(el).opacity),
    leadOpacity: leadEl ? getComputedStyle(leadEl).opacity : '',
    unitOpacity: unitEl ? getComputedStyle(unitEl).opacity : '',
  }
}, title);

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page) => {
    await login(page, BASE);
    const listsRes = await api(page, '/api/reminder/lists');
    const listsData = listsRes.body?.data
    const lists = Array.isArray(listsData) ? listsData : (listsData?.items || [])
    const ceremony = lists.find((l) => l.template === 'ceremony')
    check('找得到「人生要有仪式感」栏目', !!ceremony?.id, String(ceremony?.id || ''));
    if (!ceremony?.id) return

    const created = []
    try {
      const specs = [
        {
          key: 'travel', title: TILES.travel, accent: 'violet', background: 'preset:travel',
          bg_blur: 8, bg_mask: 50, bg_alpha: 50,
        },
        {
          key: 'birthday', title: TILES.birthday, accent: 'fuchsia', background: 'preset:birthday',
          bg_blur: 12, bg_mask: 75, bg_alpha: 50,
        },
        {
          key: 'bright', title: TILES.bright, accent: 'emerald', background: 'preset:spring',
          bg_mask: 100, bg_alpha: 100,
        },
        { key: 'lightFade', title: TILES.lightFade, accent: 'light-teal', bg_alpha: 45 },
        { key: 'darkFade', title: TILES.darkFade, accent: 'violet', bg_alpha: 50 },
      ]
      for (const spec of specs) {
        const res = await api(page, '/api/reminder/items', 'POST', {
          kind: 'task', list_id: ceremony.id, channel: undefined, channels: [],
          due_at: '2027-06-07T09:00:00+08:00', repeat_rule: 'yearly', calendar: 'solar',
          title: spec.title, accent: spec.accent, background: spec.background || '',
          bg_blur: spec.bg_blur || 0, bg_mask: spec.bg_mask ?? 45, bg_alpha: spec.bg_alpha ?? 100,
        })
        if (res.body?.code === 0 && res.body.data?.id) created.push(res.body.data.id)
      }
      check('造出 5 张自检卡片', created.length === specs.length, `${created.length}/${specs.length}`)

      await page.setViewport({ width: 1440, height: 1000 });
      await page.goto(`${BASE}/admin/list/${ceremony.id}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await sleep(2600);

      // ---------------- 1. 亮页面背景 ----------------
      await setPageBackground(page, '217 249 157', '167 243 208');
      const bright = {}
      for (const spec of specs) bright[spec.key] = await readCard(page, spec.title)

      check('低透明度背景图卡自动用白字（透图 / travel + 50% + 蒙板 50%）',
        !!bright.travel && isWhite(bright.travel.cardInk), JSON.stringify(bright.travel));
      check('低透明度背景图卡自动用白字（生日图 / birthday + 50% + 蒙板 75%）',
        !!bright.birthday && isWhite(bright.birthday.cardInk), JSON.stringify(bright.birthday));
      check('不透明亮图自动改深字（spring / 无蒙板）',
        !!bright.bright && isDark(bright.bright.cardInk), JSON.stringify(bright.bright));
      check('亮页面下浅色透明卡保持深字',
        !!bright.lightFade && isDark(bright.lightFade.cardInk), JSON.stringify(bright.lightFade));
      check('亮页面下深色透明卡用深字（50% 透出亮底）',
        !!bright.darkFade && isDark(bright.darkFade.cardInk), JSON.stringify(bright.darkFade));
      check('亮页面下每张卡的图标 / 标题 / 倒计时都用同一套字色',
        specs.every((spec) => {
          const s = bright[spec.key]
          return !!s && s.cardInk === s.titleInk && s.cardInk === s.iconInk && s.cardInk === s.heroInk
        }),
        JSON.stringify(bright));
      check('透明卡的年份 / 农历年用主字色且不再叠透明度（2027 不发白）',
        !!bright.lightFade && bright.lightFade.yearInks.length >= 1
          && bright.lightFade.yearInks.every((ink) => ink === bright.lightFade.cardInk)
          && bright.lightFade.yearOpacities.every((opacity) => Number(opacity) === 1),
        JSON.stringify({
          ink: bright.lightFade?.cardInk,
          years: bright.lightFade?.yearInks,
          opacities: bright.lightFade?.yearOpacities,
        }));
      check('透明卡的「还有 / 天」不再叠透明度',
        !!bright.lightFade && Number(bright.lightFade.leadOpacity) === 1
          && Number(bright.lightFade.unitOpacity) === 1,
        JSON.stringify({ lead: bright.lightFade?.leadOpacity, unit: bright.lightFade?.unitOpacity }));

      const shotDir = path.join(__dirname, '..', 'tmp');
      fs.mkdirSync(shotDir, { recursive: true });
      await page.screenshot({ path: path.join(shotDir, 'ceremony-auto-ink.png'), fullPage: true });

      // ---------------- 2. 暗页面背景 ----------------
      await setPageBackground(page, '11 15 26', '17 24 39');
      const dark = {}
      for (const spec of specs) dark[spec.key] = await readCard(page, spec.title)

      check('页面变暗后浅色透明卡无需刷新就改白字',
        !!dark.lightFade && isWhite(dark.lightFade.cardInk), JSON.stringify(dark.lightFade));
      check('页面变暗后深色透明卡改白字',
        !!dark.darkFade && isWhite(dark.darkFade.cardInk), JSON.stringify(dark.darkFade));
      check('背景图卡在暗页面仍用白字',
        !!dark.travel && isWhite(dark.travel.cardInk) && !!dark.birthday && isWhite(dark.birthday.cardInk),
        JSON.stringify({ travel: dark.travel, birthday: dark.birthday }));
      check('不透明亮图不受页面背景影响（仍是深字）',
        !!dark.bright && isDark(dark.bright.cardInk), JSON.stringify(dark.bright));
      check('暗页面下每张卡的图标 / 标题 / 倒计时都用同一套字色',
        specs.every((spec) => {
          const s = dark[spec.key]
          return !!s && s.cardInk === s.titleInk && s.cardInk === s.iconInk && s.cardInk === s.heroInk
        }),
        JSON.stringify(dark));
    } finally {
      for (const id of created) {
        await api(page, `/api/reminder/items/${id}`, 'DELETE').catch(() => {});
      }
    }
  }, { width: 1440, height: 1000 });

  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => {
  console.error('出错:', err?.message || err);
  process.exit(1);
});
