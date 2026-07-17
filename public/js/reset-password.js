(async function () {
  renderNavbar();

  document.getElementById('request-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('email').value.trim();
    try {
      const result = await Api.post('/auth/password-reset/request', { email });
      toast(result.message, 'success');
      if (result.devResetToken) {
        const note = document.getElementById('dev-note');
        note.style.display = 'block';
        note.innerHTML = `<strong>Sandbox note:</strong> this coursework build has no outbound mail server, so the reset token is shown here instead of being emailed:<br/><code style="word-break:break-all;">${result.devResetToken}</code>`;
        document.getElementById('token').value = result.devResetToken;
        document.getElementById('confirm-card').style.display = 'block';
      }
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  document.getElementById('confirm-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const token = document.getElementById('token').value;
    const password = document.getElementById('new-password').value;
    const errorBox = document.getElementById('confirm-error');
    errorBox.style.display = 'none';
    try {
      const result = await Api.post('/auth/password-reset/confirm', { token, password });
      toast(result.message, 'success');
      setTimeout(() => (window.location.href = '/login.html'), 1000);
    } catch (err) {
      errorBox.textContent = err.details ? err.details.join(' ') : err.message;
      errorBox.style.display = 'block';
    }
  });
})();
