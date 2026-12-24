/** The port of the built site in the tests. A second checkout sets its own port. */
export const SITE_PORT = Number(process.env['E2E_SITE_PORT'] ?? 4173)
