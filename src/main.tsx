import { registerSW } from 'virtual:pwa-register';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AppErrorBoundary } from './components/layout/ErrorBoundary';
import { suivreOrigineGeste } from './components/ui/viewTransition';
import { surveillerLaFluidite } from './perf/fluidite';
import './styles.css';
import './styles/tokens.css';
import './styles/mobile.css';
import './styles/workout.css';
import './styles/screens.css';
import './styles/ui.css';
import './styles/followup.css';
// En dernier : la couche matière et mouvement décide à spécificité égale.
import './styles/matiere.css';
import './styles/coach.css';
import './styles/performance.css';
import './styles/mobile-priority.css';

const isWeb = import.meta.env.MODE !== 'apk';
if (isWeb)
  registerSW({
    immediate: true,
    /**
     * Sans cette option, Workbox recharge la page LUI-MÊME dès qu'une nouvelle
     * version prend la main, sans condition : le garde-fou `coachBusy` posé plus
     * bas n'était jamais atteint, et une mise à jour tombant pendant une séance
     * rechargeait l'application en pleine série — le chrono repartait d'une valeur
     * restaurée, ce qui se lit « le chrono bug après une mise à jour ».
     */
    onNeedReload: () => {
      if (document.documentElement.dataset.coachBusy === 'true') {
        window.dispatchEvent(new Event('coach-update-pending'));
        return;
      }
      window.location.reload();
    },
    onRegisteredSW: (_scriptUrl, registration) => {
      void registration?.update();
      window.addEventListener('focus', () => void registration?.update());

      // Toute nouvelle version installée devient visible dans l'application, même
      // hors séance : sinon rien ne signale qu'une version plus récente attend.
      registration?.addEventListener('updatefound', () => {
        const installing = registration.installing;
        installing?.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            window.dispatchEvent(new Event('coach-update-pending'));
          }
        });
      });
    },
    onOfflineReady: () => window.dispatchEvent(new Event('coach-offline-ready')),
  });

/**
 * La couche « matière » (flou des barres, respiration du squelette) coûte une
 * repainte par image. On l'adapte à ce que l'appareil peut réellement peindre au
 * lieu de le supposer : la décision est mesurée au démarrage, et refaite au
 * retour au premier plan. Voir src/perf/fluidite.ts.
 */
surveillerLaFluidite();
suivreOrigineGeste();

if (isWeb && 'serviceWorker' in navigator) {
  let refreshing = false;
  const applyUpdate = () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Une mise à jour ne doit jamais recharger l'application en pleine séance :
    // l'utilisateur peut être au milieu d'une série, téléphone en main.
    if (document.documentElement.dataset.coachBusy === 'true') {
      window.dispatchEvent(new Event('coach-update-pending'));
      return;
    }
    applyUpdate();
  });

  window.addEventListener('coach-apply-update', applyUpdate);

  /**
   * Mise à jour déterministe : on désenregistre le service worker, on vide les
   * caches puis on recharge avec un paramètre qui force une requête réseau.
   *
   * Nécessaire parce que le cycle de mise à jour d'un service worker (fetch du
   * sw.js, installation, activation, rechargement) dépend de règles de cache et
   * de temporisation du navigateur : quand il se bloque, recharger l'application
   * ne suffit pas et seule une remise à zéro du cache fait avancer la version.
   * Les données de séance vivent dans IndexedDB : elles ne sont pas touchées.
   */
  const forceUpdate = async () => {
    try {
      const base = new URL(import.meta.env.BASE_URL, window.location.origin);
      if (!base.pathname.endsWith('/')) base.pathname += '/';
      const workerUrl = new URL('sw.js', base).href;
      const registration = await navigator.serviceWorker.getRegistration(base.href);
      if (
        registration?.scope === base.href &&
        [registration.active, registration.waiting, registration.installing].some(
          (worker) => worker?.scriptURL === workerUrl,
        )
      ) {
        await registration.unregister();
      }
      // Workbox ajoute la portée du worker à ses noms de cache par défaut.
      // L'application Flutter a sa propre portée et ses propres caches.
      await Promise.all(
        ['precache-v2', 'runtime'].map((name) => caches.delete(`workbox-${name}-${base.href}`)),
      );
    } finally {
      const url = new URL(window.location.href);
      url.searchParams.set('maj', Date.now().toString());
      window.location.replace(url.toString());
    }
  };

  window.addEventListener('coach-force-update', () => void forceUpdate());
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
