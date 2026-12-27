// The security headers Vercel sends with every page and asset (vercel.json). Run with: npm test
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'

interface HeaderRule {
  source: string
  headers: { key: string; value: string }[]
}

const config = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')) as {
  headers: HeaderRule[]
}

/** Vercel's source pattern as a regular expression: these use only groups and plain regex. */
const matches = (source: string, path: string) => new RegExp(`^${source}$`).test(path)

/** Every header Vercel would send for a path, failing if two rules set the same one. */
function headersFor(path: string): Record<string, string> {
  const found: Record<string, string> = {}
  for (const rule of config.headers) {
    if (!matches(rule.source, path)) continue
    for (const { key, value } of rule.headers) {
      assert.ok(!(key in found), `${key} is set twice for ${path}`)
      found[key] = value
    }
  }
  return found
}

const PAGES = ['/', '/index.html', '/assets/index-abc123.js', '/assets/index-abc123.css', '/draco/draco_decoder.wasm', '/favicon.svg']
const PDF = '/assets/Resume-Bu-PXynp.pdf'

describe('Vercel security headers', () => {
  test('every page and asset gets nosniff, a strict referrer policy and a permissions policy', () => {
    for (const path of [...PAGES, PDF]) {
      const headers = headersFor(path)
      assert.equal(headers['X-Content-Type-Options'], 'nosniff', path)
      assert.equal(headers['Referrer-Policy'], 'strict-origin-when-cross-origin', path)
      assert.ok(headers['Permissions-Policy'], path)
    }
  })

  test('no page can be framed by any site', () => {
    for (const path of PAGES) assert.equal(headersFor(path)['X-Frame-Options'], 'DENY', path)
  })

  test("the resume PDF can be shown only in the site's own viewer", () => {
    // The desktop's preview shows it in an <object> on the same site; DENY would blank it
    assert.equal(headersFor(PDF)['X-Frame-Options'], 'SAMEORIGIN')
  })

  test('the microphone is allowed for the site itself only; capabilities it never uses are off', () => {
    const policy = headersFor('/')['Permissions-Policy']
    const features = Object.fromEntries(policy.split(/,\s*/).map((entry) => entry.split('=') as [string, string]))
    assert.equal(features.microphone, '(self)')
    for (const unused of ['camera', 'geolocation', 'payment', 'usb', 'display-capture']) {
      assert.equal(features[unused], '()', unused)
    }
  })

  test('no Content Security Policy yet: it needs checking against the 3D scene first', () => {
    for (const rule of config.headers) {
      for (const { key } of rule.headers) assert.notEqual(key.toLowerCase(), 'content-security-policy')
    }
  })
})
