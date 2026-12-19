import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const APP_ROOT = path.resolve(__dirname, '../..')
const SRC_ROOT = path.resolve(__dirname, '..')

function readAppFile(relPath: string): string {
  return fs.readFileSync(path.join(APP_ROOT, relPath), 'utf8')
}

function collectVueFiles(relDirs: string[], excludeBasenames: string[] = []): string[] {
  const excluded = new Set(excludeBasenames)
  const results: string[] = []
  for (const relDir of relDirs) {
    const absDir = path.join(SRC_ROOT, relDir)
    if (!fs.existsSync(absDir)) continue
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.vue')) continue
      if (excluded.has(entry.name)) continue
      results.push(path.join(absDir, entry.name))
    }
  }
  return results.sort()
}

function extractCssBlock(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = css.match(new RegExp(`${escaped}\\s*\\{([\\s\\S]*?)\\}`, 'm'))
  return match?.[1] ?? ''
}

describe('SeatMark v3 Design System guard', () => {
  const mainCss = readAppFile('src/assets/main.css')
  const indexHtml = readAppFile('index.html')
  const designDoc = readAppFile('DESIGN.md')

  it('locks the 3-layer token contract in main.css and index.html', () => {
    const requiredTokens = [
      '--color-brand-50: #eff6ff;',
      '--color-brand-600: #2563eb;',
      '--color-brand-700: #1d4ed8;',
      '--color-canvas: #eaeef3;',
      '--color-stage: #f4f5f7;',
      '--shadow-card:',
      '--shadow-card-hover:',
      '--shadow-paper:',
      '--shadow-float:',
      '--shadow-pop:',
      '--bg-page: #fafbfc;',
      '--bg-surface: #ffffff;',
      '--border-hairline:',
      '--border-subtle:',
      '--border-control:',
      '--border-control-hover:',
      '--radius-control: 0.5rem;',
      '--radius-surface: 0.75rem;',
      '--radius-overlay: 1rem;',
      '--control-h-xs: 1.75rem;',
      '--control-h-sm: 2rem;',
      '--control-h-md: 2.25rem;',
      '--control-h-lg: 2.75rem;',
      '--modal-backdrop:',
    ]

    for (const token of requiredTokens) {
      expect(mainCss, `missing token in main.css: ${token}`).toContain(token)
    }

    expect(indexHtml).toContain('<meta name="theme-color" content="#2563eb" />')
    expect(designDoc).toContain('#2563eb')
    expect(designDoc).toContain('--border-hairline')
    expect(designDoc).toContain('.surface-popover')
    expect(designDoc).toContain('.surface-modal')
  })

  it('keeps regular buttons and inputs strictly flat (zero shadow tokens)', () => {
    const flatSelectors = [
      '.btn',
      '.btn-primary',
      '.btn-secondary',
      '.btn-ghost',
      '.btn-danger',
      '.btn-icon',
      '.input-field',
    ]

    for (const selector of flatSelectors) {
      const body = extractCssBlock(mainCss, selector)
      expect(body.length, `expected CSS block for ${selector}`).toBeGreaterThan(0)
      expect(body, `${selector} must stay flat without shadows`).not.toMatch(/\bshadow-|\bbox-shadow\s*:/)
    }

    for (const primitive of ['.btn-xs', '.btn-sm', '.btn-md', '.btn-lg', '.input-field-sm', '.surface-popover', '.surface-modal', '.modal-backdrop']) {
      expect(mainCss, `missing component primitive ${primitive}`).toContain(`${primitive} {`)
    }
  })

  it('blocks shadow/backdrop/border/hover drift across production UI components and views', () => {
    const files = collectVueFiles(
      ['components/ui', 'components/studio', 'components/designer', 'views'],
      ['WatermarkLabView.vue'],
    )
    expect(files.length).toBeGreaterThan(20)

    const violations: string[] = []
    const rules: Array<{ name: string; pattern: RegExp }> = [
      {
        name: 'raw Tailwind shadow (use semantic shadow-card/float/pop/paper or keep flat)',
        pattern: /\bshadow-(?:xs|sm|md|lg|xl|2xl)\b/,
      },
      {
        name: 'legacy unblurred modal backdrop (use .modal-backdrop)',
        pattern: /\bbg-slate-900\/40\b/,
      },
      {
        name: 'raw translucent ink border (use --border-hairline / --border-subtle)',
        pattern: /\bborder-slate-900\/\[0\.0[678]\]/,
      },
      {
        name: 'no-op hover:text-slate-600 on text-slate-600 element',
        pattern: /\btext-slate-600\b[^"'\n]*\bhover:text-slate-600\b/,
      },
    ]

    for (const absPath of files) {
      const rel = path.relative(SRC_ROOT, absPath).replace(/\\/g, '/')
      const lines = fs.readFileSync(absPath, 'utf8').split(/\r?\n/)
      lines.forEach((line, idx) => {
        for (const rule of rules) {
          if (rule.pattern.test(line)) {
            violations.push(`${rel}:${idx + 1} [${rule.name}] -> ${line.trim()}`)
          }
        }
      })
    }

    expect(violations).toEqual([])
  })
})
