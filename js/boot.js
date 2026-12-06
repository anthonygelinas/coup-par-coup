// Point d'entrée unique de la page. Les modules se chargent l'un après l'autre : js/lang.js attend d'abord les
// textes de la langue choisie (« await » au premier niveau), et Safari (iOS) peut exécuter un second module
// d'entrée avant la fin de cette attente. Avec une seule entrée et des imports en séquence, l'ordre est garanti.
await import('./lang.js');
await import('./app.js');
await import('./about.js');
