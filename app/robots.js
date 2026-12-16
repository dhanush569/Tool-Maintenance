// Private internal tool: ask search engines not to index any page.
export default function robots() {
  return { rules: { userAgent: '*', disallow: '/' } };
}