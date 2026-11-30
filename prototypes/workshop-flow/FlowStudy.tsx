import { useCallback, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  ExternalLink,
  Flag,
  FlaskConical,
  Gift,
  MapPin,
  Music2,
  PackageOpen,
  Palette,
  Puzzle,
  Rocket,
  RotateCcw,
  Search,
  Sparkles,
  TrainFront,
  TreePine,
  X,
} from 'lucide-react'
import { INITIAL_BATCHES, NEXT_STAGE_ACTION, STAGE_LABELS } from '../../src/data'
import type { BatchStage, ToyBatch } from '../../src/types'
import { advanceBatch, batchProgress, initials } from '../../src/lib/workspace'
import { BatchDetail } from '../../src/components/BatchDetail'
import wishIntake from './assets/wish-intake.svg'
import makerBench from './assets/maker-bench.svg'
import careCorner from './assets/care-corner.svg'
import sleighDock from './assets/sleigh-dock.svg'
import './FlowStudy.css'

const STATIONS: {
  stage: BatchStage
  nickname: string
  artwork: string
  description: string
}[] = [
  { stage: 'queued', nickname: 'Wish intake', artwork: wishIntake, description: 'Little wishes, lined up for their first bit of workshop magic.' },
  { stage: 'crafting', nickname: 'Maker’s bench', artwork: makerBench, description: 'Soft stitches, careful carving, and a little imagination in motion.' },
  { stage: 'quality', nickname: 'Care corner', artwork: careCorner, description: 'A thoughtful pause before these little wonders move along.' },
  { stage: 'ready', nickname: 'Sleigh dock', artwork: sleighDock, description: 'The last stop on this sample journey. No real deliveries are scheduled.' },
]

const CATEGORY_LABELS: Record<ToyBatch['category'], string> = {
  plush: 'Plush toys',
  wooden: 'Wooden toys',
  tech: 'Tech toys',
  creative: 'Creative kits',
}

const TOY_ICONS = {
  bear: Gift,
  train: TrainFront,
  rocket: Rocket,
  paint: Palette,
  music: Music2,
  puzzle: Puzzle,
}

interface PreviewNotice {
  message: string
  nextStage?: BatchStage
  batchId?: string
}

interface InspectionOrigin {
  element: HTMLButtonElement
  neighborId?: string
  kind: 'inspect' | 'action'
}

const formatNumber = (value: number) => value.toLocaleString('en-US')
const batchCount = (count: number) => `${count} ${count === 1 ? 'batch' : 'batches'}`

/** Keep the existing inspector live, while clearly identifying its sample-only context. */
function PreviewInspection({ batch, notice, onClose, onAdvance }: {
  batch: ToyBatch
  notice: PreviewNotice | null
  onClose: () => void
  onAdvance: (id: string) => void
}) {
  const [dialogElement, setDialogElement] = useState<HTMLDialogElement | null>(null)
  const captureDialog = useCallback((element: HTMLDivElement | null) => {
    setDialogElement(element?.querySelector<HTMLDialogElement>('dialog') ?? null)
  }, [])

  return (
    <div className="flow-detail" ref={captureDialog}>
      <BatchDetail batch={batch} onClose={onClose} onAdvance={onAdvance} />
      {dialogElement && createPortal(
        <>
          <div className="flow-detail-notice">
            <FlaskConical size={17} aria-hidden="true" />
            <p><strong>Concept preview · sample batch only.</strong> Moving this batch changes only this preview. It does not verify quality, schedule delivery, or update the live workshop.</p>
          </div>
          <p className="flow-detail-feedback" role="status" aria-live="polite" aria-atomic="true">
            {notice?.batchId === batch.id ? notice.message : ''}
          </p>
        </>,
        dialogElement,
      )}
    </div>
  )
}

