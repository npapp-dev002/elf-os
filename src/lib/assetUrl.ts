/** Resolve bundled public artwork for local, root-domain, and project-subpath hosting. */
export function assetUrl(path: string, base = import.meta.env.BASE_URL): string {
  const prefix = base.endsWith('/') ? base : `${base}/`
  return `${prefix}${path.replace(/^\/+/, '')}`
}
