import { notify } from '@/utils/notify';
/** Authorization header of the logged-in admin, for requests made outside the admin page itself. */
export function adminHeaders(): Record<string, string> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('admin_token') : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** True when the saved login can no longer work (wrong format or past its expiry time). */
export function isAdminTokenExpired(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 3) return true;
  try {
    const { exp } = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof exp === 'number' && exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

/** Tells the admin when the server refused a change because of their login. */
export function warnIfRefused(status: number): void {
  if (status === 401) notify('Not saved: your admin login has ended. Log in again, then repeat this change.');
  else if (status === 403) notify('Not saved: your account is not allowed to make this change.');
}

/** fetch() for admin changes: sends the login and says so when the server refuses it. */
export async function adminFetch(url: string, init: { method: string; headers?: Record<string, string>; body?: BodyInit }): Promise<Response> {
  const res = await fetch(url, { ...init, headers: { ...init.headers, ...adminHeaders() } });
  warnIfRefused(res.status);
  return res;
}

/** Sends a change and returns whether it was saved. The admin is told the reason when it was not. */
export async function adminSave(url: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<boolean> {
  try {
    const res = await adminFetch(url, body === undefined
      ? { method }
      : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (res.status === 401 || res.status === 403) return false;
    const data = await res.json().catch(() => null);
    if (res.ok && data?.success !== false) return true;
    notify(`Not saved: ${data?.error || (res.ok ? 'the server did not confirm the change' : `the server answered with error ${res.status}`)}.`);
  } catch {
    notify('Not saved: the server could not be reached.');
  }
  return false;
}