function Conveyor() {
  return (
    <>
      <svg className="flow-conveyor" viewBox="0 0 1100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="flow-ribbon-gold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#efdca7" />
            <stop offset="0.45" stopColor="#dfc48b" />
            <stop offset="1" stopColor="#b99554" />
          </linearGradient>
        </defs>
        <path d="M 48 42 H 1052 V 64 H 48 Z" fill="#93723f" opacity="0.12" transform="translate(0 6)" />
        <path d="M 48 42 H 1052 V 64 H 48 Z" fill="url(#flow-ribbon-gold)" stroke="#b28b48" strokeWidth="1" />
        <path d="M 48 47 H 1052 M 48 59 H 1052" fill="none" stroke="#fff7d6" strokeWidth="1.5" opacity="0.65" />
        <path d="M 84 52 H 157 M 181 54 H 234 M 320 52 H 393 M 417 54 H 470 M 570 52 H 643 M 667 54 H 720 M 806 52 H 879 M 903 54 H 976" fill="none" stroke="#aa8446" strokeWidth="1" opacity="0.35" />
        {[280, 550, 820].map((x) => (
          <g key={x} transform={`translate(${x} 53)`}>
            <circle r="14" fill="#fff9e8" stroke="#c3a269" strokeWidth="1" />
            <path d="M -5 0 H 5 M 1 -4 L 5 0 L 1 4" fill="none" stroke="#85632d" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </g>
        ))}
      </svg>
      <svg className="flow-mobile-rail" viewBox="0 0 6 100" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="flow-rail-gold" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#d0b277" />
            <stop offset="0.5" stopColor="#ead4a3" />
            <stop offset="1" stopColor="#c6a568" />
          </linearGradient>
        </defs>
        <rect x="0.5" y="0.5" width="5" height="99" rx="2" fill="url(#flow-rail-gold)" stroke="#c7ab70" strokeWidth="0.75" />
      </svg>
    </>
  )
}

