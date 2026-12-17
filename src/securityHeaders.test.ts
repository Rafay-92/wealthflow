import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * The Content Security Policy lives in two places: a <meta> tag added by
 * vite.config.ts (works on any host) and a real HTTP header in vercel.json
 * (stronger: it also supports frame-ancestors). These tests stop them drifting apart.
 */
function directives(policy: string): Map<string, string> {
  return new Map(
    policy
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const [name = '', ...values] = d.split(/\s+/)
        return [name, values.join(' ')] as const
      }),
  )
}

const viteConfig = readFileSync('vite.config.ts', 'utf8')
const metaPolicy = [...viteConfig.matchAll(/^\s*"([a-z-]+ [^"]+)",$/gm)].map((m) => m[1]).join('; ')
const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
  headers: { source: string; headers: { key: string; value: string }[] }[]
}
const allPages = vercel.headers.find((h) => h.source === '/(.*)')?.headers ?? []
const header = (key: string) => allPages.find((h) => h.key === key)?.value

describe('security headers (vercel.json)', () => {
  it('found the policy in vite.config.ts', () => {
    expect(directives(metaPolicy).get('connect-src')).toBe("'self'")
  })

  it('sends the same CSP as the <meta> tag, plus frame-ancestors', () => {
    const headerPolicy = directives(header('Content-Security-Policy') ?? '')
    for (const [name, value] of directives(metaPolicy)) {
      expect(headerPolicy.get(name), name).toBe(value)
    }
    expect(headerPolicy.get('frame-ancestors')).toBe("'none'")
    expect(headerPolicy.size).toBe(directives(metaPolicy).size + 1)
  })

  it('blocks framing, MIME sniffing and referrer leaks', () => {
    expect(header('X-Frame-Options')).toBe('DENY')
    expect(header('X-Content-Type-Options')).toBe('nosniff')
    expect(header('Referrer-Policy')).toBe('no-referrer')
    expect(header('Strict-Transport-Security')).toMatch(/max-age=\d{8,}/)
  })
})
