import { ArrowRight, Check, CheckCheck, ClipboardCheck, Clock3, Flag, Gift, Hammer, MapPin, PackageCheck, Sparkles, User } from 'lucide-react'
import { STAGE_LABELS, NEXT_STAGE_ACTION } from '../data'
import { batchProgress, STAGES } from '../lib/workspace'
import { assetUrl } from '../lib/assetUrl'
import type { ToyBatch } from '../types'
import { Dialog } from './Dialog'

interface BatchDetailProps {
  batch: ToyBatch
  onClose: () => void
  onAdvance: (id: string) => void
}

const STAGE_ICONS = [Gift, Hammer, ClipboardCheck, PackageCheck]

export function BatchDetail({ batch, onClose, onAdvance }: BatchDetailProps) {
  const progress = batchProgress(batch)
  const currentIndex = STAGES.indexOf(batch.stage)
  return (
    <Dialog title={batch.name} eyebrow={`A LITTLE WONDER · ${batch.id}`} onClose={onClose} wide>
      <div className="detail-intro">
        <div className="detail-toy" style={{ backgroundColor: batch.color }}>
          {batch.icon === 'bear' ? <img src={assetUrl('illustrations/toy-bear.svg')} alt="A little teddy bear with a festive scarf" /> : <Gift size={50} strokeWidth={1.2} aria-hidden="true" />}
        </div>
        <div className="detail-intro-copy">
          <span className={`status-pill status-pill--${batch.stage}`}><span />{STAGE_LABELS[batch.stage]}</span>
          <h3>{batch.quantity.toLocaleString()} little reasons to smile</h3>
          <p>{batch.note}</p>
        </div>
      </div>
      <div className="detail-facts">
        <div><MapPin size={17} aria-hidden="true" /><span>Destination<strong>{batch.destination}</strong></span></div>
        <div><User size={17} aria-hidden="true" /><span>Made with care by<strong>{batch.elf}</strong></span></div>
        <div><Clock3 size={17} aria-hidden="true" /><span>On the nice list for<strong>{batch.due}</strong></span></div>
        <div><Flag size={17} aria-hidden="true" /><span>Priority<strong>{batch.priority === 'high' ? 'High — wishes can’t wait' : 'Normal — steady magic'}</strong></span></div>
      </div>
      <div className="detail-progress-label"><span>Crafting progress</span><strong>{batch.completed.toLocaleString()} / {batch.quantity.toLocaleString()} toys · {progress}%</strong></div>
      <progress className="detail-progress" value={progress} max={100} aria-label="Batch crafting progress">{progress}%</progress>
      <ol className="detail-timeline" aria-label="Batch production stages">
        {STAGES.map((stage, index) => {
          const Icon = STAGE_ICONS[index]
          return <li key={stage} className={index <= currentIndex ? 'is-reached' : ''} aria-current={index === currentIndex ? 'step' : undefined}>
            <span className="detail-stage-icon">{index < currentIndex ? <Check size={17} aria-hidden="true" /> : <Icon size={17} aria-hidden="true" />}</span>
            <span>{STAGE_LABELS[stage]}</span>
          </li>
        })}
      </ol>
      {batch.stage === 'quality' && <div className="detail-quality-note"><ClipboardCheck size={17} aria-hidden="true" /><p>By marking this batch ready, you confirm that its safety and quality checks are complete.</p></div>}
      {batch.stage === 'ready' && <div className="detail-quality-note detail-quality-note--ready"><Sparkles size={18} aria-hidden="true" /><p>Wrapped, checked, and full of wonder. This batch is ready for Santa’s sleigh.</p></div>}
      <div className="dialog-actions">
        <button type="button" className="button button--secondary" onClick={onClose}>Back to the workshop</button>
        {batch.stage !== 'ready'
          ? <button type="button" className="button button--primary" onClick={() => onAdvance(batch.id)}>{NEXT_STAGE_ACTION[batch.stage]}<ArrowRight size={16} aria-hidden="true" /></button>
          : <button type="button" className="button button--primary" onClick={onClose}><CheckCheck size={16} aria-hidden="true" />All wrapped up</button>}
      </div>
    </Dialog>
  )
}
