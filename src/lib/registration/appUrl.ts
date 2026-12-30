/** The public origin used in provider redirect URIs and emailed links (no trailing slash). */
export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://vendingconnector.com").replace(/\/$/, "");
}
