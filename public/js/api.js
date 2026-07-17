// Thin fetch wrapper: always sends credentials (httpOnly session cookies) and
// echoes the CSRF cookie back as a header on state-changing requests, which is
// what middleware/security.js's double-submit-cookie check verifies server-side.
function getCookie(name) {
  const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
  return match ? decodeURIComponent(match[2]) : null;
}

async function api(path, { method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (!['GET', 'HEAD'].includes(method)) {
    const csrf = getCookie('csrf_token');
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  const res = await fetch('/api' + path, {
    method,
    headers,
    credentials: 'include',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const error = new Error((data && (data.error || data.message)) || `Request failed (${res.status})`);
    error.status = res.status;
    error.details = data && data.details;
    error.payload = data;
    throw error;
  }
  return data;
}

const Api = {
  get: (path) => api(path),
  post: (path, body) => api(path, { method: 'POST', body }),
  patch: (path, body) => api(path, { method: 'PATCH', body }),
  delete: (path) => api(path, { method: 'DELETE' }),
};
