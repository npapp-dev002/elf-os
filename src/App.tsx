import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, Bell, BookOpen, Check, CheckCheck, ChevronRight, Coffee, Compass, Gamepad2, Gift, Heart, LayoutDashboard, Menu, Search, Settings2, ShieldCheck, Snowflake, Sparkles, Users, X } from 'lucide-react'
import { createInitialState, STAGE_LABELS } from './data'
import { advanceBatch, createBatch } from './lib/workspace'
import { assetUrl } from './lib/assetUrl'
import { useWorkspace } from './hooks/useWorkspace'
import type { NewBatchInput, Page, ToyBatch } from './types'
import { Dashboard } from './components/Dashboard'
import { Workshop } from './components/Workshop'
import { WishMap } from './components/WishMap'
import { ElfTeam } from './components/ElfTeam'
import { Settings } from './components/Settings'
import { Dialog } from './components/Dialog'
import { CreateBatch } from './components/CreateBatch'
import { BatchDetail } from './components/BatchDetail'
import { CommandPalette } from './components/CommandPalette'

const Minigame = lazy(() => import('./components/Minigame'))

type Modal = 'create' | 'notifications' | 'briefing' | 'cocoa' | 'profile' | 'reset' | null
const NAV_ITEMS = [
  { page: 'overview' as const, label: 'Overview', icon: LayoutDashboard },
  { page: 'workshop' as const, label: 'Toy workshop', icon: Gift },
  { page: 'wishes' as const, label: 'Wish map', icon: Compass },
  { page: 'team' as const, label: 'Elf team', icon: Users },
]
const PAGE_NAMES: Record<Page, string> = { overview: 'Overview', workshop: 'Toy workshop', wishes: 'Wish map', team: 'Elf team', minigame: 'Minigame', settings: 'Settings' }
const NOTICES = [
  { id: 'notice-1', title: 'New wishes have landed', text: '180 little dreams from Tokyo are ready for the workshop. The Moonbeam rocket batch is waiting for a maker.', time: '8 minutes ago', icon: Gift, color: 'mint' },
  { id: 'notice-2', title: 'Rudolph gives the green light', text: 'Navigation lights passed their morning check. The sleigh is 86% ready for its big night.', time: '24 minutes ago', icon: Compass, color: 'gold' },
  { id: 'notice-3', title: 'A cocoa break is calling', text: 'Join the elves at the Cocoa Corner at 15:00. Peppermint marshmallows are on the house.', time: '1 hour ago', icon: Coffee, color: 'berry' },
]

function pageFromHash(): Page {
  const page = window.location.hash.replace('#', '')
  return Object.hasOwn(PAGE_NAMES, page) ? page as Page : 'overview'
}

function playChime() {
  try {
    const context = new AudioContext()
    ;[659.25, 987.77].forEach((frequency, index) => {
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      const start = context.currentTime + index * 0.1
      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(0.045, start + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3)
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start(start)
      oscillator.stop(start + 0.3)
      if (index === 1) oscillator.onended = () => { void context.close() }
    })
  } catch { /* The workshop also works perfectly in a quiet browser. */ }
}

