import { useId, useState, type CSSProperties } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Coffee,
  Gift,
  Heart,
  Mail,
  Music2,
  PackageCheck,
  Paintbrush,
  PawPrint,
  Puzzle,
  Rocket,
  Sparkles,
  Star,
  TrainFront,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { ToyBatch, WorkshopTask } from '../types';
import { assetUrl } from '../lib/assetUrl';
import { ArrivalSleigh } from './ArrivalSleigh';
import './Dashboard.css';

type DashboardProps = {
  batches: ToyBatch[];
  tasks: WorkshopTask[];
  onToggleTask: (id: string) => void;
  onOpenWorkshop: () => void;
  onInspect: (batch: ToyBatch) => void;
  onPlanRoute: () => void;
  onOpenBriefing: () => void;
};

type BatchFilter = 'all' | 'in-progress' | 'ready';
type MetricTone = 'toys' | 'wishes' | 'elves' | 'spirit';

const formatNumber = new Intl.NumberFormat('en-US');

const stageLabels: Record<ToyBatch['stage'], string> = {
  queued: 'In the queue',
  crafting: 'Crafting',
  quality: 'Quality check',
  ready: 'Ready to go',
};

const toyIcons: Record<ToyBatch['icon'], LucideIcon> = {
  bear: PawPrint,
  train: TrainFront,
  rocket: Rocket,
  paint: Paintbrush,
  music: Music2,
  puzzle: Puzzle,
};

const categoryLabels: Record<ToyBatch['category'], string> = {
  plush: 'Plush toys',
  wooden: 'Wooden toys',
  tech: 'Tech toys',
  creative: 'Creative toys',
};

const trendPaths: Record<MetricTone, string> = {
  toys: 'M1 25 L10 23 L18 25 L27 17 L35 18 L44 12 L53 14 L62 7 L70 9 L79 3',
  wishes: 'M1 24 L10 23 L18 18 L27 20 L35 14 L44 15 L53 10 L62 12 L70 6 L79 4',
  elves: 'M1 25 L10 25 L18 21 L27 21 L35 16 L44 16 L53 11 L62 11 L70 6 L79 6',
  spirit: 'M1 26 L10 21 L18 23 L27 15 L35 18 L44 10 L53 13 L62 7 L70 9 L79 3',
};

function MetricCard({
  label,
  value,
  change,
  context,
  tone,
  icon: Icon,
}: {
  label: string;
  value: string;
  change: string;
  context: string;
  tone: MetricTone;
  icon: LucideIcon;
}) {
  const path = trendPaths[tone];

  return (
    <article className={`dash-metric dash-metric--${tone}`}>
      <div className="dash-metric-head">
        <span className="dash-metric-icon"><Icon size={17} strokeWidth={1.7} aria-hidden="true" /></span>
        <h2 className="dash-metric-label">{label}</h2>
      </div>
      <div className="dash-metric-value-row">
        <strong className="dash-metric-value">{value}</strong>
        <svg className="dash-sparkline" viewBox="0 0 80 32" fill="none" aria-hidden="true" focusable="false">
          <path d={`${path} L79 32 L1 32 Z`} fill="currentColor" opacity="0.07" />
          <path d={path} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <p className="dash-metric-change">
        <ArrowUpRight size={12} strokeWidth={1.8} aria-hidden="true" />
        <strong>{change}</strong><span>{context}</span>
      </p>
    </article>
  );
}

