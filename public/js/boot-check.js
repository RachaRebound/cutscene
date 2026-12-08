// A plain (non-module) script, so it still runs where the site's modules cannot load:
// when index.html is opened as a file, or in a browser too old for modules.
// It replaces the stuck loader with a message saying what to do.
(function () {
  function say(now, label, text) {
    var el = function (id) { return document.getElementById(id); };
    if (!el('loader')) return;
    el('loader-now').textContent = now;
    el('loader-pct').hidden = true;
    var tipLabel = document.querySelector('.loader__tip-label');
    if (tipLabel) tipLabel.textContent = label;
    el('loader-tip').textContent = text;
    el('loader-tip').setAttribute('role', 'alert');
  }

  if (location.protocol === 'file:') {
    say('Open it through the server',
      'How to open CUTSCENE',
      'This page was opened as a file, and browsers block the parts it needs. In the project folder, double-click start.cmd (or run npm start), then go to http://localhost:3000.');
    return;
  }

  // main.js sets __csBooted once all of its modules have loaded.
  setTimeout(function () {
    if (window.__csBooted) return;
    say('Could not start',
      'Something went wrong',
      'CUTSCENE could not start in this browser. Reload the page, and if that does not help, use a current version of Chrome, Edge, Firefox or Safari.');
  }, 10000);
})();
