import { expect, test } from '@playwright/test';
import { allerA, ouvrirProfil } from './helpers';

test.describe('Séance au téléphone', () => {
  test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });

  test('le rang de Laura suit la charge validée et reste sur son profil', async ({ page }) => {
    await ouvrirProfil(page, 'Laura');
    await expect(page.locator('.home-xp')).toContainText('0 XP');
    await page.locator('.hero-card .primary-button').tap();
    await page.getByRole('button', { name: 'Passer l’ajustement' }).tap();
    await page.locator('.workout-progress').tap();
    await page.locator('button.session-plan-item').filter({ hasText: 'Tirage horizontal' }).tap();
    await expect(page.locator('.session-xp')).toContainText('0 XP');
    await expect(page.locator('.prescription-main strong')).toHaveText('12');
    const reps = page.getByLabel('Répétitions réalisées');
    await expect(reps).toHaveValue('12');
    await reps.fill('11');
    await expect(page.locator('.validated-reps')).toContainText('11 rép.');
    const preview = page.locator('.rank-preview');
    await expect(preview).toContainText('Argent');
    const charge = page.getByLabel('Charge (kg)', { exact: true });
    await charge.fill('32,5');
    await expect(preview.locator('b')).toHaveText('Or');
    await expect(preview).not.toContainText('Acquis');
    await page.getByRole('button', { name: 'Valider la série' }).tap();
    await expect(page.locator('.repose-line')).toContainText('11 répétitions');
    await expect(page.locator('.rest-next-target')).toContainText('12 répétitions');
    await page.locator('.rest-skip-button').tap();
    await expect(reps).toHaveValue('12');
    await charge.fill('25');
    await expect(preview).toContainText('Acquis · Or');
    await expect(preview).toContainText('Platine à 40 kg');
    await page.getByRole('button', { name: /quitter la séance/i }).tap();
    await page.getByRole('button', { name: /mettre en pause/i }).tap();
    await allerA(page, 'Progrès');
    const ranks = page.getByRole('button', { name: /Rangs par exercice/ });
    await ranks.tap();
    const sheet = page.getByRole('dialog', { name: 'Rangs par exercice' });
    const tirage = sheet.getByRole('button', { name: /Tirage horizontal/ });
    await expect(tirage).toContainText('32,5 kg');
    await expect(tirage).toContainText('Or');
    await expect(sheet).toContainText('7,5 kg avant le rang Platine');
    await sheet.locator('.sheet-close-btn').tap();
    await allerA(page, 'Profil');
    await page.getByText('Changer de profil', { exact: true }).tap();
    await page.locator('.poster-ottman').tap();
    await allerA(page, 'Progrès');
    await ranks.tap();
    await expect(tirage).toContainText('Non classé');
    await tirage.tap();
    await expect(sheet.locator('.rank-detail')).toContainText('65 kg');
  });

  test('Cardio / Renfo passe du repos au swing puis au tour suivant sans appui', async ({ page }) => {
    await page.clock.install();
    await ouvrirProfil(page);
    await page.locator('.session-choice').filter({ hasText: 'Cardio / Renfo' }).tap();
    await page.getByRole('button', { name: 'Passer l’ajustement' }).tap();
    await page.locator('.workout-progress').tap();
    await page.locator('.session-plan-item').filter({ hasText: 'Pompes' }).tap();
    await page.getByRole('button', { name: 'Valider la série' }).tap();
    const timer = page.locator('.exercise-timer');
    await expect(timer).toHaveAttribute('data-phase', 'rest');
    await expect(timer).toContainText('00:30');
    await expect(page.getByRole('heading', { name: 'Kettlebell swing' })).toHaveCSS('opacity', '1');
    await page.clock.fastForward(30000);
    await expect(timer).toHaveAttribute('data-phase', 'work');
    await expect(timer).toContainText('Effort');
    await expect(timer).toBeInViewport({ ratio: 1 });
    await page.clock.fastForward(35000);
    await expect(timer).toHaveAttribute('data-phase', 'rest');
    await expect(timer).toContainText('Tour 2 / 3');
    // Attendre le premier battement du nouveau repos avant d'avancer l'horloge.
    await expect(timer).toContainText('00:24');
    await page.clock.fastForward(24000);
    await expect(page.getByRole('heading', { name: 'Pompes' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Valider la série' })).toBeVisible();
  });

  test('le Bosu démarre seul et les commandes restent accessibles au toucher', async ({ page }) => {
    await ouvrirProfil(page, 'Laura');
    await page
      .getByRole('article')
      .getByRole('button', { name: /Commencer/ })
      .tap();
    await page.getByRole('button', { name: 'Passer l’ajustement' }).tap();
    await page.getByRole('button', { name: 'Valider la série' }).tap();
    const timer = page.locator('.exercise-timer');
    await expect(timer).toHaveAttribute('data-phase', 'prepare');
    await expect(timer).toHaveAttribute('data-phase', 'left');
    await timer.getByRole('button', { name: 'Pause' }).tap();
    await expect(timer).toContainText('En pause');
    for (const [width, height] of [
      [320, 568],
      [320, 640],
      [360, 740],
      [390, 844],
      [430, 932],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(timer).toBeInViewport({ ratio: 1 });
      const tip = await page.getByText(/pied au centre du Bosu/).boundingBox();
      const bar = await page.locator('.barre-validation').boundingBox();
      expect(tip!.y + tip!.height).toBeLessThanOrEqual(bar!.y);
      for (const button of await timer.getByRole('button').all()) {
        const box = await button.boundingBox();
        expect(Math.min(box!.width, box!.height)).toBeGreaterThanOrEqual(44);
      }
    }
    await timer.getByRole('button', { name: 'Reprendre' }).tap();
    await expect(timer.getByRole('button', { name: 'Pause' })).toBeVisible();
  });
});

test('consulte une autre séance avant de la démarrer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await ouvrirProfil(page, 'Laura');
  await page.getByRole('button', { name: 'Aperçu' }).click();
  const preview = page.getByRole('dialog', { name: 'Aperçu des séances' });
  await preview.getByRole('button', { name: /Séance 4/ }).click();
  await expect(preview.getByRole('heading', { name: 'Endurance fondamentale' })).toBeVisible();
  await expect(preview.getByRole('listitem').first()).toBeVisible();
  await preview.getByRole('button', { name: 'Commencer' }).click();
  await expect(page.getByRole('button', { name: 'Commencer Endurance fondamentale', exact: true })).toBeVisible();
});

test('la jauge avance après la première série', async ({ page }) => {
  await ouvrirProfil(page);
  await page
    .getByRole('article')
    .getByRole('button', { name: /Commencer/ })
    .click();
  await page.getByRole('button', { name: 'Passer l’ajustement' }).click();
  await expect(page.getByRole('button', { name: 'Technique' })).toBeVisible();
  await page.getByRole('button', { name: 'Valider la série' }).click();
  await expect(page.locator('.training-gauge')).toContainText('1 /');
  await expect(page.locator('.workout-progress-texte b')).not.toHaveText('0 %');
});
