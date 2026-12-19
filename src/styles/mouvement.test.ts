/**
 * Mouvement et matière.
 *
 * Deux choses à figer, apprises en écrivant cette couche :
 *
 *  1. une courbe de ressort doit se terminer exactement sur 1. Ma première
 *     version, avec une durée choisie à l'œil, finissait à 0,786 — l'élément
 *     sautait à sa place à la fin de l'animation, et personne ne l'aurait vu
 *     dans un test visuel ;
 *  2. toute animation doit avoir son repli `prefers-reduced-motion`. C'est une
 *     règle du projet, et elle se vérifie comme les autres : mécaniquement.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const tokens = readFileSync('src/styles/tokens.css', 'utf8');
const matiere = readFileSync('src/styles/matiere.css', 'utf8');
const ecrans = readFileSync('src/styles/screens.css', 'utf8');
const liquidGlass = readFileSync('src/styles/liquid-glass.css', 'utf8');

/** Dernière valeur d'une courbe `linear()`. */
function arrivee(courbe: string): number {
  const interieur = courbe.slice(courbe.indexOf('(') + 1, courbe.lastIndexOf(')'));
  const morceaux = interieur.split(',');
  const dernier = morceaux[morceaux.length - 1].trim().split(/\s+/);
  return Number.parseFloat(dernier[0]);
}

describe('courbes de ressort', () => {
  it('se terminent toutes exactement sur 1', () => {
    const courbes = tokens.match(/--ressort[a-z-]*:\s*linear\([^;]+\);/g) ?? [];

    expect(courbes.length).toBe(3);
    for (const declaration of courbes) {
      const nom = declaration.slice(0, declaration.indexOf(':'));
      const valeur = declaration.slice(declaration.indexOf('linear('), -1);
      expect(arrivee(valeur), nom).toBe(1);
    }
  });

  it('la courbe vive a un dépassement, mais franc et court', () => {
    const vive = tokens.slice(tokens.indexOf('--ressort-vif:'));
    const courbe = vive.slice(vive.indexOf('linear('), vive.indexOf(');') + 1);
    const valeurs = courbe
      .slice(courbe.indexOf('(') + 1, -1)
      .split(',')
      .map((morceau) => Number.parseFloat(morceau.trim().split(/\s+/)[0]));

    const sommet = Math.max(...valeurs);
    expect(sommet).toBeGreaterThan(1);
    expect(sommet).toBeLessThan(1.08);
  });
});

describe('couche matière et mouvement', () => {
  it('n’anime jamais un flou', () => {
    // Un backdrop-filter animé coûte une repainte par image. Seules l'opacité et
    // la transformation ont le droit d'apparaître dans une transition.
    const transitions = matiere.match(/transition:[^;]+;/g) ?? [];

    expect(transitions.length).toBeGreaterThan(4);
    for (const regle of transitions) {
      expect(regle, regle).not.toMatch(/backdrop|blur|filter/);
    }
  });

  it('annule tout mouvement quand la personne le demande', () => {
    const repli = matiere.slice(matiere.indexOf('prefers-reduced-motion'));
    expect(repli).not.toBe('');

    for (const cible of [
      '.topbar::before',
      '.topbar-titre',
      '.sheet-content',
      '.app-shell button',
      '[data-sens="pousse"]',
      '[data-sens="revient"]',
      ':active',
    ]) {
      expect(repli, cible).toContain(cible);
    }
    expect(repli).toContain('transform: none');
  });

  it('prévoit un fond opaque si le flou n’existe pas', () => {
    expect(matiere).toContain('@supports not ((-webkit-backdrop-filter');
    expect(matiere).toContain('background: var(--surface-1)');
  });

  it('n’utilise que des jetons de surface existants', () => {
    // `--bg` n'existe pas dans ce projet : l'écrire donne un fond transparent et
    // une barre invisible, sans erreur nulle part.
    const jetons = new Set((tokens.match(/--[a-z0-9-]+:/g) ?? []).map((jeton) => jeton.slice(0, -1)));
    const utilises = matiere.match(/var\(--[a-z0-9-]+\)/g) ?? [];

    for (const jeton of utilises) {
      const nom = jeton.slice(4, -1);
      expect(jetons.has(nom), nom).toBe(true);
    }
  });

  it('réserve le flou aux éléments flottants et aux feuilles', () => {
    expect(liquidGlass).toContain('.topbar::before');
    expect(liquidGlass).toContain('.bottom-nav');
    expect(liquidGlass).toContain('.sheet-content');
    expect(liquidGlass).not.toMatch(
      /\.(?:hero-card|metric-strip|settings-list|progression-card)\s*\{[^}]*backdrop-filter:\s*(?!none)[^;]+;/s,
    );
    expect(liquidGlass).toMatch(/\.hero-card::after\s*\{[^}]*background:\s*none/);
  });

  it('désactive le flou des feuilles quand la transparence est réduite ou les performances bridées', () => {
    const transparenceReduite = liquidGlass.slice(liquidGlass.indexOf('@media (prefers-reduced-transparency'));
    const performancesBasses = liquidGlass.slice(liquidGlass.indexOf('html[data-perf="bas"]'));

    expect(transparenceReduite).toContain('.sheet-content');
    expect(transparenceReduite).toContain('backdrop-filter: none');
    expect(performancesBasses).toContain('.sheet-content');
    expect(performancesBasses).toContain('backdrop-filter: none');
  });
});

/**
 * Le repli « appareil bridé ».
 *
 * La sonde de fluidité (`src/perf/fluidite.ts`) mesure la cadence d'images au
 * démarrage et pose `data-perf="bas"` quand l'appareil est bridé — le cas d'un
 * iPhone en mode économie d'énergie, où iOS plafonne les animations à 30 images
 * par seconde. Ce qui doit rester vrai, c'est que le repli existe **et** qu'il
 * coupe réellement la dépense : un repli écrit mais inopérant ne se verrait qu'en
 * salle, sur le téléphone de quelqu'un d'autre.
 */
describe('repli sur un appareil bridé', () => {
  it('coupe le flou des deux barres, seul poste qui repaint à chaque image', () => {
    const repli = matiere.slice(matiere.indexOf('html[data-perf="bas"]'));

    expect(repli).not.toBe('');
    expect(repli).toContain('.topbar::before');
    expect(repli).toContain('.bottom-nav');
    expect(repli).toContain('backdrop-filter: none');
    // Le fond opaque vient d'un jeton, comme le repli `@supports` : pas de gris écrit à la main.
    expect(repli).toContain('background: var(--surface-1)');
  });

  it('ne laisse pas de fondu de flou derrière elle', () => {
    // Animée, l'opacité d'un `backdrop-filter` re-floute le fond à chaque image.
    const repli = matiere.slice(matiere.indexOf('html[data-perf="bas"]'));
    const fondus = repli.slice(repli.indexOf('.topbar::before {'));

    expect(fondus).toContain('transition: none');
  });

  it('coupe la respiration du squelette, qui anime une propriété non composée', () => {
    const repli = ecrans.slice(ecrans.indexOf('html[data-perf="bas"] .skeleton-line'));

    expect(repli).not.toBe('');
    expect(repli).toContain('animation: none');
  });
});
