import { useId, useRef, useState } from 'react'
import { ArrowRight, Gift, Sparkles } from 'lucide-react'
import type { NewBatchInput, ToyCategory } from '../types'
import { validateNewBatch } from '../lib/workspace'
import { Dialog } from './Dialog'

interface CreateBatchProps {
  onClose: () => void
  onSubmit: (input: NewBatchInput) => void
}

export function CreateBatch({ onClose, onSubmit }: CreateBatchProps) {
  const id = useId()
  const form = useRef<HTMLFormElement>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [values, setValues] = useState({
    name: '', category: 'plush' as ToyCategory, quantity: '100', destination: '',
    elf: 'Juniper Evergreen', priority: 'normal' as 'normal' | 'high', note: '',
  })

  function update<K extends keyof typeof values>(key: K, value: typeof values[K]) {
    setValues((current) => ({ ...current, [key]: value }))
    if (errors[key]) setErrors((current) => { const next = { ...current }; delete next[key]; return next })
  }

  const errorFor = (key: string) => errors[key] ? <span id={`${id}-${key}-error`} className="field-error">{errors[key]}</span> : null

  return (
    <Dialog title="A new little wonder" eyebrow="LET’S MAKE SOME CHRISTMAS MAGIC" onClose={onClose} wide>
      <p className="dialog-description">Every great gift starts with a small idea. Give yours a name, and we’ll take it from here.</p>
      <form
        ref={form}
        className="batch-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          const input: NewBatchInput = { ...values, quantity: Number(values.quantity) }
          const validation = validateNewBatch(input)
          if (Object.keys(validation).length) {
            setErrors(validation)
            const first = Object.keys(validation)[0]
            form.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus()
            return
          }
          onSubmit(input)
        }}
      >
        <div className="form-field form-field--full">
          <label htmlFor={`${id}-name`}>Toy name <span aria-hidden="true">*</span></label>
          <input autoFocus data-dialog-autofocus id={`${id}-name`} name="name" value={values.name} onChange={(e) => update('name', e.target.value)} placeholder="e.g. Aurora music box" required maxLength={80} aria-invalid={!!errors.name} aria-describedby={errors.name ? `${id}-name-error` : undefined} />
          {errorFor('name')}
        </div>
        <div className="form-field">
          <label htmlFor={`${id}-category`}>Toy category</label>
          <select id={`${id}-category`} name="category" value={values.category} onChange={(e) => update('category', e.target.value as ToyCategory)}>
            <option value="plush">Plush toys</option><option value="wooden">Wooden toys</option><option value="tech">Tech toys</option><option value="creative">Creative toys</option>
          </select>
        </div>
        <div className="form-field">
          <label htmlFor={`${id}-quantity`}>Quantity <span aria-hidden="true">*</span></label>
          <input id={`${id}-quantity`} name="quantity" type="number" min={1} max={10000} step={1} value={values.quantity} onChange={(e) => update('quantity', e.target.value)} required aria-invalid={!!errors.quantity} aria-describedby={errors.quantity ? `${id}-quantity-error` : undefined} />
          {errorFor('quantity')}
        </div>
        <div className="form-field form-field--full">
          <label htmlFor={`${id}-destination`}>Destination <span aria-hidden="true">*</span></label>
          <input id={`${id}-destination`} name="destination" value={values.destination} onChange={(e) => update('destination', e.target.value)} placeholder="e.g. Oslo, Norway" required maxLength={100} aria-invalid={!!errors.destination} aria-describedby={errors.destination ? `${id}-destination-error` : undefined} />
          {errorFor('destination')}
        </div>
        <div className="form-field">
          <label htmlFor={`${id}-elf`}>Assigned elf</label>
          <select id={`${id}-elf`} name="elf" value={values.elf} onChange={(e) => update('elf', e.target.value)}>
            {['Juniper Evergreen', 'Pip Pine', 'Nova Tinsel', 'Mira Merry', 'Holly Hearth', 'Wren Winter'].map((elf) => <option key={elf}>{elf}</option>)}
          </select>
        </div>
        <div className="form-field">
          <label htmlFor={`${id}-priority`}>Priority</label>
          <select id={`${id}-priority`} name="priority" value={values.priority} onChange={(e) => update('priority', e.target.value as 'normal' | 'high')}>
            <option value="normal">Normal — a little steady magic</option><option value="high">High — wishes can’t wait</option>
          </select>
        </div>
        <div className="form-field form-field--full">
          <label htmlFor={`${id}-note`}>A note for the makers <span className="optional">(optional)</span></label>
          <textarea id={`${id}-note`} name="note" value={values.note} onChange={(e) => update('note', e.target.value)} rows={2} maxLength={500} placeholder="Any special details, materials, or extra sparkle?" />
        </div>
        {Object.keys(errors).length > 0 && <p role="alert" className="form-alert">A little detail is missing. Please check the highlighted fields.</p>}
        <div className="form-note"><Sparkles size={15} aria-hidden="true" /><span>Starts in the queue. Kept in this browser, no paperwork required.</span></div>
        <div className="dialog-actions">
          <button type="button" className="button button--secondary" onClick={onClose}>Not just yet</button>
          <button type="submit" className="button button--primary"><Gift size={16} aria-hidden="true" />Create batch<ArrowRight size={15} aria-hidden="true" /></button>
        </div>
      </form>
    </Dialog>
  )
}
