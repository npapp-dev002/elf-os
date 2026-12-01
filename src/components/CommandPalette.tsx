import { useRef, useState } from 'react'
import { ArrowUpRight, Compass, Gamepad2, Gift, LayoutDashboard, Search, Settings2, Users, X } from 'lucide-react'
import type { Page, ToyBatch } from '../types'
import { STAGE_LABELS } from '../data'
import { Dialog } from './Dialog'

interface CommandPaletteProps {
  batches: ToyBatch[]
  onNavigate: (page: Page) => void
  onInspect: (batch: ToyBatch) => void
  onClose: () => void
}

const PAGES = [
  { page: 'overview' as const, name: 'Overview', subtitle: 'Your daily dose of North Pole magic', icon: LayoutDashboard },
  { page: 'workshop' as const, name: 'Toy workshop', subtitle: 'From a little idea to a lovely gift', icon: Gift },
  { page: 'wishes' as const, name: 'Wish map', subtitle: 'A world of Christmas destinations', icon: Compass },
  { page: 'team' as const, name: 'Elf team', subtitle: 'The makers behind the magic', icon: Users },
  { page: 'minigame' as const, name: 'Minigame', subtitle: 'Snowline Chase · 3D driving, goblin hunts, and Rolex gifts', icon: Gamepad2 },
  { page: 'settings' as const, name: 'Settings', subtitle: 'Make the workshop your own', icon: Settings2 },
]

export function CommandPalette({ batches, onNavigate, onInspect, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState('')
  const resultsRef = useRef<HTMLDivElement>(null)
  const needle = query.trim().toLowerCase()
  const pages = PAGES.filter((item) => `${item.name} ${item.subtitle}`.toLowerCase().includes(needle))
  const toys = needle ? batches.filter((batch) => `${batch.name} ${batch.id} ${batch.destination} ${batch.elf}`.toLowerCase().includes(needle)).slice(0, 6) : batches.slice(0, 3)

  return (
    <Dialog title="Find a little magic" eyebrow="SEARCH YOUR NORTH POLE" onClose={onClose} className="command-dialog">
      <div className="command-search">
        <Search size={20} aria-hidden="true" />
        <label className="sr-only" htmlFor="global-search">Search everything</label>
        <input id="global-search" autoFocus data-dialog-autofocus type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search toys, elves, destinations…" autoComplete="off" onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); resultsRef.current?.querySelector<HTMLButtonElement>('button')?.focus() }
          if (e.key === 'Enter') { e.preventDefault(); resultsRef.current?.querySelector<HTMLButtonElement>('button')?.click() }
        }} />
        {query && <button className="icon-button" type="button" aria-label="Clear global search" onClick={() => setQuery('')}><X size={16} aria-hidden="true" /></button>}
      </div>
      <div ref={resultsRef} className="command-results" onKeyDown={(e) => {
        if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
        const buttons = Array.from(resultsRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
        if (index < 0 || !buttons.length) return
        e.preventDefault()
        buttons[(index + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length].focus()
      }}>
        {pages.length > 0 && <><p className="command-group-label">WORKSPACE</p>{pages.map(({ page, name, subtitle, icon: Icon }) => <button type="button" key={page} className="command-result" onClick={() => onNavigate(page)}><span className="command-result-icon"><Icon size={19} aria-hidden="true" /></span><span><strong>{name}</strong><small>{subtitle}</small></span><ArrowUpRight size={16} aria-hidden="true" /></button>)}</>}
        {toys.length > 0 && <><p className="command-group-label">{needle ? 'MATCHING TOY BATCHES' : 'ON THE WORKSHOP FLOOR'}</p>{toys.map((batch) => <button type="button" className="command-result" key={batch.id} onClick={() => onInspect(batch)}><span className="command-result-icon" style={{ backgroundColor: batch.color }}><Gift size={19} aria-hidden="true" /></span><span><strong>{batch.name}</strong><small>{batch.id} · {STAGE_LABELS[batch.stage]} · {batch.destination}</small></span><ArrowUpRight size={16} aria-hidden="true" /></button>)}</>}
        {pages.length === 0 && toys.length === 0 && <div className="command-empty"><Search size={30} strokeWidth={1.4} aria-hidden="true" /><h3>No magic found just yet</h3><p>Try a toy name, batch number, elf, or destination.</p></div>}
      </div>
      <div className="command-footer"><span><kbd>↑</kbd><kbd>↓</kbd> to explore <kbd>↵</kbd> to open</span><span><kbd>esc</kbd> to close</span></div>
    </Dialog>
  )
}
