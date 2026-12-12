/**
 * Jeton de connexion partagé entre le site et le créateur de visuels (canva.<domaine>) : il est rangé dans un cookie
 * du domaine parent (« .europe-insoumise.org »), lisible par les deux applications. Se connecter (ou se déconnecter)
 * sur l'une vaut donc pour l'autre.
 *
 * En local (localhost, adresse IP), le cookie n'a pas de domaine : les cookies ne dépendent pas du port, le site
 * (localhost:4200) et Canva (localhost:4300) le partagent aussi.
 *
 * Même fichier dans srcs/requirements/frontend/src/lib/shared-token.ts : à garder identiques.
 */
const COOKIE = 'lfi7_token';
const MAX_AGE = 60 * 60 * 24 * 365; // 1 an, comme le jeton enregistré dans le navigateur

/** Domaine du cookie : le domaine parent (deux derniers niveaux), ou aucun en local. */
function cookieDomain(): string {
  const forced = import.meta.env.VITE_AUTH_COOKIE_DOMAIN as string | undefined;
  if (forced) return forced;
  const host = window.location.hostname;
  if (host === 'localhost' || host.endsWith('.localhost') || /^[\d.]+$/.test(host) || host.includes(':')) return '';
  const parts = host.split('.');
  return parts.length >= 2 ? '.' + parts.slice(-2).join('.') : '';
}

function write(value: string, maxAge: number) {
  const domain = cookieDomain();
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax${domain ? `; Domain=${domain}` : ''}${secure}`;
}

export function readSharedToken(): string | null {
  try {
    const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]*)`));
    return match && match[1] ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

export function writeSharedToken(token: string) {
  try {
    write(encodeURIComponent(token), MAX_AGE);
  } catch {
    /* cookies indisponibles : la connexion reste propre à cette application */
  }
}

export function clearSharedToken() {
  try {
    write('', 0);
  } catch {
    /* ignore */
  }
}

/** Adresse du créateur de visuels : canva.europe-insoumise.org, ou le port 4300 (dev) / 8081 (prod) en local. */
export function canvaUrl(): string {
  const forced = import.meta.env.VITE_CANVA_URL as string | undefined;
  if (forced) return forced;
  const { protocol, hostname, port } = window.location;
  if (!cookieDomain()) return `${protocol}//${hostname}:${port === '8080' ? '8081' : '4300'}/`;
  return 'https://canva.europe-insoumise.org/';
}

/**
 * Lien vers le créateur de visuels qui garde la connexion même si les deux applications ne sont pas sur le même
 * domaine (cookie non partagé) : le jeton passe dans le fragment de l'adresse (#auth=…), jamais envoyé au serveur ;
 * l'app le range puis l'efface de l'adresse. `site` : adresse du site, pour le lien de retour.
 */
export function canvaLink(token: string | null): string {
  const params = new URLSearchParams({ site: window.location.origin });
  if (token) params.set('auth', token);
  return `${canvaUrl()}#${params}`;
}
