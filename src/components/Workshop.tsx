import { useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ClipboardCheck,
  Clock3,
  Flag,
  Gift,
  Hammer,
  LayoutGrid,
  List,
  MapPin,
  Music2,
  PackageCheck,
  Paintbrush,
  Plus,
  Puzzle,
  Rocket,
  Search,
  SearchX,
  Sparkles,
  TrainFront,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ToyBatch, BatchStage } from '../types';
import './Workshop.css';

type WorkshopProps = {
  batches: ToyBatch[];
  onAdvance: (id: string) => void;
  onCreate: () => void;
  onInspect: (batch: ToyBatch) => void;
  searchQuery?: string;
};

type StageFilter = 'all' | Exclude<BatchStage, 'queued'>;
type CategoryFilter = 'all' | ToyBatch['category'];
type BatchActions = Pick<WorkshopProps, 'onAdvance' | 'onInspect'>;

const STAGE_ORDER: BatchStage[] = ['queued', 'crafting', 'quality', 'ready'];

const STAGES: Record<
  BatchStage,
  { label: string; description: string; empty: string; action: string; Icon: LucideIcon }
> = {
  queued: {
    label: 'Queued',
    description: 'Little beginnings, big possibilities',
    empty: 'No batches waiting in the wings.',
    action: 'Start crafting',
    Icon: Gift,
  },
  crafting: {
    label: 'In production',
    description: 'Where the magic takes shape',
    empty: 'No toys on the workbench just yet.',
    action: 'Send to quality',
    Icon: Hammer,
  },
  quality: {
    label: 'Quality check',
    description: 'A little care in every detail',
    empty: 'No batches need a quality check.',
    action: 'Mark ready',
    Icon: ClipboardCheck,
  },
  ready: {
    label: 'Ready to go',
    description: 'One step closer to Christmas',
    empty: 'No batches are ready to go yet.',
    action: 'View batch',
    Icon: PackageCheck,
  },
};

const TABS: { id: StageFilter; label: string }[] = [
  { id: 'all', label: 'All batches' },
  { id: 'crafting', label: 'In production' },
  { id: 'quality', label: 'Quality check' },
  { id: 'ready', label: 'Ready to go' },
];

const CATEGORIES: Record<ToyBatch['category'], string> = {
  plush: 'Plush toys',
  wooden: 'Wooden toys',
  tech: 'Tech toys',
  creative: 'Creative toys',
};

const TOY_ICONS: Record<ToyBatch['icon'], LucideIcon> = {
  bear: Gift,
  train: TrainFront,
  rocket: Rocket,
  paint: Paintbrush,
  music: Music2,
  puzzle: Puzzle,
};

const numberFormatter = new Intl.NumberFormat('en-US');

function getProgress(batch: ToyBatch) {
  if (batch.quantity <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((batch.completed / batch.quantity) * 100)));
}

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '—';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getAccentStyle(batch: ToyBatch): CSSProperties {
  const ink = { plush: '#647c50', wooden: '#997648', tech: '#817099', creative: '#9b812f' };
  return { '--batch-accent': ink[batch.category], '--batch-tint': batch.color || 'var(--mint)' } as CSSProperties;
}

function PriorityBadge() {
  return (
    <span className="batch-priority">
      <Flag size={10} strokeWidth={2} aria-hidden="true" />
      High priority
    </span>
  );
}

function BatchAction({
  batch,
  onAdvance,
  onInspect,
  compact = false,
}: BatchActions & { batch: ToyBatch; compact?: boolean }) {
  const isReady = batch.stage === 'ready';

  return (
    <button
      type="button"
      className={`batch-action${compact ? ' batch-action--compact' : ''}${isReady ? ' batch-action--ready' : ''}`}
      onClick={() => (isReady ? onInspect(batch) : onAdvance(batch.id))}
      aria-label={`${STAGES[batch.stage].action}: ${batch.name}`}
    >
      <span>{STAGES[batch.stage].action}</span>
      <ArrowRight size={14} strokeWidth={1.8} aria-hidden="true" />
    </button>
  );
}

