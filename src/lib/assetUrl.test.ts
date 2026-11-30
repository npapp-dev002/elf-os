import { describe, expect, it } from 'vitest'
import { assetUrl } from './assetUrl'

describe('public asset URLs', () => {
  it.each([
    ['brand/elfos-mark.svg', '/', '/brand/elfos-mark.svg'],
    ['/brand/elfos-mark.svg', '/', '/brand/elfos-mark.svg'],
    ['illustrations/sleigh.svg', '/elf-os/', '/elf-os/illustrations/sleigh.svg'],
    ['/illustrations/sleigh.svg', '/elf-os/', '/elf-os/illustrations/sleigh.svg'],
    ['brand/og-card.png', '/elf-os', '/elf-os/brand/og-card.png'],
    ['//brand/elfos-mark.svg', '/elf-os/', '/elf-os/brand/elfos-mark.svg'],
    ['licenses/fonts-OFL.txt', '/elf-os/', '/elf-os/licenses/fonts-OFL.txt'],
    ['', '/elf-os/', '/elf-os/'],
  ])('resolves %s against %s', (path, base, expected) => {
    expect(assetUrl(path, base)).toBe(expected)
  })

  it('uses the local Vite base by default', () => {
    expect(assetUrl('brand/elfos-mark.svg')).toBe('/brand/elfos-mark.svg')
  })
})
