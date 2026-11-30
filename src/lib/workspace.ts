import { createInitialState } from '../data'
import type { BatchStage, NewBatchInput, ToyBatch, WorkspaceState } from '../types'

export const STORAGE_KEY = 'elfos-workspace-v1'
export const STAGES: BatchStage[] = ['queued', 'crafting', 'quality', 'ready']

export function advanceBatch(batch: ToyBatch): ToyBatch {
  if (batch.stage === 'ready') return batch
  const stage = STAGES[STAGES.indexOf(batch.stage) + 1]
  return {
    ...batch,
    stage,
    completed: stage === 'crafting' ? Math.max(batch.completed, Math.round(batch.quantity * 0.15)) : batch.quantity,
  }
}

export function batchProgress(batch: ToyBatch): number {
  if (batch.quantity <= 0) return 0
  return Math.min(100, Math.max(0, Math.round((batch.completed / batch.quantity) * 100)))
}

export function validateNewBatch(input: NewBatchInput): Record<string, string> {
  const errors: Record<string, string> = {}
  if (input.name.trim().length < 3) errors.name = 'Give your toy a name with at least 3 characters.'
  if (input.name.trim().length > 80) errors.name = 'Keep the toy name to 80 characters or fewer.'
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 10_000) {
    errors.quantity = 'Choose a whole number between 1 and 10,000.'
  }
  if (input.destination.trim().length < 2) errors.destination = 'Add a destination for these little wonders.'
  if (!['plush', 'wooden', 'tech', 'creative'].includes(input.category)) errors.category = 'Choose a toy category.'
  if (!input.elf.trim()) errors.elf = 'Choose an elf to lead this batch.'
  if (!['normal', 'high'].includes(input.priority)) errors.priority = 'Choose normal or high priority.'
  return errors
}

export function createBatch(input: NewBatchInput, existing: ToyBatch[]): ToyBatch {
  const errors = validateNewBatch(input)
  if (Object.keys(errors).length) throw new Error(Object.values(errors)[0])
  const maxId = existing.reduce((max, batch) => {
    const match = /^TB-(\d+)$/.exec(batch.id)
    const numericId = match ? BigInt(match[1]) : 0n
    return numericId > max ? numericId : max
  }, 2400n)
  const colors = { plush: '#e7eee3', wooden: '#f5e8db', tech: '#e9e7f3', creative: '#f7efd7' }
  const icons = { plush: 'bear', wooden: 'train', tech: 'rocket', creative: 'paint' } as const
  return {
    ...input,
    name: input.name.trim(),
    destination: input.destination.trim(),
    elf: input.elf.trim(),
    note: input.note.trim() || 'A new little wonder, waiting for a little workshop magic.',
    id: `TB-${maxId + 1n}`,
    completed: 0,
    stage: 'queued',
    color: colors[input.category],
    icon: icons[input.category],
    due: 'Tomorrow, 16:00',
  }
}

function isBatch(value: unknown): value is ToyBatch {
  if (!value || typeof value !== 'object') return false
  const b = value as Partial<ToyBatch>
  return typeof b.id === 'string' && /^TB-\d+$/.test(b.id) &&
    typeof b.name === 'string' && b.name.trim().length > 0 &&
    typeof b.quantity === 'number' && Number.isInteger(b.quantity) && b.quantity > 0 && b.quantity <= 10_000 &&
    typeof b.completed === 'number' && Number.isInteger(b.completed) && b.completed >= 0 && b.completed <= b.quantity &&
    STAGES.includes(b.stage as BatchStage) &&
    ['plush', 'wooden', 'tech', 'creative'].includes(b.category as string) &&
    ['normal', 'high'].includes(b.priority as string) &&
    ['bear', 'train', 'rocket', 'paint', 'music', 'puzzle'].includes(b.icon as string) &&
    ['destination', 'elf', 'color', 'due', 'note'].every((key) => typeof b[key as keyof ToyBatch] === 'string')
}

export function isWorkspaceState(value: unknown): value is WorkspaceState {
  if (!value || typeof value !== 'object') return false
  const state = value as Partial<WorkspaceState>
  return state.version === 1 &&
    Array.isArray(state.batches) && state.batches.length > 0 && state.batches.every(isBatch) &&
    new Set(state.batches.map((batch) => batch.id)).size === state.batches.length &&
    Array.isArray(state.tasks) && state.tasks.every((task) => task && typeof task.id === 'string' &&
      typeof task.title === 'string' && typeof task.detail === 'string' && typeof task.time === 'string' &&
      typeof task.done === 'boolean' && ['normal', 'high'].includes(task.priority)) &&
    !!state.preferences && ['sound', 'snow', 'compact'].every((key) => typeof state.preferences?.[key as keyof typeof state.preferences] === 'boolean')
}

export function readWorkspace(storage?: Pick<Storage, 'getItem'>): WorkspaceState {
  try {
    const raw = storage?.getItem(STORAGE_KEY)
    if (raw) {
      const parsed: unknown = JSON.parse(raw)
      if (isWorkspaceState(parsed)) return parsed
    }
  } catch {
    // Private browsing, old demo data, or an unavailable storage device must not block the workshop.
  }
  return createInitialState()
}

export function saveWorkspace(storage: Pick<Storage, 'setItem'> | undefined, state: WorkspaceState): boolean {
  try {
    if (!storage) return false
    storage.setItem(STORAGE_KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}
