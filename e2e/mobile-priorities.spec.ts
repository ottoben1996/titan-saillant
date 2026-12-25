import { expect, type Page, test } from '@playwright/test';
import { allerA, importerSauvegarde, ouvrirProfil, sauvegardeAvecHistorique } from './helpers';

test.use({ isMobile: true, hasTouch: true, reducedMotion: 'reduce' });

async function verifierControles(page: Page) {
  for (const role of ['button', 'combobox', 'textbox', 'radio', 'link'] as const) {
    await expect(page.getByRole(role, { name: '', exact: true })).toHaveCount(0);
  }
  await expect
    .poll(() =>
      page.evaluate(() => {
        const container = document.querySelector('[role=dialog]') ?? document;
        return Array.from(container.querySelectorAll('button, input, select, summary, textarea, a, [role=button]'))
          .filter((el) => {
            const { width, height } = el.getBoundingClientRect();
            return width && height && Math.min(width, height) < 47.95 && getComputedStyle(el).visibility !== 'hidden';
          })
          .map((el) => el.outerHTML.slice(0, 120));
      }),
    )
    .toEqual([]);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
}

for (const [width, height] of [
  [320, 568],
  [390, 844],
  [430, 932],
  [844, 390],
]) {
  test(`Téléphone ${width}×${height} · navigation, cibles et programme`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await ouvrirProfil(page);
    await verifierControles(page);
    await allerA(page, 'Programme');
    const week = page.getByRole('combobox', { name: 'Semaine active' });
    await expect(week).toHaveValue('1');
    await expect(page.getByRole('table')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Semaine précédente' })).toBeDisabled();
    await page.getByRole('button', { name: 'Semaine suivante' }).tap();
    await expect(week).toHaveValue('2');
    await week.selectOption('8');
    await expect(page.getByRole('button', { name: 'Semaine suivante' })).toBeDisabled();
    await verifierControles(page);

    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    await expect(nav).toHaveCSS('backdrop-filter', 'none');
    await expect(nav).toHaveCSS('background-color', /^rgb\(/);
    if (width === 390) await page.addStyleTag({ content: 'html { --safe-bottom: 34px !important; }' });
    const last = page.locator('.phone-exercise').last();
    await last.focus();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect
      .poll(() =>
        last.evaluate((el) => {
          const card = el.getBoundingClientRect();
          const header = document.querySelector('.phone-week')?.getBoundingClientRect();
          const bottom = document.querySelector('.bottom-nav')?.getBoundingClientRect();
          if (!header || !bottom) return false;
          return (
            header.top >= 0 && header.bottom <= card.top && card.bottom < bottom.top && bottom.bottom <= innerHeight
          );
        }),
      )
      .toBe(true);
    await page.keyboard.press('Enter');
    const input = page.getByRole('textbox', { name: 'Ma durée en secondes' });
    await expect(input).toHaveValue('');
    await input.fill('525');
    await verifierControles(page);
    await page.keyboard.press('Escape');
    await expect(last).toBeFocused();
    await expect(last).toContainText('Par défaut');
    await allerA(page, 'Progrès');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Progrès');
    await verifierControles(page);
    await allerA(page, 'Profil');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Profil');
    await verifierControles(page);
  });
}

test('Saisie, copie, relecture et retour à la prescription restent limités à la semaine choisie', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ouvrirProfil(page);
  await allerA(page, 'Programme');
  const first = page.locator('.phone-exercise').first();
  const week = page.getByRole('combobox', { name: 'Semaine active' });
  await expect(first).toContainText('40 kg');
  await first.tap();
  const input = page.getByRole('textbox', { name: 'Ma charge en kg' });
  await input.fill('67,5');
  await page.getByRole('button', { name: 'Enregistrer pour S1' }).tap();
  await expect(first).toContainText('67,5 kg');
  await page.getByRole('button', { name: 'Copier une semaine' }).tap();
  await page.getByRole('combobox', { name: 'Vers' }).selectOption('8');
  await page.getByRole('button', { name: 'Copier S1 vers S8' }).tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await week.selectOption('8');
  await expect(first).toContainText('67,5 kg');
  await page.reload();
  await allerA(page, 'Programme');
  await expect(week).toHaveValue('8');
  await first.tap();
  await expect(input).toHaveValue('67,5');
  await page.getByRole('button', { name: 'Revenir à la prescription' }).tap();
  await page.getByRole('button', { name: 'Enregistrer pour S8' }).tap();
  await expect(first).toContainText('Par défaut');
  await week.selectOption('1');
  await expect(first).toContainText('67,5 kg');
});

test('À 200 % de taille de texte, le programme et la saisie restent utilisables après rotation', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await ouvrirProfil(page);
  await page.addStyleTag({ content: 'html {font-size:200% !important}' });
  await allerA(page, 'Programme');
  await expect(page.locator('.phone-week-picker b')).toBeVisible();
  await verifierControles(page);
  await page.locator('.phone-exercise').first().tap();
  const input = page.getByRole('textbox');
  await input.fill('42');
  await verifierControles(page);
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(input).toHaveValue('42');
  await page.getByRole('button', { name: 'Enregistrer pour S1' }).tap();
  await expect(page.locator('.phone-exercise').first()).toContainText('42 kg');
});

