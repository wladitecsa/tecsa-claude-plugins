import { test as base, expect, type Locator } from '@playwright/test';

type Checkpoint = (label: string, options?: { mask?: Locator[]; fullPage?: boolean }) => Promise<void>;

const slug = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50);

export const test = base.extend<{ checkpoint: Checkpoint }>({
  checkpoint: async ({ page }, use, testInfo) => {
    let count = 0;
    await use(async (label, options = {}) => {
      count += 1;
      const file = testInfo.outputPath(`${String(count).padStart(2, '0')}-${slug(label)}.png`);
      await page.screenshot({ path: file, fullPage: options.fullPage ?? true, mask: options.mask });
      await testInfo.attach(label, { path: file, contentType: 'image/png' });
    });
  },
});

export { expect };