export function FlowStudy() {
  const [batches, setBatches] = useState<ToyBatch[]>(() => INITIAL_BATCHES.map((batch) => ({ ...batch })))
  const [selectedStage, setSelectedStage] = useState<BatchStage>('crafting')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState<'all' | ToyBatch['category']>('all')
  const [inspectedId, setInspectedId] = useState<string | null>(null)
  const [notice, setNotice] = useState<PreviewNotice | null>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const panelHeading = useRef<HTMLHeadingElement>(null)
  const inspectButtons = useRef<Record<string, HTMLButtonElement | null>>({})
  const actionButtons = useRef<Record<string, HTMLButtonElement | null>>({})
  const inspectionOrigin = useRef<InspectionOrigin | null>(null)

  const searchTerms = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const hasFilters = searchTerms.length > 0 || category !== 'all'
  const filteredBatches = batches.filter((batch) => {
    const searchable = `${batch.name} ${batch.id} ${batch.destination} ${batch.elf} ${CATEGORY_LABELS[batch.category]}`.toLowerCase()
    return (category === 'all' || batch.category === category) && searchTerms.every((term) => searchable.includes(term))
  })
  const stationBatches = filteredBatches.filter((batch) => batch.stage === selectedStage)
  const selectedStation = STATIONS.find((station) => station.stage === selectedStage)!
  const selectedIndex = STATIONS.findIndex((station) => station.stage === selectedStage)
  const stationQuantity = stationBatches.reduce((total, batch) => total + batch.quantity, 0)
  const filteredQuantity = filteredBatches.reduce((total, batch) => total + batch.quantity, 0)
  const inspectedBatch = batches.find((batch) => batch.id === inspectedId)

  function selectStation(stage: BatchStage) {
    setSelectedStage(stage)
    setNotice(null)
  }

  function inspectBatch(id: string, element: HTMLButtonElement, kind: InspectionOrigin['kind']) {
    const index = stationBatches.findIndex((batch) => batch.id === id)
    inspectionOrigin.current = {
      element,
      kind,
      neighborId: (stationBatches[index + 1] ?? stationBatches[index - 1])?.id,
    }
    setInspectedId(id)
    setNotice(null)
  }

  function closeInspection() {
    const origin = inspectionOrigin.current
    const fallbackId = stationBatches.find((batch) => batch.id === origin?.neighborId)?.id ?? stationBatches[0]?.id
    setInspectedId(null)
    requestAnimationFrame(() => {
      if (document.querySelector('dialog[open]')) return
      if (origin?.element.isConnected) {
        origin.element.focus({ preventScroll: true })
        return
      }
      const buttons = origin?.kind === 'action' ? actionButtons : inspectButtons
      const fallback = fallbackId ? buttons.current[fallbackId] : null
      const target = fallback ?? panelHeading.current
      target?.focus({ preventScroll: true })
    })
  }

  function advancePreviewBatch(id: string) {
    const batch = batches.find((candidate) => candidate.id === id)
    if (!batch || batch.stage === 'ready') return
    const nextBatch = advanceBatch(batch)
    const index = stationBatches.findIndex((candidate) => candidate.id === id)
    const neighborId = (stationBatches[index + 1] ?? stationBatches[index - 1])?.id

    setBatches((current) => current.map((candidate) => candidate.id === id ? nextBatch : candidate))
    setNotice({
      message: `${batch.name} moved to ${STAGE_LABELS[nextBatch.stage]}. Preview only — no live batches changed.`,
      nextStage: nextBatch.stage,
      batchId: batch.id,
    })

    // Stay at the current station. Only recover focus if a card action has disappeared.
    if (inspectedId !== id) {
      requestAnimationFrame(() => {
        const neighbor = neighborId ? actionButtons.current[neighborId] : null
        const target = neighbor ?? panelHeading.current
        target?.focus({ preventScroll: true })
      })
    }
  }

  function resetPreview() {
    setBatches(INITIAL_BATCHES.map((batch) => ({ ...batch })))
    setSelectedStage('crafting')
    setSearch('')
    setCategory('all')
    setInspectedId(null)
    setNotice({ message: 'Preview reset. All 8 sample batches are back at their starting stations, and filters are cleared.' })
  }

  function clearFilters() {
    setSearch('')
    setCategory('all')
    setNotice(null)
    searchInput.current?.focus({ preventScroll: true })
  }

  function viewNextStation() {
    if (!notice?.nextStage) return
    setSelectedStage(notice.nextStage)
    setNotice(null)
    requestAnimationFrame(() => panelHeading.current?.focus({ preventScroll: true }))
  }

  return (
    <div className="flow-study">
      <a className="flow-skip-link" href="#flow-station-panel">Skip to station batches</a>
      <header className="flow-topbar">
        <div className="flow-topbar-inner">
          <a className="flow-brand" href="./" aria-label="Elf OS workshop flow study">
            <span className="flow-brand-mark"><TreePine size={23} strokeWidth={1.65} aria-hidden="true" /></span>
            <span>Elf <strong>OS</strong></span>
          </a>
          <span className="flow-topbar-divider" aria-hidden="true" />
          <span className="flow-topbar-caption">A workshop flow study</span>
          <div className="flow-topbar-actions">
            <span className="flow-preview-badge"><FlaskConical size={13} aria-hidden="true" />Concept preview</span>
            <button type="button" className="flow-reset" onClick={resetPreview}><RotateCcw size={15} aria-hidden="true" />Reset preview</button>
          </div>
        </div>
      </header>

      <main className="flow-main">
        <section className="flow-hero" aria-labelledby="flow-title">
          <div className="flow-hero-copy">
            <p className="flow-eyebrow"><span aria-hidden="true" />A LITTLE LOOK INSIDE THE NORTH POLE</p>
            <h1 id="flow-title">A little magic,<br /> station by station.</h1>
            <p className="flow-lede">Every wish has a journey. Pick a Christmas station, meet its little wonders, and try moving a batch along.</p>
          </div>
          <div className="flow-hero-aside">
            <span className="flow-hero-star"><Sparkles size={29} strokeWidth={1.2} aria-hidden="true" /></span>
            <p>One thoughtful path.<br /><strong>Four lovely little stops.</strong></p>
            <a className="flow-live-link" href="https://npapp-dev002.github.io/elf-os/" target="_blank" rel="noreferrer">Open live Elf OS<ExternalLink size={13} aria-hidden="true" /><span className="flow-sr-only"> (opens in a new tab)</span></a>
          </div>
        </section>

        <div className="flow-sample-notice">
          <FlaskConical size={17} aria-hidden="true" />
          <p><strong>An isolated study, with sample data only.</strong> Changes reset on reload and never affect the live workshop.</p>
          <span className="flow-sample-tag">Nothing saved. Nothing sent.</span>
        </div>

        <section className="flow-filters" aria-label="Filter sample workshop batches">
          <div className="flow-search-field">
            <label htmlFor="flow-search">Search workshop batches</label>
            <div className="flow-input-wrap">
              <Search size={17} aria-hidden="true" />
              <input id="flow-search" ref={searchInput} type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Toy, batch ID, destination or elf…" autoComplete="off" />
            </div>
          </div>
          <div className="flow-category-field">
            <label htmlFor="flow-category">Toy category</label>
            <select id="flow-category" value={category} onChange={(event) => setCategory(event.target.value as typeof category)}>
              <option value="all">All categories</option>
              {Object.entries(CATEGORY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="flow-filter-result">
            <p><strong>{batchCount(filteredBatches.length)}</strong> · {formatNumber(filteredQuantity)} toys</p>
            {hasFilters
              ? <button type="button" className="flow-clear-filters" onClick={clearFilters}>Clear filters<X size={12} aria-hidden="true" /></button>
              : <span>Across all four stations</span>}
          </div>
        </section>

        <section className="flow-route" aria-label="Workshop production flow">
          <div className="flow-route-heading">
            <p className="flow-eyebrow">THE WORKSHOP JOURNEY</p>
            <p>Choose a station. See what’s making its way through.</p>
          </div>
          <div className="flow-stations" role="group" aria-label="Production stations">
            <Conveyor />
            {STATIONS.map((station, index) => {
              const matching = filteredBatches.filter((batch) => batch.stage === station.stage)
              const quantity = matching.reduce((total, batch) => total + batch.quantity, 0)
              const selected = selectedStage === station.stage
              return (
                <button
                  type="button"
                  key={station.stage}
                  className={`flow-station${selected ? ' flow-station--selected' : ''}`}
                  aria-pressed={selected}
                  aria-controls="flow-station-panel"
                  onClick={() => selectStation(station.stage)}
                >
                  <span className="flow-station-surface" aria-hidden="true" />
                  {selected && <span className="flow-station-selection-mark" aria-hidden="true" />}
                  <span className="flow-station-number">0{index + 1}</span>
                  <span className="flow-station-state">
                    {selected ? <Check size={12} aria-hidden="true" /> : <ArrowUpRight size={12} aria-hidden="true" />}
                    <span>{selected ? 'Selected' : 'Explore'}</span>
                  </span>
                  <span className="flow-station-art"><img src={station.artwork} alt="" aria-hidden="true" /></span>
                  <span className="flow-station-copy">
                    <strong className="flow-station-canonical">{STAGE_LABELS[station.stage]}</strong>
                    <span className="flow-station-nickname">{station.nickname}</span>
                    <span className="flow-station-counts"><span>{batchCount(matching.length)}</span><span>{formatNumber(quantity)} toys</span></span>
                  </span>
                </button>
              )
            })}
          </div>
          <p className="flow-route-footnote"><span className="flow-route-key" aria-hidden="true" />Selected station, same workspace below<ChevronRight size={12} aria-hidden="true" /></p>
        </section>

        <section id="flow-station-panel" className="flow-panel" aria-labelledby="flow-panel-title">
          <div className="flow-panel-header">
            <div>
              <p className="flow-eyebrow">STATION 0{selectedIndex + 1} <span className="flow-panel-separator" aria-hidden="true" /> {selectedStation.nickname}</p>
              <h2 id="flow-panel-title" ref={panelHeading} tabIndex={-1}>{STAGE_LABELS[selectedStage]}</h2>
              <p className="flow-panel-description">{selectedStation.description}</p>
            </div>
            <p className="flow-panel-total"><strong>{batchCount(stationBatches.length)}</strong><span>{formatNumber(stationQuantity)} toys{hasFilters ? ' match your filters' : ' in this station'}</span></p>
          </div>

          <div className="flow-toast-region">
            <p className="flow-sr-only" role="status" aria-live="polite" aria-atomic="true">{!inspectedBatch ? notice?.message ?? '' : ''}</p>
            {notice && !inspectedBatch && (
              <div className="flow-toast">
                <span className="flow-toast-icon"><Check size={17} aria-hidden="true" /></span>
                <div className="flow-toast-copy">
                  <p>{notice.message}</p>
                  {notice.nextStage && notice.nextStage !== selectedStage && <button type="button" onClick={viewNextStation}>View next station<ArrowRight size={13} aria-hidden="true" /></button>}
                </div>
                <button type="button" className="flow-toast-dismiss" aria-label="Dismiss preview update" onClick={() => { setNotice(null); panelHeading.current?.focus({ preventScroll: true }) }}><X size={17} aria-hidden="true" /></button>
              </div>
            )}
          </div>

          {stationBatches.length > 0 ? (
            <ul className="flow-batch-list">
              {stationBatches.map((batch) => {
                const ToyIcon = TOY_ICONS[batch.icon]
                const progress = batchProgress(batch)
                const action = NEXT_STAGE_ACTION[batch.stage]
                return (
                  <li key={batch.id}>
                    <article className="flow-batch-card">
                      <div className="flow-batch-topline">
                        <span className="flow-batch-category">{CATEGORY_LABELS[batch.category]}</span>
                        <span className={`flow-priority${batch.priority === 'high' ? ' flow-priority--high' : ''}`}><Flag size={11} aria-hidden="true" />{batch.priority === 'high' ? 'High priority' : 'Normal priority'}</span>
                      </div>
                      <div className="flow-batch-heading">
                        <span className="flow-toy-icon" style={{ backgroundColor: batch.color }}><ToyIcon size={29} strokeWidth={1.3} aria-hidden="true" /></span>
                        <div>
                          <h3><button type="button" className="flow-inspect" aria-label={`Inspect ${batch.name}`} ref={(element) => { inspectButtons.current[batch.id] = element }} onClick={(event) => inspectBatch(batch.id, event.currentTarget, 'inspect')}>{batch.name}</button></h3>
                          <p className="flow-batch-id">{batch.id}<span className="flow-batch-separator" aria-hidden="true" />{' '}{formatNumber(batch.quantity)} toys</p>
                        </div>
                      </div>
                      <dl className="flow-batch-facts">
                        <div><dt><MapPin size={14} aria-hidden="true" />Destination</dt><dd>{batch.destination}</dd></div>
                        <div><dt><span className="flow-avatar" aria-hidden="true">{initials(batch.elf)}</span>Assigned to</dt><dd>{batch.elf}</dd></div>
                      </dl>
                      <div className="flow-progress-label"><span>Crafting progress</span><strong>{formatNumber(batch.completed)} / {formatNumber(batch.quantity)} <span>· {progress}%</span></strong></div>
                      <progress className="flow-progress" max={100} value={progress} aria-label={`${batch.name} crafting progress`}>{progress}%</progress>
                      <div className="flow-card-footer">
                        <span><span className={`flow-stage-dot flow-stage-dot--${batch.stage}`} aria-hidden="true" />{STAGE_LABELS[batch.stage]}</span>
                        <button
                          type="button"
                          className="flow-button flow-button--primary"
                          aria-label={`${action}: ${batch.name}`}
                          ref={(element) => { actionButtons.current[batch.id] = element }}
                          onClick={(event) => batch.stage === 'ready' ? inspectBatch(batch.id, event.currentTarget, 'action') : advancePreviewBatch(batch.id)}
                        >{action}<ArrowRight size={14} aria-hidden="true" /></button>
                      </div>
                    </article>
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="flow-empty">
              <span className="flow-empty-icon"><PackageOpen size={31} strokeWidth={1.3} aria-hidden="true" /></span>
              <h2>No batches in this station</h2>
              <p>{hasFilters ? 'No sample batches match these filters here. Clear the filters, or explore another station.' : 'These sample batches have moved along. Explore another station, or reset the preview to start again.'}</p>
              {hasFilters && <button type="button" className="flow-button flow-button--secondary" onClick={clearFilters}>Clear search and category<RotateCcw size={14} aria-hidden="true" /></button>}
            </div>
          )}
        </section>

        <footer className="flow-footer"><TreePine size={14} aria-hidden="true" /><p>A little exploration, not a live operation.</p><span>Made for a gentler workshop.</span></footer>
      </main>

      {inspectedBatch && <PreviewInspection batch={inspectedBatch} notice={notice} onClose={closeInspection} onAdvance={advancePreviewBatch} />}
    </div>
  )
}