test('La tendance se consulte sans glisser sur le graphique et se filtre au clavier', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await ouvrirProfil(page);
  const backup = sauvegardeAvecHistorique();
  const oldDate = new Date(Date.now() - 42 * 86_400_000).toISOString();
  backup.sessions.push({
    ...(backup.sessions[0] as object),
    id: 'seance-ancienne',
    startedAt: oldDate,
    updatedAt: oldDate,
    completedAt: oldDate,
  });
  await importerSauvegarde(page, backup);
  await allerA(page, 'Aujourd’hui');
  await expect(page.getByRole('complementary', { name: 'Préparation de la séance' })).toContainText(
    'Énergie 3/5 · Effort 7/10 · Aucune douleur',
  );
  await allerA(page, 'Progrès');
  const period = page.getByRole('radiogroup', { name: 'Période de la tendance' });
  await expect(period.getByRole('radio', { name: '8 sem.' })).toBeChecked();
  const summary = page.getByText('Valeurs par séance', { exact: false });
  await summary.focus();
  await page.keyboard.press('Enter');
  const entries = page.locator('.trend-values li');
  await expect(entries).toHaveCount(4);
  await expect(entries.last()).toContainText(/2\s?520 kg·rép\./);
  await verifierControles(page);
  await period.getByRole('radio', { name: '7 jours' }).tap();
  await expect(entries).toHaveCount(1);
  await period.getByRole('radio', { name: '7 jours' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(period.getByRole('radio', { name: '30 jours' })).toBeChecked();
  await expect(entries).toHaveCount(3);
});

test('Les commandes du plan de séance et du repos restent accessibles au toucher', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await ouvrirProfil(page);
  await page
    .getByRole('article')
    .getByRole('button', { name: /Commencer/ })
    .tap();
  await verifierControles(page);
  await page.getByRole('button', { name: 'Passer l’ajustement' }).tap();
  const plan = page.getByRole('button', { name: /voir la liste des exercices/ });
  await expect(plan).toContainText('Série 1/1');
  await expect(plan).toContainText('Équilibre sur bosu');
  await verifierControles(page);
  await plan.tap();
  await verifierControles(page);
  await page.getByRole('button', { name: /Aller à Tirage horizontal/ }).tap();
  await expect(plan).toContainText('Série 1/3');
  await page.getByRole('button', { name: /Valider la série/ }).tap();
  await expect(page.getByRole('button', { name: /Retirer 15 secondes/ })).toHaveAccessibleName(/−15 s/);
  await verifierControles(page);
});

test('Les dates du calendrier et la préparation express offrent des cibles séparées', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await ouvrirProfil(page);
  await page.getByRole('button', { name: 'Trophées', exact: true }).tap();
  const dates = page.locator('.six-month button');
  await expect(dates.first()).toBeVisible();
  await verifierControles(page);
  await expect
    .poll(() =>
      dates.evaluateAll((buttons) =>
        buttons.every((button, index) => {
          const next = buttons[index + 1];
          if (!next) return true;
          const rect = button.getBoundingClientRect();
          const after = next.getBoundingClientRect();
          return after.top >= rect.bottom || after.left >= rect.right;
        }),
      ),
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Fermer', exact: true }).tap();
  await page.getByRole('button', { name: 'Express', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Préparer ma séance' })).toBeVisible();
  await verifierControles(page);
});

test('La durée modifiée est appliquée aux tours du circuit sans altérer la semaine précédente', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ouvrirProfil(page);
  await allerA(page, 'Programme');
  const week = page.getByRole('combobox', { name: 'Semaine active' });
  await week.selectOption('6');
  const plank = page.getByRole('region', { name: /Cardio/ }).getByRole('button', { name: /Gainage planche/ });
  await expect(plank).toContainText('35 s');
  await plank.tap();
  await page.getByRole('textbox', { name: 'Ma durée en secondes' }).fill('50');
  await page.getByRole('button', { name: 'Enregistrer pour S6' }).tap();
  await expect(plank).toContainText('50 s');
  await expect(page.getByRole('button', { name: /Gainage planche.*Spé lower/ })).toContainText('Par défaut');
  await week.selectOption('5');
  await expect(plank).toContainText('Par défaut');
  await week.selectOption('6');
  await allerA(page, 'Aujourd’hui');
  await page
    .getByRole('navigation', { name: 'Séances du programme' })
    .getByRole('button', { name: /Cardio \/ Renfo/ })
    .tap();
  await page.getByRole('button', { name: 'Passer l’ajustement' }).tap();
  await page.locator('.workout-progress').tap();
  await expect(page.getByRole('button', { name: /Aller à Gainage planche/ })).toContainText('50 s');
});
