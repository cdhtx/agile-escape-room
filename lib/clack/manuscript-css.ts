import { FONT_CHOICES } from './schema'
import type { FontSetting } from './types'

/**
 * Typography shared by the editor, page thumbnails and print output.
 * Rule: no margin-top on any block. Breaks are measured at border-box tops, and
 * print engines keep top margins after forced breaks, which would desync layout.
 */
export function fontFaceCss(base = ''): string {
  const f = (weight: number, style: string, file: string) => `@font-face{font-family:"Courier Prime";font-style:${style};font-weight:${weight};font-display:block;src:url(${base}/clack/fonts/${file}.woff2) format("woff2"),url(${base}/clack/fonts/${file}.woff) format("woff");}`
  return [
    f(400, 'normal', 'courier-prime-latin-400-normal'),
    f(400, 'italic', 'courier-prime-latin-400-italic'),
    f(700, 'normal', 'courier-prime-latin-700-normal'),
    f(700, 'italic', 'courier-prime-latin-700-italic'),
  ].join('\n')
}

export function fontStack(family: string): string {
  const known = FONT_CHOICES.find((c) => c.family === family)
  return known ? known.css : `"${family.replace(/"/g, '')}", "Courier Prime", monospace`
}

export function manuscriptVars(font: FontSetting): Record<string, string> {
  return { '--clack-font': fontStack(font.family), '--clack-size': `${font.size}pt` }
}

export function manuscriptCss(s: string): string {
  return `
${s}{font-family:var(--clack-font);font-size:var(--clack-size);line-height:1.5;text-align:left;font-weight:400;font-style:normal;letter-spacing:normal;color:var(--clack-ink,#1b1a17);white-space:pre-wrap;overflow-wrap:break-word;word-wrap:break-word;font-variant-ligatures:none;font-kerning:none;-webkit-font-smoothing:antialiased;outline:none;tab-size:4}
${s} p,${s} h1,${s} h2,${s} h3{margin:0}
${s} p{margin-bottom:0.75em}
${s} h1{font-size:1.5em;line-height:1.3;font-weight:700;padding-top:0.5em;margin-bottom:1em}
${s} h2{font-size:1.2em;line-height:1.35;font-weight:700;padding-top:0.25em;margin-bottom:0.6em}
${s} h3{font-size:1em;line-height:1.5;font-weight:700;font-style:italic;margin-bottom:0.5em}
${s} strong{font-weight:700}
${s} em{font-style:italic}
${s} u{text-decoration:underline;text-underline-offset:0.15em}
${s} .clack-scene-break{display:block;text-align:center;letter-spacing:0;margin:0 0 0.75em;user-select:none;cursor:default}
${s} .clack-page-break{display:block;height:1.5em;margin:0 0 0.75em;position:relative;user-select:none;cursor:default}
${s} .clack-gap{display:block;width:auto;pointer-events:none;user-select:none}
`
}
