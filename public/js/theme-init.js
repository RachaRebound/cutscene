// Runs before first paint (loaded synchronously in <head>) so a saved dark theme never flashes light.
// Light is the default whatever the OS prefers, as the brief asks.
(function () {
  try {
    var t = localStorage.getItem('cs.theme');
    document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light';
  } catch (e) {
    document.documentElement.dataset.theme = 'light';
  }
})();
