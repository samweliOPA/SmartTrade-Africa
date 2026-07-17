(async function () {
  renderNavbar();
  const form = document.getElementById('login-form');
  const errorBox = document.getElementById('form-error');
  const bioBtn = document.getElementById('biometric-login-btn');
  const bioDivider = document.getElementById('biometric-divider');

  // Non-sensitive convenience only (an email address, not a credential) so a
  // returning user can be offered "Sign in with fingerprint" without retyping
  // their email. No secret ever lives in localStorage in this application.
  const lastEmail = localStorage.getItem('lastEmail');
  if (lastEmail && (await biometricSupported())) {
    bioBtn.style.display = 'flex';
    bioDivider.style.display = 'flex';
    document.getElementById('email').value = lastEmail;
  }

  bioBtn?.addEventListener('click', async () => {
    try {
      const { user, newDevice } = await loginWithBiometric(lastEmail);
      localStorage.setItem('lastEmail', user.email);
      toast(`Welcome back, ${user.name}.`, 'success', 'Biometric login successful');
      if (newDevice) toast('We noticed this is a new device for your account.', 'warning', 'New device detected');
      setTimeout(() => (window.location.href = '/index.html'), 700);
    } catch (err) {
      toast(err.message || 'Biometric login failed. Please use your password.', 'error');
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.style.display = 'none';
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const submitBtn = document.getElementById('login-submit');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Verifying…';

    try {
      const { user, newDevice } = await Api.post('/auth/login', { email, password });
      localStorage.setItem('lastEmail', user.email);
      toast(`Welcome back, ${user.name}.`, 'success', 'Login successful');
      if (newDevice) toast('We noticed this is a new device for your account.', 'warning', 'New device detected');
      setTimeout(() => (window.location.href = '/index.html'), 700);
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.style.display = 'block';
      submitBtn.disabled = false;
      submitBtn.textContent = 'Log In Securely';
    }
  });
})();
