// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SettingsProvider, useSettings } from '../../context/SettingsContext';
import { ThemeProvider } from '../../context/ThemeContext';
import { ToastProvider } from '../../context/ToastContext';
import { backendFetch } from '../../services/backend';
import ThemeView from './ThemeView';

let mockIsSaving = false;

vi.mock('../../services/backend', () => ({
  backendFetch: vi.fn(),
}));

vi.mock('../../hooks/useFileSave', () => ({
  useFileSave: () => ({ save: vi.fn(), isSaving: mockIsSaving }),
}));

const languages = ['en-us', 'zh-tw', 'ja-jp'] as const;
type LocaleCode = (typeof languages)[number];

const dictionaries: Record<LocaleCode, Record<string, string>> = Object.fromEntries(
  languages.map((language) => [
    language,
    JSON.parse(readFileSync(new URL('../../../../lang/' + language + '.json', import.meta.url), 'utf8')),
  ])
) as Record<LocaleCode, Record<string, string>>;

const jsonResponse = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

function setTextAreaValue(el: HTMLTextAreaElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function LanguageSwitcher({ target }: { target: LocaleCode }) {
  const { updateSettings } = useSettings();
  return (
    <button
      type="button"
      data-testid="switch-language"
      onClick={() => void updateSettings({ language: target })}
    >
      Switch
    </button>
  );
}

describe('ThemeView localization & CSS validation i18n', () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    mockIsSaving = false;
    localStorage.clear();
    vi.mocked(backendFetch).mockReset();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    document.getElementById('custom-theme-css')?.remove();
    vi.unstubAllGlobals();
  });

  it('aligns all ThemeView, ColorPicker, and CSS validator keys across all three locale dictionaries without mistranslations', () => {
    const expectedKeys = [
      'Dark',
      'Light',
      'Appearance Mode',
      'Dark Mode',
      'Light Mode',
      'Colors',
      'Primary Color',
      'Secondary Color',
      'Accent Color',
      'Custom CSS & Style Editor',
      'Apply',
      'Clear Current',
      'Export is currently in progress',
      'Export Theme JSON',
      'Import Theme JSON',
      'Invalid Theme JSON file format.',
      'Invalid CSS Syntax',
      'Line {line}',
      'CSS Cheatsheet & Supported Variables',
      'Available CSS Variables:',
      'Target UI Selectors:',
      'Custom CSS exceeds the 64 KiB size limit',
      'HTML style tag closing sequence </style> is forbidden',
      '@import rules are forbidden in custom CSS',
      '@charset and @namespace rules are forbidden',
      'External resource functions are forbidden in custom CSS',
      'Dynamic expressions and behaviors are forbidden',
      "Unexpected closing brace '}' at line {line}",
      'Unclosed string literal at line {line}',
      'Unclosed comment /* ... */ at end of CSS',
      'Unclosed string literal at end of CSS',
      "Missing {count} closing brace '}' at end of CSS",
      'CSS Syntax Error',
    ];

    for (const key of expectedKeys) {
      expect(dictionaries['en-us'][key]).toBe(key);
      expect(dictionaries['zh-tw'][key]).toBeTruthy();
      expect(dictionaries['zh-tw'][key]).not.toBe(key);
      expect(dictionaries['ja-jp'][key]).toBeTruthy();
      expect(dictionaries['ja-jp'][key]).not.toBe(key);
    }

    expect(dictionaries['ja-jp']['Clear Current']).toBe('現在の内容をクリア');
    expect(dictionaries['ja-jp']['Clear Current']).not.toContain('電流');
  });

  it.each(languages)(
    'localizes ThemeView badge, color controls, CSS editor, and parameterized validation errors in %s',
    async (language) => {
      vi.mocked(backendFetch).mockImplementation(async (path) => {
        if (path === '/api/languages') return jsonResponse(languages.map((code) => ({ code, name: code })));
        if (path === '/api/settings') return jsonResponse({ language });
        if (path.startsWith('/api/languages/')) {
          return jsonResponse(dictionaries[path.slice('/api/languages/'.length) as LocaleCode]);
        }
        throw new Error('Unexpected request: ' + path);
      });

      mockIsSaving = true;
      await act(async () => {
        root.render(
          <ToastProvider>
            <SettingsProvider>
              <ThemeProvider>
                <ThemeView show onClose={vi.fn()} />
              </ThemeProvider>
            </SettingsProvider>
          </ToastProvider>
        );
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 25));
      });

      const expected = {
        'en-us': {
          modeBadge: 'Dark',
          darkMode: 'Dark Mode',
          lightMode: 'Light Mode',
          appearanceMode: 'Appearance Mode',
          colors: 'Colors',
          primaryColor: 'Primary Color',
          cssHeading: 'Custom CSS & Style Editor',
          apply: 'Apply',
          clearCurrent: 'Clear Current',
          exportBusy: 'Export is currently in progress',
          exportJson: 'Export Theme JSON',
          importJson: 'Import Theme JSON',
          cheatsheet: 'CSS Cheatsheet & Supported Variables',
          availableVars: 'Available CSS Variables:',
          targetSelectors: 'Target UI Selectors:',
          missingBrace: "Missing 1 closing brace '}' at end of CSS",
          unexpectedBrace: "Unexpected closing brace '}' at line 1",
          forbiddenImport: '@import rules are forbidden in custom CSS',
          duplicateLineSuffix: '(Line 1)',
        },
        'zh-tw': {
          modeBadge: '深色',
          darkMode: '深色模式',
          lightMode: '淺色模式',
          appearanceMode: '外觀模式',
          colors: '系統色彩調配',
          primaryColor: '主要色彩 (Primary)',
          cssHeading: 'Custom CSS 樣式自訂編輯器',
          apply: '套用',
          clearCurrent: '清除當前',
          exportBusy: '匯出正在進行中',
          exportJson: '匯出主題 JSON',
          importJson: '匯入主題 JSON',
          cheatsheet: 'CSS 變數與選擇器速查指南 (Cheatsheet)',
          availableVars: '可用 CSS 變數：',
          targetSelectors: '目標 UI 選擇器：',
          missingBrace: "CSS 結尾缺少 1 個右大括號 '}'",
          unexpectedBrace: "第 1 行出現多餘的右大括號 '}'",
          forbiddenImport: '自訂 CSS 禁止使用 @import 規則',
          duplicateLineSuffix: '(第 1 行)',
        },
        'ja-jp': {
          modeBadge: 'ダーク',
          darkMode: 'ダークモード',
          lightMode: 'ライトモード',
          appearanceMode: '外観モード',
          colors: 'カラー設定',
          primaryColor: 'プライマリカラー',
          cssHeading: 'カスタム CSS・スタイルエディタ',
          apply: '適用',
          clearCurrent: '現在の内容をクリア',
          exportBusy: 'エクスポートが進行中です',
          exportJson: 'テーマ JSON をエクスポート',
          importJson: 'テーマ JSON をインポート',
          cheatsheet: 'CSS チートシートと対応変数',
          availableVars: '利用可能な CSS 変数：',
          targetSelectors: '対象 UI セレクタ：',
          missingBrace: "CSS の末尾で閉じ中括弧 '}' が 1 個不足しています",
          unexpectedBrace: "1 行目に余分な閉じ中括弧 '}' があります",
          forbiddenImport: 'カスタム CSS では @import ルールを使用できません',
          duplicateLineSuffix: '(1 行目)',
        },
      }[language];

      const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!;
      expect(dialog).not.toBeNull();
      expect(dialog.querySelector('.offcanvas-header .badge')?.textContent?.trim()).toBe(expected.modeBadge);

      const text = dialog.textContent ?? '';
      expect(text).toContain(expected.appearanceMode);
      expect(text).toContain(expected.darkMode);
      expect(text).toContain(expected.lightMode);
      expect(text).toContain(expected.colors);
      expect(text).toContain(expected.primaryColor);
      expect(text).toContain(expected.cssHeading);
      expect(text).toContain(expected.apply);
      expect(text).toContain(expected.clearCurrent);
      expect(text).toContain(expected.exportJson);
      expect(text).toContain(expected.importJson);
      expect(text).toContain(expected.cheatsheet);
      expect(text).toContain(expected.availableVars);
      expect(text).toContain(expected.targetSelectors);

      const primaryPicker = document.getElementById('color-primary-picker') as HTMLInputElement;
      const pickerLabel = primaryPicker.getAttribute('aria-label') ?? '';
      expect(pickerLabel.startsWith(`${expected.primaryColor} (#`)).toBe(true);
      expect(pickerLabel).toMatch(/ \(#[0-9A-F]{6}\)$/);

      const exportButton = Array.from(dialog.querySelectorAll('button')).find((b) =>
        b.textContent?.includes(expected.exportJson)
      )!;
      expect(exportButton.parentElement?.getAttribute('title')).toBe(expected.exportBusy);

      dialog.querySelector<HTMLDetailsElement>('.theme-advanced')!.open = true;
      const editor = document.getElementById('custom-css-editor') as HTMLTextAreaElement;
      const statusBadge = dialog.querySelector('[role="status"]')!;
      const helpText = document.getElementById('custom-css-help')!;

      await act(async () => setTextAreaValue(editor, '.card {'));
      expect(statusBadge.textContent).toBe(expected.missingBrace);
      expect(helpText.textContent).toBe(expected.missingBrace);

      await act(async () => setTextAreaValue(editor, '.card { color: red; }}'));
      expect(statusBadge.textContent).toBe(expected.unexpectedBrace);
      expect(helpText.textContent).toBe(expected.unexpectedBrace);
      expect(helpText.textContent).not.toContain(expected.duplicateLineSuffix);
      expect(helpText.textContent).not.toContain('Line #');

      await act(async () => setTextAreaValue(editor, '@import url("https://example.invalid/x.css");'));
      expect(statusBadge.textContent).toBe(expected.forbiddenImport);
      expect(helpText.textContent).toBe(expected.forbiddenImport);

      if (language !== 'en-us') {
        expect(text).not.toContain('DARK');
        expect(text).not.toContain('DARK MODE');
        expect(text).not.toContain('電流');
      }
    }
  );

  it('re-translates invalid Theme JSON file error dynamically when language changes', async () => {
    vi.mocked(backendFetch).mockImplementation(async (path, init) => {
      if (path === '/api/languages') return jsonResponse(languages.map((code) => ({ code, name: code })));
      if (path === '/api/settings' && (!init || init.method !== 'POST')) return jsonResponse({ language: 'zh-tw' });
      if (path === '/api/settings' && init?.method === 'POST') return jsonResponse({ ok: true });
      if (path.startsWith('/api/languages/')) {
        return jsonResponse(dictionaries[path.slice('/api/languages/'.length) as LocaleCode]);
      }
      throw new Error('Unexpected request: ' + path);
    });

    await act(async () => {
      root.render(
        <ToastProvider>
          <SettingsProvider>
            <ThemeProvider>
              <LanguageSwitcher target="ja-jp" />
              <ThemeView show onClose={vi.fn()} />
            </ThemeProvider>
          </SettingsProvider>
        </ToastProvider>
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
    });

    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const invalidFile = new File(['{not valid json'], 'invalid-theme.json', { type: 'application/json' });
    Object.defineProperty(fileInput, 'files', { value: [invalidFile], configurable: true });

    await act(async () => {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 40));
    });

    expect(document.querySelector('[role="alert"]')?.textContent).toBe('主題 JSON 檔案格式無效。');

    const switchBtn = host.querySelector<HTMLButtonElement>('[data-testid="switch-language"]')!;
    await act(async () => {
      switchBtn.click();
      await new Promise((resolve) => setTimeout(resolve, 25));
    });

    expect(document.querySelector('[role="alert"]')?.textContent).toBe('テーマ JSON ファイルの形式が無効です。');
  });
});
