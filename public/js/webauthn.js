// Wraps @simplewebauthn/browser (loaded locally, no CDN dependency) to drive
// the browser's native biometric prompt (Windows Hello / Touch ID / Android
// fingerprint / WebAuthn platform authenticator).

async function biometricSupported() {
  if (!window.SimpleWebAuthnBrowser || !window.SimpleWebAuthnBrowser.browserSupportsWebAuthn()) return false;
  try {
    return await window.SimpleWebAuthnBrowser.platformAuthenticatorIsAvailable();
  } catch {
    return false;
  }
}

async function enrollBiometric(deviceLabel) {
  const options = await Api.post('/auth/webauthn/register-options');
  const attResp = await window.SimpleWebAuthnBrowser.startRegistration(options);
  await Api.post('/auth/webauthn/register-verify', { ...attResp, deviceLabel });
  return true;
}

async function loginWithBiometric(email) {
  const { options, userId } = await Api.post('/auth/webauthn/auth-options', { email });
  const authResp = await window.SimpleWebAuthnBrowser.startAuthentication(options);
  return Api.post('/auth/webauthn/auth-verify', { userId, response: authResp });
}
