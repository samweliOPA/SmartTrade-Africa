(async function () {
  renderNavbar();
  const form = document.getElementById('register-form');
  const errorBox = document.getElementById('form-error');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.style.display = 'none';
    const name = document.getElementById('name').value.trim();
    const email = document.getElementById('email').value.trim();
    const phone = document.getElementById('phone').value.trim();
    const password = document.getElementById('password').value;
    const submitBtn = document.getElementById('register-submit');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating account…';

    try {
      const { user } = await Api.post('/auth/register', { name, email, phone, password });
      localStorage.setItem('lastEmail', user.email);
      toast(`Account created. Welcome, ${user.name}!`, 'success');

      if (await biometricSupported()) {
        document.getElementById('register-card').style.display = 'none';
        document.getElementById('biometric-card').style.display = 'block';
      } else {
        setTimeout(() => (window.location.href = '/index.html'), 700);
      }
    } catch (err) {
      errorBox.textContent = err.details ? err.details.join(' ') : err.message;
      errorBox.style.display = 'block';
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create Account';
    }
  });

  document.getElementById('enroll-btn')?.addEventListener('click', async () => {
    try {
      await enrollBiometric('Primary device');
      toast('Biometric login enabled for this device.', 'success', 'Fingerprint enrolled');
    } catch (err) {
      toast('Could not enable biometric login on this device.', 'error');
    } finally {
      setTimeout(() => (window.location.href = '/index.html'), 700);
    }
  });

  document.getElementById('skip-btn')?.addEventListener('click', () => {
    window.location.href = '/index.html';
  });
})();
