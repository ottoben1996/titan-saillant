# TITAN React 3.1.0

Ouvrir [TITAN dans Safari](https://ottoben1996.github.io/titan-saillant/titan/react/), puis choisir Partager → Sur l’écran d’accueil. Ouvrir la nouvelle icône avec Internet pour laisser le cache se remplir. L’ancienne icône lance toujours [TITAN Flutter 2.13.3](https://ottoben1996.github.io/titan-saillant/titan/).

## Conserver son historique

Terminer la séance en cours dans Flutter et exporter une sauvegarde ZIP avant de changer de version. Les profils Ottman et Laura et leurs programmes sont intégrés. Au premier lancement pour chaque profil, TITAN essaie de récupérer les données Flutter visibles dans le même stockage. Si l’historique manque, importer la sauvegarde ZIP dans Profil sur la nouvelle icône. Vérifier les séances avant de supprimer l’ancienne installation. Les données restent locales, sans synchronisation entre les installations. Exporter régulièrement une sauvegarde.

## Limites

Les trois vues Focus, Cartes et Liste partagent la même séance. Choisir la vue initiale dans Profil → Réglages. La progression automatique est facultative et suit les séries normales de la dernière séance identique hors allègement. Les supersets avancés et les circuits de l’APK restent à adapter.

Les mesures et la bibliothèque peuvent être complétées depuis une sauvegarde avec « Ajouter uniquement les éléments manquants ». Les valeurs actuelles sont prioritaires. Les photos de progression sont locales et séparées des sauvegardes. Utiliser « Exporter les photos » pour en conserver une copie. Les illustrations supplémentaires de la bibliothèque sont téléchargées lors de leur première consultation. iOS peut suspendre les alertes en arrière-plan. Les minuteries recalculent le temps écoulé au retour. Le poids Apple Santé peut être importé par fichier XML ou ZIP, sans connexion directe à HealthKit.

## Développement

Utiliser Node 22 récent, puis exécuter `npm ci`, `npm test` et `npm run build` dans titan-react. Servir le contenu de dist en HTTPS ou sur localhost. Les chemins sont relatifs. Le service worker est limité au répertoire de cette application.

Adaptation de [GymMane par InlitX](https://github.com/InlitX/GymMane). Voir les licences et attributions dans public/licences et public/fonts.
