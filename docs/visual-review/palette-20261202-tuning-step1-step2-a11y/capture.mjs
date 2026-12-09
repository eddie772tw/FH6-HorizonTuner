import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const repo = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const pwPath = process.env.FH6_PLAYWRIGHT_MODULE || [
  path.join(repo, 'frontend/node_modules/playwright-core/index.mjs'),
  path.join(repo, 'node_modules/playwright-core/index.mjs'),
].find((candidate) => existsSync(candidate));
if (!pwPath) throw new Error('Set FH6_PLAYWRIGHT_MODULE to playwright-core/index.mjs');
const { chromium } = await import(pathToFileURL(pwPath).href);

const out = path.join(repo, 'docs/visual-review/palette-20261202-tuning-step1-step2-a11y');
await fs.mkdir(out, { recursive: true });
const dicts = Object.fromEntries(await Promise.all(['en-us', 'zh-tw', 'ja-jp'].map(async (lang) => [
  lang,
  JSON.parse(await fs.readFile(path.join(repo, 'lang', `${lang}.json`), 'utf8')),
])));

const executablePath = process.env.FH6_CHROMIUM || (
  process.platform === 'win32'
    ? [
      'ms-playwright/chromium-1234/chrome-win64/chrome.exe',
      'ms-playwright/chromium-1223/chrome-win64/chrome.exe',
    ].map((rel) => path.join(process.env.LOCALAPPDATA || '', rel)).find((candidate) => existsSync(candidate))
    : '/usr/bin/chromium'
);

const rhinePalettes = {
  light: { primaryColor: '#080a08', secondaryColor: '#9b7247', accentColor: '#66645c' },
  dark: { primaryColor: '#e0e3dc', secondaryColor: '#c5a16b', accentColor: '#a6b0b1' },
};

const sampleChassis = {
  arb: { front: 26.4, rear: 29.8 },
  springs: { front: 142.5, rear: 128.0, heightF: 12.2, heightR: 12.8 },
  damping: { reboundF: 10.4, reboundR: 9.6, bumpF: 6.4, bumpR: 5.9 },
  diff: { accelF: 35, decelF: 10, accelR: 70, decelR: 25, centerRear: 65 },
};

const sampleAlignment = {
  pcF: 28.5, pcR: 28.0, targetPhot: 32.5, seasonBias: -0.5,
  camber: { front: -1.4, rear: -0.9 }, toe: { front: '0.0', rear: '-0.1' }, caster: 6.2, hwF: 98, hwR: 103,
};

const makeProfile = () => ({
  weight: 1350, weight_distribution: 54, drivetrain: 'AWD', induction: 'NA',
  maxHp: 520, maxTorque: 600, maxHpRpm: 7200, maxTorqueRpm: 4800, aeroEfficiency: 0.5, dyno_curve: {},
  adjustability: { gears: 6, gearbox: 'Full', suspension: 'Race', arb: 'Adjustable', aero: 'Fixed', brakes: 'Adjustable', diff: 'Adjustable' },
});

const cases = [
  { core: 'default', mode: 'light', language: 'en-us', width: 1280, height: 720, step1Goal: 'Road', step2Goal: 'Rally', step2Season: 'Winter', step2Drivetrain: 'AWD' },
  { core: 'default', mode: 'dark', language: 'zh-tw', width: 320, height: 800, step1Goal: 'Drift', step2Goal: 'Rally', step2Season: 'Winter', step2Drivetrain: 'AWD' },
  { core: 'swiss', mode: 'light', language: 'zh-tw', width: 1280, height: 720, step1Goal: 'Road', step2Goal: 'Road', step2Season: 'Summer', step2Drivetrain: 'AWD' },
  { core: 'swiss', mode: 'dark', language: 'ja-jp', width: 1280, height: 720, step1Goal: 'Drift', step2Goal: 'Rally', step2Season: 'Winter', step2Drivetrain: 'AWD' },
  { core: 'rhine-lab', mode: 'light', language: 'ja-jp', width: 1280, height: 720, step1Goal: 'Road', step2Goal: 'Drift', step2Season: 'Autumn', step2Drivetrain: 'RWD' },
  { core: 'rhine-lab', mode: 'dark', language: 'en-us', width: 1280, height: 720, step1Goal: 'Drift', step2Goal: 'Road', step2Season: 'Summer', step2Drivetrain: 'AWD' },
];

const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const results = [];

