import { expect, test } from '@playwright/test';
import { allerA, ouvrirProfil } from './helpers';

test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });

test('la séance express conserve les réglages et limite les mouvements proposés', async ({ page }) => {
  await ouvrirProfil(page);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Express').tap();
  await page.locator('.six-body summary').tap();
  const omitted = await page.locator('.six-omitted').allTextContents();
  expect(omitted.length).toBeGreaterThan(0);
  await button('Préparer ma séance').tap();
  await button('Passer l’ajustement').tap();
  await button('Technique').tap();
  await expect(page.locator('.six-demo')).toBeVisible();
  await button('Pause').tap();
  await button('Fermer').tap();
  await button('Mes réglages').tap();
  await page.getByLabel('Siège').fill('4');
  await page.getByLabel('Notes pour la prochaine séance').fill('Poignée bleue');
  await button('Enregistrer mes réglages').tap();
  await expect(page.getByText('Réglages enregistrés.')).toBeVisible();
  await button('Fermer').tap();
  await expect(page.locator('.six-memo')).toContainText('Siège 4 · Poignée bleue');
  await page.reload();
  await expect(page.locator('.six-memo')).toContainText('Poignée bleue');
  await page.locator('.workout-progress').tap();
  for (const name of omitted) await expect(page.locator('.session-plan-list')).not.toContainText(name);
});
test('la fiche du Bosu indique le maintien par jambe sans commandes de lecture', async ({ page }) => {
  await ouvrirProfil(page, 'Laura');
  await page.locator('.hero-card .primary-button').tap();
  await page.getByRole('button', { name: 'Passer l’ajustement' }).tap();
  await page.getByRole('button', { name: 'Valider la série' }).tap();
  await page.getByRole('button', { name: 'Technique', exact: true }).tap();
  const sheet = page.locator('.six-sheet');
  await expect(sheet).toContainText('Maintien · 20 s par jambe');
  await expect(sheet.getByRole('button', { name: /Pause|Lecture|Autre position/ })).toHaveCount(0);
  await expect(sheet.getByRole('slider')).toHaveCount(0);
});

test('carrière, atlas tactile et options personnelles', async ({ page }) => {
  await ouvrirProfil(page, 'Laura');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Trophées').tap();
  await expect(page.locator('.six-trophy')).toHaveCount(8);
  await expect(page.locator('.six-calendar i')).toHaveCount(
    new Date(new Date().getFullYear(), 1, 29).getMonth() === 1 ? 366 : 365,
  );
  await button('Fermer').tap();
  await button('Muscles 3D').tap();
  const canvas = page.locator('.six-stage canvas');
  await expect(canvas).toBeVisible();
  const before = await canvas.screenshot();
  await button('Tourner à droite').tap();
  await expect.poll(async () => before.equals(await canvas.screenshot())).toBe(false);
  await page.locator('.six-body select').selectOption('glutes');
  await expect(page.locator('.six-body h3')).toContainText('Fessiers');
  await button('Fermer').tap();
  await allerA(page, 'Profil');
  await page.getByRole('button', { name: /En salle et sauvegarde/ }).tap();
  await page.getByLabel('Réduire les animations').check();
  await expect(page.locator('html')).toHaveAttribute('data-still', '');
  await button('Fermer').tap();
  await page.getByRole('button', { name: /Photos avant et après/ }).tap();
  const first = page.locator('.six-photo').first();
  await first.locator('input').setInputFiles('public/exercise-media/plank-main.webp');
  await expect(first.locator('img')).toBeVisible();
  await button('Retirer').tap();
  await button('Confirmer la suppression').tap();
  await expect(first.locator('img')).toHaveCount(0);
});

test('corriger une saisie, annuler une série puis ajuster et suspendre le repos sur petit écran', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await ouvrirProfil(page, 'Laura');
  await page.locator('.hero-card .primary-button').tap();
  await page.getByRole('button', { name: 'Passer l’ajustement' }).tap();
  await page.locator('.workout-progress').tap();
  await page.getByRole('button', { name: /Aller à Tirage horizontal/ }).tap();
  const reps = page.getByLabel('Répétitions réalisées'),
    load = page.getByLabel('Charge (kg)', { exact: true }),
    submit = page.locator('.action-bar');
  await expect(load).toHaveValue('25');
  const bar = await page.locator('.barre-validation').boundingBox(),
    box = await load.boundingBox();
  if (!bar || !box) throw Error('Champs de séance manquants');
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
  await reps.fill('201');
  await expect(submit).toBeDisabled();
  await reps.fill('9');
  for (const bad of ['-2', '601', '12kg', '']) {
    await load.fill(bad);
    await expect(load).toHaveAttribute('aria-invalid', 'true');
    await expect(submit).toBeDisabled();
  }
  await load.fill('27,5');
  await expect(submit).toBeEnabled();
  await submit.tap();
  await expect(page.locator('.repose-line')).toContainText('27,5 kg');
  await page.getByRole('button', { name: 'Annuler la série 1' }).tap();
  await expect(reps).toHaveValue('12');
  await expect(load).toHaveValue('25');
  await submit.tap();
  const clock = page.locator('.rest-orbit-content strong');
  await page.getByRole('button', { name: 'Pause', exact: true }).tap();
  const seconds = async () => {
    const [m, s] = (await clock.innerText()).split(':').map(Number);
    return m * 60 + s;
  };
  const remaining = await seconds();
  await page.getByRole('button', { name: /ajouter 30 secondes/i }).tap();
  await expect.poll(seconds).toBe(remaining + 30);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Reprendre', exact: true })).toBeVisible();
  await expect.poll(seconds).toBe(remaining + 30);
  const ring = await page.locator('.rest-orbit-svg-container').boundingBox(),
    digits = await clock.boundingBox();
  if (!ring || !digits) throw Error('Chrono absent');
  expect(digits.width).toBeLessThan(ring.width);
  expect(digits.height).toBeLessThan(ring.height / 2);
  await page.locator('.rest-skip-button').tap();
  await expect(reps).toHaveValue('12');
});
test('bilan animé, XP et titre après une séance courte', async ({ page }) => {
  await ouvrirProfil(page);
  await page.locator('.hero-card .primary-button').tap();
  await page.getByRole('button', { name: 'Passer l’ajustement' }).tap();
  await page.locator('.workout-progress').tap();
  await page.getByRole('button', { name: /Aller à Tirage horizontal/ }).tap();
  await page.locator('.action-bar').tap();
  await page.locator('.rest-skip-button').tap();
  await page.locator('.workout-progress').tap();
  await page.locator('.session-plan-item').last().tap();
  await page.locator('.action-bar').tap();
  await expect(page.locator('.journey')).toContainText('+100 XP');
  await page.locator('.six-replay').tap();
  await expect(page.locator('.six-film')).toBeVisible();
  await page.getByRole('button', { name: 'Pause', exact: true }).tap();
  await page.getByRole('button', { name: 'Suivant', exact: true }).tap();
  await expect(page.locator('.six-film')).toHaveAttribute('aria-label', /Volume soulevé.*600 kg/);
  await page.locator('.sheet-close-btn').tap();
  await page.getByRole('button', { name: 'Enregistrer et terminer' }).tap();
  await expect(page.locator('.home-xp')).toContainText('100 XP');
  await page.getByRole('button', { name: 'Trophées' }).tap();
  await page.getByRole('button', { name: /Premier pas/ }).tap();
  await page.locator('.sheet-close-btn').tap();
  await expect(page.locator('.six-daily')).toContainText('Premier pas');
});
