import { expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/** Attend la fin des animations finies (fondus d'entrée) ; ignore les animations en boucle. */
export async function settleAnimations(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
}

/** Audit axe WCAG 2 A/AA, une fois la page stabilisée : sinon le contraste est mesuré à mi-fondu. */
export async function expectNoA11yViolations(page: Page, tags = ["wcag2a", "wcag2aa"]) {
  await settleAnimations(page);
  const results = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}