try {
  for (const item of cases) {
    const { core, mode, language, width, height, step1Goal, step2Goal, step2Season, step2Drivetrain } = item;
    const palette = core === 'rhine-lab'
      ? rhinePalettes[mode]
      : { primaryColor: '#00f0ff', secondaryColor: '#ff003c', accentColor: '#7000ff' };
    const theme = { halfmoonCore: core, mode, ...palette, customCSS: '' };
    const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });

    await context.addInitScript((tCfg) => {
      localStorage.setItem('themeSettings', JSON.stringify(tCfg));
      localStorage.setItem('fh6-data-out-guide/v1', 'skipped');
      localStorage.setItem('tuning-workflow-state', JSON.stringify({ schema: 'tuning-workflow/v3', step: 1 }));
    }, theme);

    const carProfile = makeProfile();
    await context.routeWebSocket('**/ws/**', () => {});
    await context.route('**/api/**', async (route) => {
      const p = new URL(route.request().url()).pathname;
      const method = route.request().method();
      let data = {};
      if (p === '/api/runtime') {
        data = { platform: 'windows', capabilities: { hudOverlay: false, audioSpectrum: false, systemMedia: false, localMotecLaunch: false }, telemetry: { port: 8000, listenAddresses: ['127.0.0.1'], error: null } };
      } else if (p === '/api/settings') {
        data = { language, theme, auto_check_updates: false, companion_enabled: false };
      } else if (p === '/api/languages') {
        data = Object.keys(dicts).map((code) => ({ code, name: code }));
      } else if (p.startsWith('/api/languages/')) {
        data = dicts[p.split('/').pop()];
      } else if (p === '/api/cars/database') {
        data = { '42': '2020 Nissan GT-R NISMO' };
      } else if (p === '/api/cars/with_params') {
        data = [{ id: '42', name: '2020 Nissan GT-R NISMO' }];
      } else if (p.startsWith('/api/car_params/')) {
        data = method === 'POST' ? JSON.parse(route.request().postData() || '{}') : carProfile;
      } else if (p === '/api/tuning/profile') {
        data = JSON.parse(route.request().postData() || '{}');
      } else if (p === '/api/tuning/workflow') {
        const body = JSON.parse(route.request().postData() || '{}');
        data = {
          schemaVersion: 'tuning-workflow-result/v2',
          chassis: sampleChassis,
          alignment: sampleAlignment,
          gearing: null,
          recommendation: null,
          tireEvidence: null,
          evidenceProvenance: null,
          readiness: { mechanical: true, engineInputs: true, measuredEngine: false, gearingAvailable: false },
          baselinePreview: {
            schemaVersion: 'tuning-baseline-preview/v1', modelVersion: 'fh6-v2',
            goal: body.goal || 'Road', stiffness: 'neutral', balance: 'neutral',
            missingInputs: [], canApply: true, affectedFields: [], fields: [],
          },
        };
      } else {
        data = [];
      }
      await route.fulfill({ status: 200, json: data });
    });

    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const t = (key) => (language === 'en-us' ? key : (dicts[language][key] ?? key));

    await page.goto(process.env.PREVIEW_URL || 'http://127.0.0.1:4184/');
    await page.getByRole('button', { name: t('Tune'), exact: true }).click();
    const vehicleSelect = page.locator('#tune-saved-vehicle');
    await vehicleSelect.waitFor();
    await vehicleSelect.selectOption('42');

    const goalSelect = page.locator('#tuning-goal');
    await goalSelect.waitFor();
    await goalSelect.selectOption(step1Goal);

    const step1Heading = page.locator('h3.workspace-section-heading', { hasText: t('Step 1: Define tuning goals & check parameters') });
    await step1Heading.waitFor();
    await step1Heading.evaluate((el) => (el.closest('.workspace-section') ?? el).scrollIntoView({ block: 'start', inline: 'nearest' }));
    await page.waitForTimeout(150);

    const step1Checks = await page.evaluate(() => {
      const selects = ['tuning-goal', 'step1-season', 'step1-drivetrain', 'step1-induction']
        .map((id) => getComputedStyle(document.getElementById(id)).backgroundImage);
      const grid = document.querySelector('.tuning-workflow__grid');
      const orphanLabels = Array.from(grid?.querySelectorAll('label') ?? []).filter((l) => !l.control).length;
      const legendSizes = Array.from(grid?.querySelectorAll('fieldset > legend.float-none') ?? [])
        .map((el) => parseFloat(getComputedStyle(el).fontSize));
      const h4Count = grid?.querySelectorAll('.workspace-panel-header > h4').length ?? 0;
      const unitsDialogAttr = document.querySelector('button[aria-haspopup="dialog"]')?.getAttribute('aria-haspopup') ?? null;
      return {
        selectCountWithSvgArrow: selects.filter((bg) => bg.includes('data:image/svg+xml')).length,
        orphanLabels,
        legendCount: legendSizes.length,
        maxLegendFontSize: Math.max(...legendSizes),
        h4Count,
        unitsDialogAttr,
        docOverflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    });

    if (step1Checks.selectCountWithSvgArrow !== 4 || step1Checks.orphanLabels !== 0 || step1Checks.legendCount !== 6
      || step1Checks.maxLegendFontSize > 16 || step1Checks.h4Count !== 3 || step1Checks.unitsDialogAttr !== 'dialog'
      || step1Checks.docOverflowX) {
      throw new Error(`Step 1 checks failed for ${core}-${mode}-${width}: ${JSON.stringify(step1Checks)}`);
    }

    const step1File = `${core}-${mode}-${language}-${width}-step1.png`;
    await page.screenshot({ path: path.join(out, step1File) });

    if (step2Goal !== step1Goal) await goalSelect.selectOption(step2Goal);
    if (step2Drivetrain !== 'AWD') await page.locator('#step1-drivetrain').selectOption(step2Drivetrain);
    await page.locator('#step1-season').selectOption(step2Season);

    const goStep2 = page.getByRole('button', { name: t('Go to chassis & tires'), exact: true });
    await page.waitForFunction((label) => {
      const btn = Array.from(document.querySelectorAll('button')).find((b) => b.textContent?.trim() === label);
      return Boolean(btn && !btn.disabled);
    }, t('Go to chassis & tires'));
    await goStep2.click();

    const step2Heading = page.locator('h3.workspace-section-heading', { hasText: t('Step 2: Chassis, suspension & tire recommendations') });
    await step2Heading.waitFor();
    await step2Heading.evaluate((el) => (el.closest('.workspace-section') ?? el).scrollIntoView({ block: 'start', inline: 'nearest' }));
    await page.waitForTimeout(150);

    const step2Checks = await page.evaluate(({ isLight }) => {
      const grid = document.querySelector('.tuning-workflow__grid');
      const h4Count = grid?.querySelectorAll('.workspace-panel-header > h4').length ?? 0;
      const badgeColors = Array.from(grid?.querySelectorAll('section span') ?? [])
        .filter((el) => el.style.minWidth === '70px')
        .map((el) => getComputedStyle(el).color);
      const hasRawYellow = badgeColors.includes('rgb(255, 193, 7)');
      const hasNeonCyanOnLight = isLight && badgeColors.includes('rgb(0, 240, 255)');
      return {
        h4Count,
        badgeCount: badgeColors.length,
        hasRawYellow,
        hasNeonCyanOnLight,
        sampleBadgeColors: Array.from(new Set(badgeColors)),
        docOverflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    }, { isLight: mode === 'light' });

    if (step2Checks.h4Count !== 3 || step2Checks.badgeCount < 10 || step2Checks.hasRawYellow
      || step2Checks.hasNeonCyanOnLight || step2Checks.docOverflowX) {
      throw new Error(`Step 2 checks failed for ${core}-${mode}-${width}: ${JSON.stringify(step2Checks)}`);
    }

    const step2File = `${core}-${mode}-${language}-${width}-step2.png`;
    await page.screenshot({ path: path.join(out, step2File) });
    if (errors.length) throw new Error(`Page errors for ${core}-${mode}-${width}: ${errors.join('; ')}`);

    results.push({ core, mode, language, width, step1Goal, step2Goal, step2Season, step2Drivetrain, step1File, step2File, step1Checks, step2Checks, errors });
    await context.close();
  }

  await fs.writeFile(path.join(out, 'manifest.json'), JSON.stringify({
    date: '2026-12-02',
    browser: browser.version(),
    viewport: '1280x720 and 320x800',
    reducedMotion: 'reduce',
    dpr: 1,
    source: 'frontend/dist via vite preview + mock /api/tuning/* & /api/car_params/* routes + real lang/*.json dictionaries',
    cases: results,
  }, null, 2) + '\n');
  console.log('Captured', results.length * 2, 'screenshots successfully');
} finally {
  await browser.close();
}
