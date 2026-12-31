/**
 * 卡片透明度只调「背景卡片」，银行卡片卡面保持实心。
 *
 * 用户 2026-12-31：「调整卡片透明度导致银行卡片也跟着透明，颜色变淡了；
 * 改成只改背景卡片透明度，银行卡片透明度不调整」。
 *
 * 检查：
 *   · 外层白色/深色背景卡片与「今天 / 账单已出」时间卡片仍跟随滑块；
 *   · 大卡面、头部缩略卡面在所有档位下都是实心渐变，颜色与文字色不被冲淡；
 *   · 深色主题下银行卡片卡面也不受透明度影响；
 *   · 需要改用户偏好的两处（背景卡片透明度、主题）都在 finally 里还原。
 */
const { withTab, sleep } = require('./harness');
const { login, APP } = require('./reminders-app');

const BASE = (process.env.APP_URL || APP).replace(/\/$/, '');
let passed = 0, failed = 0;
function check(name, ok, extra = '') {
  if (ok) { passed++; console.log(`  ✓ ${name}`); return; }
  failed++; console.log(`  ✗ ${name}${extra ? ' — ' + extra : ''}`);
}

const api = (page, path, method = 'GET', body = null) => page.evaluate(async ({ base, path, method, body }) => {
  const token = localStorage.getItem('reminders.token');
  const res = await fetch(base + path, {
    method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json().catch(() => null);
}, { base: BASE, path, method, body });

/** "rgba(250, 171, 21, 0.39)" / "rgb(255, 255, 255)" → [r,g,b,a] */
function parseColor(value) {
  const m = /rgba?\(([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\)/.exec(String(value || ''));
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
}

/** 卡面渐变第一段颜色 + 透明度。 */
function gradientStop(backgroundImage) {
  const m = /(rgba?\([^)]+\))/.exec(String(backgroundImage || ''));
  return m ? parseColor(m[1]) : null;
}

async function setTheme(page, mode) {
  await page.goto(BASE + '/admin/settings', { waitUntil: 'domcontentloaded' });
  await sleep(1800);
  const set = await page.evaluate((m) => {
    const row = [...document.querySelectorAll('div')].find((d) => {
      const code = d.querySelector(':scope > div > div > code');
      return code && code.textContent.trim() === 'theme_mode';
    });
    if (!row) return 'row-not-found';
    const select = row.querySelector('select');
    if (!select) return 'no-select';
    select.value = m;
    select.dispatchEvent(new Event('change', { bubbles: true }));
    return 'ok';
  }, mode);
  if (set !== 'ok') return set;
  await sleep(400);
  return page.evaluate(() => {
    const row = [...document.querySelectorAll('div')].find((d) => {
      const code = d.querySelector(':scope > div > div > code');
      return code && code.textContent.trim() === 'theme_mode';
    });
    const save = [...row.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === '保存');
    if (!save) return 'save-not-found';
    if (!save.disabled) save.click();
    return 'ok';
  });
}

/** 把透明度写成偏好，回到信用卡页读背景卡片、时间卡片、两种银行卡片卡面的实际样式。 */
async function stateAt(page, opacity) {
  await api(page, '/api/configs', 'PUT', { key: 'card_bg_opacity', value: String(opacity) });
  await page.goto(BASE + '/admin/list/13', { waitUntil: 'domcontentloaded' });
  await sleep(1900);
  return page.evaluate(() => {
    const strip = document.querySelector('[data-billing-strip]');
    const mini = document.querySelector('[data-billing-card]');
    const outer = document.querySelector('[data-card-item]');
    const face = document.querySelector('[data-card-face]');
    if (!strip || !mini || !outer || !face) return null;
    const cs = (el) => getComputedStyle(el);
    return {
      cssVar: cs(document.documentElement).getPropertyValue('--card-bg-opacity').trim(),
      stripBg: cs(strip).backgroundColor,
      outerBg: cs(outer).backgroundColor,
      miniGradient: cs(mini).backgroundImage,
      miniInk: cs(mini).color,
      faceGradient: cs(face).backgroundImage,
      faceInk: cs(face).color,
    };
  });
}

(async () => {
  console.log(`目标：${BASE}`);
  await withTab(async (page) => {
    await page.setViewport({ width: 1440, height: 1000 });
    await login(page, BASE);
    const before = (await api(page, '/api/configs')).data || {};
    const oldOpacity = before.card_bg_opacity !== undefined ? String(before.card_bg_opacity) : '90';
    const oldTheme = await page.evaluate(() => localStorage.getItem('reminder-theme-mode') || 'system');
    try {
      // ── 1. 100%：背景卡片、时间卡片、银行卡片卡面都实心 ──
      const full = await stateAt(page, 100);
      check('拿到信用卡页的背景卡片 / 时间卡片 / 两种银行卡片卡面', !!full, JSON.stringify(full));
      if (full) {
        const strip = parseColor(full.stripBg);
        const outer = parseColor(full.outerBg);
        const mini = gradientStop(full.miniGradient);
        const face = gradientStop(full.faceGradient);
        check('100%：时间卡片与背景卡片不透明', !!strip && strip[3] === 1 && !!outer && outer[3] === 1,
          `${full.stripBg} / ${full.outerBg}`);
        check('100%：银行大卡面与缩略卡面实心',
          !!mini && mini[3] === 1 && !!face && face[3] === 1,
          `${full.miniGradient} / ${full.faceGradient}`);
      }

      // ── 2. 39%：只让背景卡片半透明，银行卡片卡面纹丝不动 ──
      const soft = await stateAt(page, 39);
      if (full && soft) {
        const strip = parseColor(soft.stripBg);
        const outer = parseColor(soft.outerBg);
        const mini = gradientStop(soft.miniGradient);
        const face = gradientStop(soft.faceGradient);
        check('39%：时间卡片背景变成半透明', !!strip && Math.abs(strip[3] - 0.39) < 0.02, soft.stripBg);
        check('39%：外层背景卡片变成半透明', !!outer && Math.abs(outer[3] - 0.39) < 0.02, soft.outerBg);
        check('39%：银行大卡面保持实心（不跟透明度变淡）', !!face && face[3] === 1, soft.faceGradient);
        check('39%：头部缩略卡面保持实心', !!mini && mini[3] === 1, soft.miniGradient);
        check('39%：银行卡片渐变与 100% 完全一致',
          soft.faceGradient === full.faceGradient && soft.miniGradient === full.miniGradient,
          `${soft.faceGradient} / ${full.faceGradient}`);
        check('39%：银行卡片文字色与 100% 完全一致',
          soft.faceInk === full.faceInk && soft.miniInk === full.miniInk,
          `${soft.faceInk} / ${full.faceInk}`);
      }

      // ── 3. 最低档 20%：背景继续变透明，银行卡依旧是实心 ──
      const low = await stateAt(page, 20);
      if (full && low) {
        const strip = parseColor(low.stripBg);
        const outer = parseColor(low.outerBg);
        const mini = gradientStop(low.miniGradient);
        const face = gradientStop(low.faceGradient);
        check('20%：时间卡片背景降到 0.2', !!strip && Math.abs(strip[3] - 0.2) < 0.02, low.stripBg);
        check('20%：外层背景卡片降到 0.2', !!outer && Math.abs(outer[3] - 0.2) < 0.02, low.outerBg);
        check('20%：银行卡片大卡面仍实心', !!face && face[3] === 1, low.faceGradient);
        check('20%：银行卡片缩略卡面仍实心', !!mini && mini[3] === 1, low.miniGradient);
        check('20%：银行卡片渐变与文字色与 100% 完全一致',
          low.faceGradient === full.faceGradient && low.miniGradient === full.miniGradient
          && low.faceInk === full.faceInk && low.miniInk === full.miniInk,
          JSON.stringify({ low, full }));
      }

      // ── 4. 深色主题：背景卡片仍跟透明度，银行卡片卡面不受影响 ──
      await api(page, '/api/configs', 'PUT', { key: 'card_bg_opacity', value: '39' });
      const themeSet = await setTheme(page, 'dark');
      check('能切到深色主题', themeSet === 'ok', themeSet);
      await page.goto(BASE + '/admin/list/13', { waitUntil: 'domcontentloaded' });
      await sleep(1900);
      const dark = await page.evaluate(() => {
        const strip = document.querySelector('[data-billing-strip]');
        const outer = document.querySelector('[data-card-item]');
        const mini = document.querySelector('[data-billing-card]');
        const face = document.querySelector('[data-card-face]');
        return {
          isDark: document.documentElement.classList.contains('dark'),
          stripBg: strip ? getComputedStyle(strip).backgroundColor : '',
          outerBg: outer ? getComputedStyle(outer).backgroundColor : '',
          miniGradient: mini ? getComputedStyle(mini).backgroundImage : '',
          miniInk: mini ? getComputedStyle(mini).color : '',
          faceGradient: face ? getComputedStyle(face).backgroundImage : '',
          faceInk: face ? getComputedStyle(face).color : '',
        };
      });
      const darkStrip = parseColor(dark.stripBg);
      const darkOuter = parseColor(dark.outerBg);
      const darkMini = gradientStop(dark.miniGradient);
      const darkFace = gradientStop(dark.faceGradient);
      check('深色主题下背景卡片仍跟随 39% 透明度',
        !!darkStrip && Math.abs(darkStrip[3] - 0.39) < 0.02 && !!darkOuter && Math.abs(darkOuter[3] - 0.39) < 0.02,
        `${dark.stripBg} / ${dark.outerBg}`);
      check('深色主题下银行大/小卡面仍实心',
        !!darkFace && darkFace[3] === 1 && !!darkMini && darkMini[3] === 1,
        `${dark.faceGradient} / ${dark.miniGradient}`);
      if (full) {
        check('深色主题下银行卡片渐变与文字色与浅色 100% 一致',
          dark.faceGradient === full.faceGradient && dark.miniGradient === full.miniGradient
          && dark.faceInk === full.faceInk && dark.miniInk === full.miniInk,
          JSON.stringify({ dark, full }));
      }
    } finally {
      await api(page, '/api/configs', 'PUT', { key: 'card_bg_opacity', value: oldOpacity });
      if (oldTheme !== 'dark') { await setTheme(page, oldTheme); await sleep(400); }
      const restored = (await api(page, '/api/configs')).data || {};
      check('背景卡片透明度偏好已还原', String(restored.card_bg_opacity) === oldOpacity,
        `${restored.card_bg_opacity} / 原 ${oldOpacity}`);
    }
  }, { width: 1440, height: 1000 });
  console.log(`\n结果：${passed} 项通过，${failed} 项失败`);
  process.exit(failed ? 1 : 0);
})().catch((err) => { console.error('出错:', err?.message || err); process.exit(1); });