export function App() {
  const { state, setState, saved } = useWorkspace()
  const [page, setPage] = useState<Page>(pageFromHash)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [modal, setModal] = useState<Modal>(null)
  const [commandOpen, setCommandOpen] = useState(false)
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null)
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null)
  const [noticesRead, setNoticesRead] = useState(false)
  const [workshopKey, setWorkshopKey] = useState(0)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const menuRef = useRef<HTMLButtonElement>(null)
  const sidebarRef = useRef<HTMLElement>(null)
  const selectedBatch = state.batches.find((batch) => batch.id === selectedBatchId)

  const notify = useCallback((message: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    setToast({ id: Date.now(), message })
    toastTimer.current = setTimeout(() => setToast(null), 5500)
    if (state.preferences.sound) playChime()
  }, [state.preferences.sound])

  const navigate = useCallback((next: Page) => {
    setPage(next)
    if (window.location.hash !== `#${next}`) window.location.hash = next
    setMobileOpen(false)
    setCommandOpen(false)
    setModal(null)
    setSelectedBatchId(null)
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [])

  useEffect(() => {
    function syncPage() {
      setPage(pageFromHash())
      setMobileOpen(false)
      setModal(null)
      setCommandOpen(false)
      setSelectedBatchId(null)
      window.scrollTo({ top: 0, behavior: 'auto' })
    }
    function keyboard(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setModal(null)
        setSelectedBatchId(null)
        setCommandOpen((open) => !open)
        setMobileOpen(false)
      }
    }
    window.addEventListener('hashchange', syncPage)
    window.addEventListener('keydown', keyboard)
    return () => {
      window.removeEventListener('hashchange', syncPage)
      window.removeEventListener('keydown', keyboard)
    }
  }, [])

  useEffect(() => {
    document.title = `${PAGE_NAMES[page]} · ElfOS`
  }, [page])

  useEffect(() => () => { if (toastTimer.current) clearTimeout(toastTimer.current) }, [])

  useEffect(() => {
    if (!mobileOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const previousFocus = document.activeElement as HTMLElement | null
    sidebarRef.current?.querySelector<HTMLElement>('a[aria-current="page"], button')?.focus()
    function keyboard(event: KeyboardEvent) {
      if (event.key === 'Escape') { setMobileOpen(false); menuRef.current?.focus() }
      if (event.key !== 'Tab') return
      const elements = Array.from(sidebarRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? [])
      if (!elements.length) return
      const first = elements[0]
      const last = elements[elements.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    window.addEventListener('keydown', keyboard)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', keyboard)
      previousFocus?.focus()
    }
  }, [mobileOpen])

  function inspect(batch: ToyBatch) { setCommandOpen(false); setModal(null); setSelectedBatchId(batch.id) }
  function progressBatch(id: string) {
    const batch = state.batches.find((item) => item.id === id)
    if (!batch || batch.stage === 'ready') return
    const updated = advanceBatch(batch)
    setState((current) => ({ ...current, batches: current.batches.map((item) => item.id === id ? advanceBatch(item) : item) }))
    notify(updated.stage === 'ready' ? `${batch.name} is sleigh-ready. A little more Christmas magic!` : `${batch.name} moved to ${STAGE_LABELS[updated.stage].toLowerCase()}.`)
  }
  function submitBatch(input: NewBatchInput) {
    const batch = createBatch(input, state.batches)
    setState((current) => ({ ...current, batches: [batch, ...current.batches] }))
    setWorkshopKey((key) => key + 1)
    navigate('workshop')
    notify(`${batch.name} batch created. Let the little magic begin!`)
  }
  function toggleTask(id: string) {
    const task = state.tasks.find((item) => item.id === id)
    setState((current) => ({ ...current, tasks: current.tasks.map((item) => item.id === id ? { ...item, done: !item.done } : item) }))
    if (task && !task.done) notify('One less thing on your nice list. Nicely done, Juniper!')
  }
  function openModal(next: Exclude<Modal, null>) { setMobileOpen(false); setSelectedBatchId(null); setCommandOpen(false); setModal(next) }

  return (
    <div className={`app-shell${state.preferences.compact ? ' app-shell--compact' : ''}`}>
      <a className="skip-link" href="#main-content" onClick={(event) => { event.preventDefault(); document.getElementById('main-content')?.focus() }}>Skip to content</a>
      {mobileOpen && <button type="button" className="sidebar-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <aside ref={sidebarRef} className={`sidebar${mobileOpen ? ' sidebar--open' : ''}`} aria-label="Workspace sidebar">
        <a className="brand" href="#overview" aria-label="ElfOS home" onClick={(event) => { event.preventDefault(); navigate('overview') }}>
          <img src={assetUrl('brand/elfos-mark-light.svg')} alt="" className="brand-mark" />
          <span>elf<span className="brand-os">OS</span><span className="brand-dot">.</span></span>
        </a>
        <button type="button" className="sidebar-mobile-close icon-button" aria-label="Close menu" onClick={() => setMobileOpen(false)}><X size={20} aria-hidden="true" /></button>
        <div className="workspace-tag"><span className="live-dot" />NORTH POLE HQ<ChevronRight size={13} aria-hidden="true" /></div>
        <div className="sidebar-section-label">YOUR WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {NAV_ITEMS.map(({ page: target, label, icon: Icon }) => <div key={target} className="nav-row">
            <a href={`#${target}`} className={`nav-item${page === target ? ' nav-item--active' : ''}`} aria-current={page === target ? 'page' : undefined} aria-label={label} title={label} onClick={(event) => { event.preventDefault(); navigate(target) }}>
              <Icon size={19} strokeWidth={1.65} aria-hidden="true" /><span className="nav-label">{label}</span>
            </a>
            {target === 'workshop' && <span className={`nav-count${page === target ? ' nav-count--active' : ''}`} aria-hidden="true">{state.batches.length}</span>}
          </div>)}
        </nav>
        <div className="sidebar-section-label sidebar-section-label--second">A LITTLE EXTRA MAGIC</div>
        <nav className="sidebar-nav" aria-label="More workspace tools">
          <button type="button" className={`nav-item${modal === 'briefing' ? ' nav-item--active' : ''}`} aria-label="Daily briefing" onClick={() => openModal('briefing')}><BookOpen size={19} strokeWidth={1.65} aria-hidden="true" /><span className="nav-label">Daily briefing</span><span className="nav-new-dot" /></button>
          <a href="#minigame" className={`nav-item${page === 'minigame' ? ' nav-item--active' : ''}`} aria-current={page === 'minigame' ? 'page' : undefined} aria-label="Minigame" onClick={(event) => { event.preventDefault(); navigate('minigame') }}><Gamepad2 size={19} strokeWidth={1.65} aria-hidden="true" /><span className="nav-label">Minigame</span></a>
          <a href="#settings" className={`nav-item${page === 'settings' ? ' nav-item--active' : ''}`} aria-current={page === 'settings' ? 'page' : undefined} aria-label="Settings" onClick={(event) => { event.preventDefault(); navigate('settings') }}><Settings2 size={19} strokeWidth={1.65} aria-hidden="true" /><span className="nav-label">Settings</span></a>
        </nav>
        <div className="sidebar-bottom">
          <div className="countdown-card">
            <Snowflake className="countdown-snowflake" size={57} strokeWidth={0.8} aria-hidden="true" />
            <span className="countdown-label">THE COUNTDOWN IS ON</span>
            <p><strong>10</strong><span>days until<br />Christmas</span></p>
            <div className="countdown-track"><span /></div>
            <small>A world of wonder is waiting.</small>
          </div>
          <button type="button" className="cocoa-link" aria-label="Cocoa corner. A moment for yourself." onClick={() => openModal('cocoa')}><span className="cocoa-icon"><Coffee size={20} strokeWidth={1.5} aria-hidden="true" /></span><span><strong>Cocoa corner</strong>{' '}<small>A moment for yourself</small></span><ArrowRight size={14} aria-hidden="true" /></button>
          <div className="sidebar-system-status"><span className="live-dot" /><span>All systems merry</span><span>v1.0</span></div>
        </div>
      </aside>

      <div className="app-body" inert={mobileOpen ? true : undefined}>
        <header className="topbar">
          <div className="topbar-left">
            <button ref={menuRef} type="button" className="icon-button mobile-menu" aria-label="Open navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Menu size={21} aria-hidden="true" /></button>
            <div className="breadcrumb"><Snowflake size={18} strokeWidth={1.4} aria-hidden="true" /><span>Workspace</span><ChevronRight size={13} aria-hidden="true" /><strong>{PAGE_NAMES[page]}</strong></div>
          </div>
          <div className="topbar-actions">
            <button type="button" className="search-trigger" title="Search ElfOS (⌘K / Ctrl+K)" onClick={() => { setModal(null); setSelectedBatchId(null); setCommandOpen(true) }}><Search size={17} strokeWidth={1.7} aria-hidden="true" /><span className="search-label">Search ElfOS</span><span className="search-shortcut" aria-hidden="true">⌘ K</span></button>
            <div className="topbar-divider" />
            <button type="button" className="notification-trigger icon-button" aria-label="Notifications" onClick={() => openModal('notifications')}><Bell size={19} strokeWidth={1.7} aria-hidden="true" />{!noticesRead && <span className="notification-dot" />}</button>
            <button type="button" className="profile-trigger" aria-label="JE · Juniper’s profile" onClick={() => openModal('profile')}><span className="profile-avatar" aria-hidden="true">JE<span /></span></button>
          </div>
        </header>
        <main id="main-content" className="main-content" tabIndex={-1}>
          {page === 'overview' && <Dashboard batches={state.batches} tasks={state.tasks} onToggleTask={toggleTask} onOpenWorkshop={() => navigate('workshop')} onInspect={inspect} onPlanRoute={() => navigate('wishes')} onOpenBriefing={() => openModal('briefing')} />}
          {page === 'workshop' && <Workshop key={workshopKey} batches={state.batches} onAdvance={progressBatch} onCreate={() => openModal('create')} onInspect={inspect} />}
          {page === 'wishes' && <WishMap onNotify={notify} />}
          {page === 'team' && <ElfTeam onNotify={notify} />}
          {page === 'minigame' && <Suspense fallback={<section className="page-heading"><h1>Snowline Chase</h1><p role="status">Loading the arcade module. Your 3D city will follow…</p><progress aria-label="Arcade module loading" /></section>}><Minigame overlayOpen={Boolean(modal || commandOpen || selectedBatchId || mobileOpen)} /></Suspense>}
          {page === 'settings' && <Settings preferences={state.preferences} saved={saved} onPreferencesChange={(preferences) => setState((current) => ({ ...current, preferences }))} onReset={() => openModal('reset')} />}
          <footer className="page-footer"><span><Heart size={12} strokeWidth={1.7} aria-hidden="true" />Made with a little North Pole magic.</span><span><span className={`save-indicator${saved ? '' : ' save-indicator--warning'}`} />{saved ? 'Demo workspace · Saved on this device' : 'Demo workspace · Changes kept for this session'}</span></footer>
        </main>
        {state.preferences.snow && <div className="snowfall" aria-hidden="true">{Array.from({ length: 14 }, (_, index) => <span key={index} style={{ left: `${(index * 7.13) % 100}%`, animationDelay: `${-index * 2.7}s`, animationDuration: `${18 + index % 5 * 4}s`, width: `${2 + index % 3}px`, height: `${2 + index % 3}px` }} />)}</div>}
      </div>

      <div className="toast-region" aria-live="polite" aria-atomic="true">
        {toast && <div key={toast.id} className="toast" role="status"><span className="toast-icon"><Check size={17} aria-hidden="true" /></span><p>{toast.message}</p><button type="button" aria-label="Dismiss notification" onClick={() => setToast(null)}><X size={15} aria-hidden="true" /></button></div>}
      </div>

      {commandOpen && <CommandPalette batches={state.batches} onClose={() => setCommandOpen(false)} onNavigate={navigate} onInspect={inspect} />}
      {selectedBatch && <BatchDetail batch={selectedBatch} onAdvance={progressBatch} onClose={() => setSelectedBatchId(null)} />}
      {modal === 'create' && <CreateBatch onClose={() => setModal(null)} onSubmit={submitBatch} />}
      {modal === 'notifications' && <Dialog title="Notifications" eyebrow="THE LATEST FROM THE POLE" onClose={() => setModal(null)}>
        <div className="notification-summary"><span>{noticesRead ? 'You’re all caught up.' : '3 little things to keep you in the loop.'}</span><button type="button" disabled={noticesRead} onClick={() => { setNoticesRead(true); notify('All caught up. The Pole is in good hands!') }}><CheckCheck size={15} aria-hidden="true" />{noticesRead ? 'All read' : 'Mark all read'}</button></div>
        <div className="notice-list">{NOTICES.map(({ id, title, text, time, icon: Icon, color }) => <article className="notice" key={id}><span className={`notice-icon notice-icon--${color}`}><Icon size={20} strokeWidth={1.6} aria-hidden="true" /></span><div><h3>{title}</h3><p>{text}</p><time>{time}</time></div>{!noticesRead && <span className="notice-unread" />}</article>)}</div>
        <button type="button" className="button button--primary button--full" onClick={() => { setNoticesRead(true); navigate('workshop') }}>Back to making magic<ArrowRight size={16} aria-hidden="true" /></button>
      </Dialog>}
      {modal === 'briefing' && <Dialog title="A very merry morning briefing" eyebrow="THE NORTH POLE POST · DEC 14" onClose={() => setModal(null)} wide>
        <div className="briefing-banner"><Sparkles size={24} strokeWidth={1.4} aria-hidden="true" /><p>The Pole is humming.<br /><strong>And you’re a big part of the magic.</strong></p></div>
        <div className="briefing-sections"><article><span className="eyebrow">01 · ON THE WORKSHOP FLOOR</span><h3>Small stitches, big smiles</h3><p>The Polar cuddle bears are coming along beautifully. Priority today: send the Starlight Express through quality before the 16:00 packing run.</p></article><article><span className="eyebrow">02 · FROM THE SLEIGH HANGAR</span><h3>A nose for navigation</h3><p>Rudolph’s lights are checked, the runners are polished, and the sleigh is 86% ready. There’s still time to find a kinder route for the reindeer.</p></article><article><span className="eyebrow">03 · A LITTLE SOMETHING FOR YOU</span><h3>Meet us at the Cocoa Corner</h3><p>15:00. Warm mugs. Peppermint marshmallows. No agenda. Great Christmas magic begins with elves who feel good.</p></article></div>
        <div className="dialog-actions"><button type="button" className="button button--secondary" onClick={() => setModal(null)}>Lovely, thank you</button><button type="button" className="button button--primary" onClick={() => navigate('workshop')}>To the workshop<ArrowRight size={16} aria-hidden="true" /></button></div>
      </Dialog>}
      {modal === 'cocoa' && <Dialog title="You can’t pour from an empty mug." eyebrow="WELCOME TO THE COCOA CORNER" onClose={() => setModal(null)} className="cocoa-dialog">
        <div className="cocoa-breath"><div><Coffee size={48} strokeWidth={1.15} aria-hidden="true" /></div></div>
        <p className="cocoa-instruction">Breathe in. Breathe out. Let the little things wait.</p><p className="dialog-description">Even the most magical makers need a moment. Take a slow breath with the circle, relax your shoulders, and imagine a very good cup of cocoa.</p>
        <button type="button" className="button button--primary button--full" onClick={() => { setModal(null); notify('A warmer heart makes better magic. Welcome back, Juniper!') }}><Heart size={16} aria-hidden="true" />I’m recharged</button>
      </Dialog>}
      {modal === 'profile' && <Dialog title="Juniper Evergreen" eyebrow="A MAKER OF LITTLE WONDERS" onClose={() => setModal(null)}>
        <div className="profile-card"><span className="profile-large-avatar">JE</span><h3>Senior Toymaker</h3><p>Plush toys · North Pole HQ</p><span className="profile-status"><span className="live-dot" />Crafting a little Christmas magic</span></div><p className="dialog-description">This is a friendly, account-free demo workspace. {saved ? 'Your checklist, batches, and preferences are saved only in this browser.' : 'Browser storage is unavailable, so your checklist, batches, and preferences are kept for this session only.'}</p><button type="button" className="button button--primary button--full" onClick={() => navigate('team')}><Users size={17} aria-hidden="true" />Meet your fellow elves<ArrowRight size={15} aria-hidden="true" /></button>
      </Dialog>}
      {modal === 'reset' && <Dialog title="A fresh sprinkle of magic?" eyebrow="RESET THIS DEMO WORKSPACE" onClose={() => setModal(null)}>
        <div className="reset-icon"><ShieldCheck size={35} strokeWidth={1.3} aria-hidden="true" /></div><p className="dialog-description">This will restore the original toy batches, checklist, and preferences. Only ElfOS data in this browser is affected. Your new batches and progress will be removed.</p><div className="dialog-actions"><button type="button" className="button button--secondary" onClick={() => setModal(null)}>Keep my magic</button><button type="button" className="button button--danger" onClick={() => { setState(createInitialState()); setNoticesRead(false); setWorkshopKey((key) => key + 1); navigate('overview'); notify('A fresh start. Your demo workshop is reset!') }}>Reset demo data</button></div>
      </Dialog>}
    </div>
  )
}