export function Dashboard({
  batches,
  tasks,
  onToggleTask,
  onOpenWorkshop,
  onInspect,
  onPlanRoute,
  onOpenBriefing,
}: DashboardProps) {
  const id = useId();
  const [filter, setFilter] = useState<BatchFilter>('all');
  const readyBatches = batches.filter((batch) => batch.stage === 'ready');
  const inProgressBatches = batches.filter((batch) => batch.stage === 'crafting' || batch.stage === 'quality');
  const visibleBatches = (filter === 'ready' ? readyBatches : filter === 'in-progress' ? inProgressBatches : batches).slice(0, 3);
  const toysMade = 128450 + readyBatches.reduce((total, batch) => total + batch.quantity, 0);
  const completedTasks = tasks.filter((task) => task.done).length;
  const filters: { value: BatchFilter; label: string; count: number }[] = [
    { value: 'all', label: 'All toys', count: batches.length },
    { value: 'in-progress', label: 'In progress', count: inProgressBatches.length },
    { value: 'ready', label: 'Ready', count: readyBatches.length },
  ];

  return (
    <div className="dash-root">
      <header className="dash-header">
        <div className="dash-greeting">
          <p className="dash-eyebrow"><Star size={10} fill="currentColor" strokeWidth={1} aria-hidden="true" /> MONDAY, DECEMBER 14</p>
          <h1 className="dash-title">Good morning, Juniper <Sparkles className="dash-greeting-sparkles" size={23} strokeWidth={1.5} aria-hidden="true" /></h1>
          <p className="dash-description">A little focus. A lot of Christmas magic.</p>
        </div>
        <div className="dash-countdown"><CalendarDays size={14} strokeWidth={1.6} aria-hidden="true" /><span><strong>10 days</strong> to Christmas</span></div>
      </header>

      <section className="dash-hero" aria-labelledby={`${id}-hero`}>
        <div className="dash-hero-copy">
          <p className="dash-hero-kicker">THE NORTH POLE IS IN GOOD HANDS</p>
          <h2 id={`${id}-hero`}>Big wishes.<br />Little makers.</h2>
          <p className="dash-hero-description">Every little effort brings a big wish closer.<br className="dash-hero-line-break" /> Let’s make today a little more magical.</p>
          <button type="button" className="dash-hero-button" onClick={onOpenWorkshop}>Let’s make some magic <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" /></button>
        </div>
        <div className="dash-hero-visual">
          <img src={assetUrl('illustrations/north-pole-workshop.svg')} alt="Snow-covered North Pole toy workshop with glowing windows" decoding="async" draggable={false} />
        </div>
        <ArrivalSleigh />
        <Star className="dash-hero-star dash-hero-star--one" size={11} fill="currentColor" strokeWidth={0.6} aria-hidden="true" />
        <Star className="dash-hero-star dash-hero-star--two" size={7} fill="currentColor" strokeWidth={0.6} aria-hidden="true" />
        <Sparkles className="dash-hero-star dash-hero-star--three" size={15} strokeWidth={1} aria-hidden="true" />
      </section>

      <section className="dash-metrics" aria-label="North Pole at a glance">
        <MetricCard label="Toys made" value={formatNumber.format(toysMade)} change="12.8%" context="this week" tone="toys" icon={Gift} />
        <MetricCard label="On-time wishes" value="99.2%" change="0.6%" context="this week" tone="wishes" icon={PackageCheck} />
        <MetricCard label="Active elves" value="248" change="8 elves" context="joined this week" tone="elves" icon={Users} />
        <MetricCard label="Christmas spirit" value="98%" change="4%" context="more merry" tone="spirit" icon={Heart} />
      </section>

      <div className="dash-lower-grid">
        <div className="dash-column dash-main-column">
          <section className="dash-panel dash-workshop" aria-labelledby={`${id}-workshop`}>
            <div className="dash-panel-header">
              <h2 className="dash-panel-title" id={`${id}-workshop`}>Workshop at a glance</h2>
              <button type="button" className="dash-text-button" onClick={onOpenWorkshop}>Open workshop <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden="true" /></button>
            </div>
            <div className="dash-filters" role="group" aria-label="Filter workshop batches">
              {filters.map((item) => (
                <button key={item.value} type="button" className={`dash-filter${filter === item.value ? ' dash-filter--active' : ''}`} aria-pressed={filter === item.value} onClick={() => setFilter(item.value)}>
                  {item.label}<span className="dash-filter-count">{item.count}</span>
                </button>
              ))}
            </div>
            <div className="dash-batch-list" aria-live="polite">
              {visibleBatches.map((batch) => {
                const Icon = toyIcons[batch.icon] ?? Gift;
                const progress = batch.quantity > 0 ? Math.max(0, Math.min(100, Math.round((batch.completed / batch.quantity) * 100))) : 0;
                return (
                  <button type="button" className="dash-batch-row" key={batch.id} onClick={() => onInspect(batch)}>
                    <span className={`dash-batch-icon dash-batch-icon--${batch.icon}`} style={{ '--dash-toy-color': batch.color } as CSSProperties}><Icon size={20} strokeWidth={1.65} aria-hidden="true" /></span>
                    <span className="dash-batch-info"><span className="dash-batch-name"><span className="sr-only">Inspect </span>{batch.name}</span><span className="dash-batch-meta">{categoryLabels[batch.category]} <span aria-hidden="true">·</span> {formatNumber.format(batch.quantity)} toys</span></span>
                    <span className={`dash-stage dash-stage--${batch.stage}`}><span className="dash-stage-dot" aria-hidden="true" />{stageLabels[batch.stage]}</span>
                    <span className="dash-batch-progress" aria-hidden="true"><span className="dash-progress-label">{progress}%</span><span className="dash-progress-track"><span style={{ width: `${progress}%` }} /></span></span>
                    <ChevronRight className="dash-batch-chevron" size={14} strokeWidth={1.6} aria-hidden="true" />
                  </button>
                );
              })}
              {visibleBatches.length === 0 && <p className="dash-empty">A little room for the next big wish. No batches here just yet.</p>}
            </div>
          </section>

          <section className="dash-panel dash-nice-list" aria-labelledby={`${id}-nice-list`}>
            <div className="dash-panel-header">
              <h2 className="dash-panel-title" id={`${id}-nice-list`}>My nice list</h2>
              <span className="dash-task-counter"><CheckCircle2 size={13} strokeWidth={1.5} aria-hidden="true" />{completedTasks}/{tasks.length} done</span>
            </div>
            <div className="dash-tasks">
              {tasks.map((task) => (
                <label key={task.id} className={`dash-task${task.done ? ' dash-task--done' : ''}`}>
                  <input className="dash-task-check" type="checkbox" checked={task.done} onChange={() => onToggleTask(task.id)} aria-label={task.title} aria-describedby={`${id}-task-${task.id}-detail`} />
                  <span className="dash-task-main"><span className="dash-task-title">{task.title}</span><span className="dash-task-detail" id={`${id}-task-${task.id}-detail`} title={task.detail}>{task.detail}</span></span>
                  <span className="dash-task-time">{task.priority === 'high' && !task.done && <span className="dash-priority-dot" role="img" aria-label="High priority" />}{task.time}</span>
                </label>
              ))}
              {tasks.length === 0 && <p className="dash-empty">Your list is all clear. There’s always time for cocoa.</p>}
            </div>
          </section>
        </div>

        <div className="dash-column dash-side-column">
          <section className="dash-panel dash-sleigh" aria-labelledby={`${id}-sleigh`}>
            <div className="dash-panel-header">
              <h2 className="dash-panel-title" id={`${id}-sleigh`}>Sleigh status</h2>
              <span className="dash-sleigh-badge"><span aria-hidden="true" />On track</span>
            </div>
            <img className="dash-sleigh-illustration" src={assetUrl('illustrations/sleigh.svg')} alt="Christmas sleigh filled with gifts, ready for its journey" loading="lazy" decoding="async" draggable={false} />
            <h3 className="dash-sleigh-heading">Almost ready for takeoff</h3>
            <div className="dash-sleigh-progress-label"><span>Christmas Eve readiness</span><strong>86%</strong></div>
            <div className="dash-sleigh-progress" role="progressbar" aria-label="Sleigh readiness" aria-valuemin={0} aria-valuemax={100} aria-valuenow={86}><span /></div>
            <button type="button" className="dash-route-button" onClick={onPlanRoute}>Plan the route <ArrowUpRight size={15} strokeWidth={1.7} aria-hidden="true" /></button>
          </section>

          <section className="dash-panel dash-around" aria-labelledby={`${id}-around`}>
            <div className="dash-panel-header"><h2 className="dash-panel-title" id={`${id}-around`}>Around the Pole</h2><span className="dash-around-caption">The latest</span></div>
            <ul className="dash-announcements">
              <li className="dash-announcement">
                <span className="dash-announcement-icon dash-announcement-icon--cocoa"><Coffee size={16} strokeWidth={1.6} aria-hidden="true" /></span>
                <div className="dash-announcement-body"><h3>Cocoa break at 3</h3><p>A warm cup. A well-earned pause.</p><span className="dash-announcement-time">12 min ago</span></div>
              </li>
              <li className="dash-announcement">
                <span className="dash-announcement-icon dash-announcement-icon--wishes"><Mail size={16} strokeWidth={1.6} aria-hidden="true" /></span>
                <div className="dash-announcement-body"><h3>New wishes have landed</h3><p>124 letters, a whole lot of wonder.</p><span className="dash-announcement-time">32 min ago</span></div>
              </li>
            </ul>
            <button type="button" className="dash-briefing-button" onClick={onOpenBriefing}>Read the daily briefing <ArrowRight size={14} strokeWidth={1.7} aria-hidden="true" /></button>
          </section>
        </div>
      </div>
    </div>
  );
}
