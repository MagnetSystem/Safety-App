const TOKEN_KEYS = ["accessToken", "refreshToken"] as const;
const USER_KEY = "safety_user";
let generation = 0;

window.addEventListener('storage', event => {
  if (event.key === null || TOKEN_KEYS.some(key => key === event.key)) generation++;
});

export function authGeneration() {
  return generation;
}

export function readAuth(key: string): string | null {
  return sessionStorage.getItem(key) ?? localStorage.getItem(key);
}

export function inferRemember(): boolean {
  return !(sessionStorage.getItem("accessToken") && !localStorage.getItem("accessToken"));
}

export function writeAuth(entries: Record<string, string>, remember: boolean) {
  if (TOKEN_KEYS.some(key => key in entries)) generation++;
  persistAuth(entries, remember);
}

/** Token rotation keeps pending requests in the same authenticated session. */
export function writeRefreshedAuth(entries: Record<string, string>, remember: boolean) {
  persistAuth(entries, remember);
}

function persistAuth(entries: Record<string, string>, remember: boolean) {
  const primary = remember ? localStorage : sessionStorage;
  const other = remember ? sessionStorage : localStorage;
  for (const [key, value] of Object.entries(entries)) {
    primary.setItem(key, value);
    other.removeItem(key);
  }
}

export function writeUser(json: string) {
  writeAuth({ [USER_KEY]: json }, inferRemember());
}

export function clearAuth() {
  generation++;
  for (const key of [...TOKEN_KEYS, USER_KEY]) {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  }
}