function BatchCard({ batch, onAdvance, onInspect }: BatchActions & { batch: ToyBatch }) {
  const Icon = TOY_ICONS[batch.icon];
  const progress = getProgress(batch);

  return (
    <article
      className="batch-card"
      style={getAccentStyle(batch)}
      aria-label={`${batch.name}, ${STAGES[batch.stage].label}`}
    >
      <header className="batch-card-header">
        <div className="batch-card-topline">
          <span className="batch-id">{batch.id}</span>
          {batch.priority === 'high' && <PriorityBadge />}
        </div>
        <button
          type="button"
          className="batch-card-open"
          onClick={() => onInspect(batch)}
          aria-label={`View ${batch.name}, batch ${batch.id}`}
        >
          <span className="batch-card-title-row">
            <span className="batch-icon" aria-hidden="true">
              <Icon size={25} strokeWidth={1.6} />
            </span>
            <span className="batch-card-name">{batch.name}</span>
          </span>
        </button>
      </header>

      <div className="batch-facts">
        <span className="batch-quantity">
          <Gift size={13} strokeWidth={1.8} aria-hidden="true" />
          <span>
            <strong>{numberFormatter.format(batch.quantity)}</strong>{' '}
            {batch.quantity === 1 ? 'toy' : 'toys'}
          </span>
        </span>
        <span className="batch-destination" title={batch.destination}>
          <MapPin size={13} strokeWidth={1.8} aria-hidden="true" />
          <span>{batch.destination}</span>
        </span>
      </div>

      <div className="batch-progress">
        <div className="batch-progress-label">
          <span>Batch progress</span>
          <strong>{progress}%</strong>
        </div>
        <progress
          className="batch-progress-bar"
          max={100}
          value={progress}
          aria-label={`${batch.name} completion`}
        >
          {progress}%
        </progress>
      </div>

      <div className="batch-assignment">
        <span className="batch-assignee" title={`Assigned to ${batch.elf || 'no elf yet'}`}>
          <span className="batch-avatar" aria-hidden="true">
            {getInitials(batch.elf)}
          </span>
          <span className="batch-elf-name">{batch.elf || 'Unassigned'}</span>
        </span>
        {batch.due && (
          <span className="batch-due" title={`Due ${batch.due}`}>
            <Clock3 size={12} strokeWidth={1.8} aria-hidden="true" />
            <span>{batch.due}</span>
          </span>
        )}
      </div>

      <BatchAction batch={batch} onAdvance={onAdvance} onInspect={onInspect} />
    </article>
  );
}

