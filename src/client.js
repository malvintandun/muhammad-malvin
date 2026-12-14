(function () {
  var root = document.documentElement;
  var toggleBtn = document.getElementById('theme-toggle');

  function getTheme() {
    return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function applyTheme(theme, persist) {
    root.setAttribute('data-theme', theme);
    if (persist) {
      try {
        localStorage.setItem('theme', theme);
      } catch (e) {
        // Ignore storage errors in restricted environments.
      }
    }
    if (toggleBtn) {
      var isDark = theme === 'dark';
      toggleBtn.setAttribute('aria-pressed', String(isDark));
      var label = toggleBtn.querySelector('.theme-label');
      if (label) {
        label.textContent = isDark ? 'Light' : 'Dark';
      }
      toggleBtn.title = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    }
  }

  applyTheme(getTheme(), false);

  if (toggleBtn) {
    toggleBtn.addEventListener('click', function () {
      var next = getTheme() === 'dark' ? 'light' : 'dark';
      applyTheme(next, true);
    });
  }

  // Tag filtering on the home page.
  var filterButtons = document.querySelectorAll('.tag-pill[data-tag]');
  var cards = document.querySelectorAll('.article-card[data-tags]');
  if (filterButtons.length > 0 && cards.length > 0) {
    filterButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var selectedTag = btn.getAttribute('data-tag');
        filterButtons.forEach(function (other) {
          other.classList.toggle('is-selected', other === btn);
        });
        cards.forEach(function (card) {
          if (selectedTag === 'all') {
            card.hidden = false;
            return;
          }
          var tags = (card.getAttribute('data-tags') || '')
            .split(',')
            .map(function (t) { return t.trim(); });
          card.hidden = !tags.includes(selectedTag);
        });
      });
    });
  }

  // Copy button for fenced code blocks.
  var copyButtons = document.querySelectorAll('.copy-code-btn');
  copyButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var wrapper = btn.closest('.code-block');
      var codeEl = wrapper ? wrapper.querySelector('pre code') : null;
      if (!codeEl || !navigator.clipboard) return;
      navigator.clipboard.writeText(codeEl.textContent || '').then(function () {
        var original = btn.textContent;
        btn.textContent = 'Copied';
        setTimeout(function () {
          btn.textContent = original;
        }, 1500);
      });
    });
  });
})();