function BatchList({ batches, onAdvance, onInspect }: BatchActions & { batches: ToyBatch[] }) {
  return (
    <div className="workshop-table-wrap">
      <table className="workshop-table" role="table">
        <caption className="workshop-sr-only">Toy batches in the current workshop view</caption>
        <thead>
          <tr>
            <th scope="col">Toy batch</th>
            <th scope="col">Destination</th>
            <th scope="col">Progress</th>
            <th scope="col">Assigned elf</th>
            <th scope="col">Status</th>
            <th scope="col">
              <span className="workshop-sr-only">Batch actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {batches.map((batch) => {
            const Icon = TOY_ICONS[batch.icon];
            const progress = getProgress(batch);

            return (
              <tr key={batch.id} style={getAccentStyle(batch)}>
                <td>
                  <div className="workshop-list-item">
                    <span className="batch-icon batch-icon--list" aria-hidden="true">
                      <Icon size={22} strokeWidth={1.6} />
                    </span>
                    <span className="workshop-list-title">
                      <button
                        type="button"
                        className="workshop-list-open"
                        onClick={() => onInspect(batch)}
                        aria-label={`View ${batch.name}, batch ${batch.id}`}
                      >
                        <span className="workshop-list-name">{batch.name}</span>
                      </button>
                      <span className="workshop-list-meta">
                        {batch.id} · {numberFormatter.format(batch.quantity)}{' '}
                        {batch.quantity === 1 ? 'toy' : 'toys'}
                      </span>
                      {batch.priority === 'high' && <PriorityBadge />}
                    </span>
                  </div>
                </td>
                <td>
                  <span className="workshop-cell-label" aria-hidden="true">Destination</span>
                  <div className="workshop-list-destination">
                    <span>{batch.destination}</span>
                    {batch.due && <span className="workshop-list-meta">Due {batch.due}</span>}
                  </div>
                </td>
                <td>
                  <span className="workshop-cell-label" aria-hidden="true">Progress</span>
                  <div className="workshop-list-progress">
                    <span>{progress}%</span>
                    <progress
                      className="batch-progress-bar"
                      value={progress}
                      max={100}
                      aria-label={`${batch.name} completion`}
                    >
                      {progress}%
                    </progress>
                  </div>
                </td>
                <td>
                  <span className="workshop-cell-label" aria-hidden="true">Assigned elf</span>
                  <span className="workshop-list-assignee">
                    <span className="batch-avatar" aria-hidden="true">{getInitials(batch.elf)}</span>
                    <span>{batch.elf || 'Unassigned'}</span>
                  </span>
                </td>
                <td>
                  <span className="workshop-cell-label" aria-hidden="true">Status</span>
                  <span className={`batch-status batch-status--${batch.stage}`}>
                    <span className="batch-status-dot" aria-hidden="true" />
                    {STAGES[batch.stage].label}
                  </span>
                </td>
                <td>
                  <span className="workshop-cell-label" aria-hidden="true">Next step</span>
                  <BatchAction batch={batch} onAdvance={onAdvance} onInspect={onInspect} compact />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Workshop({
  batches,
  onAdvance,
  onCreate,
  onInspect,
  searchQuery = '',
}: WorkshopProps) {
  const id = useId();
  const searchInput = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<StageFilter>('all');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [view, setView] = useState<'board' | 'list'>('board');

  const searchedBatches = useMemo(() => {
    const words = `${searchQuery} ${search}`.toLowerCase().split(/\s+/).filter(Boolean);

    return batches.filter((batch) => {
      if (category !== 'all' && batch.category !== category) return false;
      const searchableText = [
        batch.id,
        batch.name,
        batch.destination,
        batch.elf,
        batch.category,
        CATEGORIES[batch.category],
        STAGES[batch.stage].label,
        batch.priority,
        batch.note,
      ].join(' ').toLowerCase();

      return words.every((word) => searchableText.includes(word));
    });
  }, [batches, category, search, searchQuery]);

  const filteredBatches = useMemo(
    () => searchedBatches.filter((batch) => activeTab === 'all' || batch.stage === activeTab),
    [searchedBatches, activeTab],
  );

  const batchesByStage = useMemo(() => {
    const grouped: Record<BatchStage, ToyBatch[]> = { queued: [], crafting: [], quality: [], ready: [] };
    filteredBatches.forEach((batch) => grouped[batch.stage].push(batch));
    return grouped;
  }, [filteredBatches]);

  const hasLocalFilters = activeTab !== 'all' || category !== 'all' || Boolean(search.trim());
  const hasFilters = hasLocalFilters || Boolean(searchQuery.trim());
  const visibleStages = activeTab === 'all' ? STAGE_ORDER : STAGE_ORDER.filter((stage) => stage === activeTab);

  function clearFilters() {
    setActiveTab('all');
    setCategory('all');
    setSearch('');
    searchInput.current?.focus();
  }

  return (
    <section className="workshop-module" aria-labelledby={`${id}-title`}>
      <header className="workshop-header">
        <div className="workshop-heading">
          <p className="workshop-eyebrow">
            <Sparkles size={13} strokeWidth={1.6} aria-hidden="true" />
            THE TOY WORKSHOP
          </p>
          <h1 id={`${id}-title`}>Small hands. Big magic.</h1>
          <p className="workshop-description">
            A little care in every stitch. Keep the Christmas magic moving, one toy at a time.
          </p>
        </div>
        <button type="button" className="workshop-create" onClick={onCreate}>
          <Plus size={17} strokeWidth={1.8} aria-hidden="true" />
          Create batch
        </button>
      </header>

      <div className="workshop-toolbar">
        <div className="workshop-tabs" role="group" aria-label="Filter batches by stage">
          {TABS.map((tab) => {
            const count = tab.id === 'all'
              ? searchedBatches.length
              : searchedBatches.filter((batch) => batch.stage === tab.id).length;

            return (
              <button
                key={tab.id}
                type="button"
                className={`workshop-tab${activeTab === tab.id ? ' workshop-tab--active' : ''}`}
                aria-pressed={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
              >
                <span>{tab.label}</span>
                <span className="workshop-tab-count" aria-hidden="true">{numberFormatter.format(count)}</span>
              </button>
            );
          })}
        </div>

        <div className="workshop-tools">
          <div className="workshop-search">
            <Search size={16} strokeWidth={1.7} aria-hidden="true" />
            <label className="workshop-sr-only" htmlFor={`${id}-search`}>Search toy batches</label>
            <input
              ref={searchInput}
              id={`${id}-search`}
              type="search"
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
              placeholder="Search batches…"
              autoComplete="off"
            />
            {search && (
              <button
                type="button"
                className="workshop-search-clear"
                aria-label="Clear batch search"
                onClick={() => {
                  setSearch('');
                  searchInput.current?.focus();
                }}
              >
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="workshop-category">
            <label className="workshop-sr-only" htmlFor={`${id}-category`}>Toy category</label>
            <select
              id={`${id}-category`}
              value={category}
              onChange={(event) => setCategory(event.currentTarget.value as CategoryFilter)}
            >
              <option value="all">All toy types</option>
              {Object.entries(CATEGORIES).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            <ChevronDown size={14} strokeWidth={1.7} aria-hidden="true" />
          </div>

          <div className="workshop-view-toggle" role="group" aria-label="Batch view">
            <button
              type="button"
              className={`workshop-view-button${view === 'board' ? ' workshop-view-button--active' : ''}`}
              aria-label="Board view"
              aria-pressed={view === 'board'}
              title="Board view"
              onClick={() => setView('board')}
            >
              <LayoutGrid size={17} strokeWidth={1.7} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`workshop-view-button${view === 'list' ? ' workshop-view-button--active' : ''}`}
              aria-label="List view"
              aria-pressed={view === 'list'}
              title="List view"
              onClick={() => setView('list')}
            >
              <List size={18} strokeWidth={1.7} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div className="workshop-results-row">
        <p className="workshop-result-count" aria-live="polite" aria-atomic="true">
          <strong>{numberFormatter.format(filteredBatches.length)}</strong>{' '}
          {filteredBatches.length === 1 ? 'batch' : 'batches'}{' '}
          {hasFilters ? 'in this view' : 'on the workshop floor'}
          {searchQuery.trim() && <span className="workshop-result-query"> · Matching “{searchQuery.trim()}”</span>}
        </p>
        {hasLocalFilters && (
          <button type="button" className="workshop-reset" onClick={clearFilters}>
            <X size={12} aria-hidden="true" />
            Clear filters
          </button>
        )}
      </div>

      {filteredBatches.length === 0 ? (
        <div className="workshop-empty">
          <span className="workshop-empty-icon" aria-hidden="true">
            {batches.length === 0 ? <Gift size={29} strokeWidth={1.4} /> : <SearchX size={29} strokeWidth={1.4} />}
          </span>
          <h2>{batches.length === 0 ? 'A little magic starts here.' : 'No batches found.'}</h2>
          <p>
            {batches.length === 0
              ? 'Create your first toy batch and give the elves something lovely to work on.'
              : searchQuery.trim()
                ? 'Try a different search above, or adjust the workshop filters.'
                : 'Try a different search or toy category, or explore all batches.'}
          </p>
          {batches.length === 0 && (
            <button type="button" className="workshop-create" onClick={onCreate}>
              <Plus size={16} aria-hidden="true" />
              Create first batch
            </button>
          )}
          {batches.length > 0 && hasLocalFilters && (
            <button type="button" className="workshop-empty-reset" onClick={clearFilters}>Reset workshop filters</button>
          )}
        </div>
      ) : view === 'list' ? (
        <BatchList batches={filteredBatches} onAdvance={onAdvance} onInspect={onInspect} />
      ) : (
        <div
          className={`workshop-board${activeTab !== 'all' ? ' workshop-board--focused' : ''}`}
          role="region"
          aria-label="Toy batch board"
        >
          {visibleStages.map((stage) => {
            const stageBatches = batchesByStage[stage];
            const { Icon } = STAGES[stage];

            return (
              <section
                key={stage}
                className={`workshop-stage workshop-stage--${stage}`}
                aria-labelledby={`${id}-stage-${stage}`}
              >
                <header className="workshop-stage-header">
                  <div className="workshop-stage-heading">
                    <h2 id={`${id}-stage-${stage}`}>
                      <span className="workshop-stage-dot" aria-hidden="true" />
                      {STAGES[stage].label}
                    </h2>
                    <span className="workshop-stage-count" aria-label={`${stageBatches.length} batches`}>
                      {numberFormatter.format(stageBatches.length)}
                    </span>
                  </div>
                  <p>{STAGES[stage].description}</p>
                </header>

                <div className="workshop-stage-content">
                  {stageBatches.length === 0 ? (
                    <div className="workshop-column-empty">
                      <Icon size={24} strokeWidth={1.35} aria-hidden="true" />
                      <p>{STAGES[stage].empty}</p>
                      {stage === 'queued' && (
                        <button type="button" className="workshop-empty-add" onClick={onCreate}>
                          <Plus size={13} aria-hidden="true" />
                          Add a batch
                        </button>
                      )}
                    </div>
                  ) : stageBatches.map((batch) => (
                    <BatchCard key={batch.id} batch={batch} onAdvance={onAdvance} onInspect={onInspect} />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </section>
  );
}
