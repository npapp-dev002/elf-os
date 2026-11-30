import { describe, expect, it, vi } from 'vitest'
import { createInitialState, INITIAL_BATCHES, INITIAL_TASKS } from '../data'
import type { BatchStage, NewBatchInput, ToyBatch, WorkspaceState } from '../types'
import {
  advanceBatch,
  batchProgress,
  createBatch,
  initials,
  isWorkspaceState,
  readWorkspace,
  saveWorkspace,
  STAGES,
  STORAGE_KEY,
  validateNewBatch,
} from './workspace'

function makeBatch(overrides: Partial<ToyBatch> = {}): ToyBatch {
  return { ...INITIAL_BATCHES[2], id: 'TB-2401', quantity: 100, completed: 0, ...overrides }
}

function makeInput(overrides: Partial<NewBatchInput> = {}): NewBatchInput {
  return {
    name: 'Snowdrop bear',
    category: 'plush',
    quantity: 100,
    destination: 'Oslo, Norway',
    elf: 'Juniper Evergreen',
    priority: 'normal',
    note: 'Hand-stitched little scarves.',
    ...overrides,
  }
}

function freezeWorkspace(state: WorkspaceState): WorkspaceState {
  state.batches.forEach((batch) => Object.freeze(batch))
  state.tasks.forEach((task) => Object.freeze(task))
  Object.freeze(state.batches)
  Object.freeze(state.tasks)
  Object.freeze(state.preferences)
  return Object.freeze(state)
}

function mockStorage(raw: string | null) {
  return { getItem: vi.fn<Storage['getItem']>().mockReturnValue(raw) }
}

describe('advanceBatch', () => {
  it('defines the complete, ordered production workflow', () => {
    expect(STAGES).toEqual(['queued', 'crafting', 'quality', 'ready'])
  })

  const transitions: {
    stage: BatchStage
    next: BatchStage
    completed: number
    expectedCompleted: number
  }[] = [
    { stage: 'queued', next: 'crafting', completed: 0, expectedCompleted: 15 },
    { stage: 'crafting', next: 'quality', completed: 15, expectedCompleted: 100 },
    { stage: 'quality', next: 'ready', completed: 100, expectedCompleted: 100 },
  ]

  it.each(transitions)('moves $stage to $next without changing the source batch', ({ stage, next, completed, expectedCompleted }) => {
    const batch = Object.freeze(makeBatch({ stage, completed }))
    const snapshot = { ...batch }

    const advanced = advanceBatch(batch)

    expect(advanced).toEqual({ ...snapshot, stage: next, completed: expectedCompleted })
    expect(advanced).not.toBe(batch)
    expect(batch).toEqual(snapshot)
  })

  it.each([
    { quantity: 1, completed: 0, expected: 0 },
    { quantity: 3, completed: 0, expected: 0 },
    { quantity: 4, completed: 0, expected: 1 },
    { quantity: 10, completed: 0, expected: 2 },
    { quantity: 100, completed: 1, expected: 15 },
    { quantity: 100, completed: 15, expected: 15 },
    { quantity: 100, completed: 25, expected: 25 },
    { quantity: 640, completed: 416, expected: 416 },
  ])('starts quantity $quantity with $completed completed at $expected units', ({ quantity, completed, expected }) => {
    expect(advanceBatch(makeBatch({ stage: 'queued', quantity, completed }))).toMatchObject({
      stage: 'crafting',
      completed: expected,
    })
  })

  it('finishes every unit when a crafting batch enters quality control', () => {
    expect(advanceBatch(makeBatch({ stage: 'crafting', quantity: 10_000, completed: 1 }))).toMatchObject({
      stage: 'quality',
      completed: 10_000,
    })
  })

  it('returns a ready batch unchanged, including its reference', () => {
    const batch = Object.freeze(makeBatch({ stage: 'ready', completed: 100 }))

    expect(advanceBatch(batch)).toBe(batch)
    expect(advanceBatch(advanceBatch(batch))).toBe(batch)
  })

  it('can advance a new batch through the whole workflow without mutating any previous stage', () => {
    const queued = Object.freeze(makeBatch())
    const crafting = Object.freeze(advanceBatch(queued))
    const quality = Object.freeze(advanceBatch(crafting))
    const ready = advanceBatch(quality)

    expect([queued.stage, crafting.stage, quality.stage, ready.stage]).toEqual(STAGES)
    expect([queued.completed, crafting.completed, quality.completed, ready.completed]).toEqual([0, 15, 100, 100])
  })
})

describe('batchProgress', () => {
  it.each([
    { quantity: 0, completed: 10, expected: 0 },
    { quantity: -10, completed: 5, expected: 0 },
    { quantity: 100, completed: 0, expected: 0 },
    { quantity: 100, completed: 25, expected: 25 },
    { quantity: 3, completed: 1, expected: 33 },
    { quantity: 3, completed: 2, expected: 67 },
    { quantity: 8, completed: 1, expected: 13 },
    { quantity: 100, completed: 100, expected: 100 },
    { quantity: 100, completed: 120, expected: 100 },
    { quantity: 100, completed: -20, expected: 0 },
    { quantity: 10_000, completed: 9_999, expected: 100 },
  ])('returns $expected% for $completed / $quantity units', ({ quantity, completed, expected }) => {
    expect(batchProgress(makeBatch({ quantity, completed }))).toBe(expected)
  })

  it('does not mutate the batch while calculating progress', () => {
    const batch = Object.freeze(makeBatch({ quantity: 3, completed: 1 }))
    const snapshot = { ...batch }

    expect(batchProgress(batch)).toBe(33)
    expect(batch).toEqual(snapshot)
  })
})

describe('validateNewBatch', () => {
  it('accepts a complete valid input', () => {
    expect(validateNewBatch(makeInput())).toEqual({})
  })

  it.each([1, 10_000])('accepts the quantity boundary %s', (quantity) => {
    expect(validateNewBatch(makeInput({ quantity }))).toEqual({})
  })

  it.each(['abc', 'a'.repeat(80), `  ${'a'.repeat(80)}  `])('accepts a name within the trimmed length boundaries: %s', (name) => {
    expect(validateNewBatch(makeInput({ name }))).toEqual({})
  })

  it('validates trimmed text while preserving the original input', () => {
    const input = Object.freeze(makeInput({ name: '  Toy  ', destination: '\tNO\n', elf: '  Elf  ', note: '   ' }))
    const snapshot = { ...input }

    expect(validateNewBatch(input)).toEqual({})
    expect(input).toEqual(snapshot)
  })

  it.each(['plush', 'wooden', 'tech', 'creative'] as const)('accepts the %s category', (category) => {
    expect(validateNewBatch(makeInput({ category }))).toEqual({})
  })

  it.each(['normal', 'high'] as const)('accepts %s priority', (priority) => {
    expect(validateNewBatch(makeInput({ priority }))).toEqual({})
  })

  it.each(['', ' ', 'ab', '\tab\n'])('rejects a name shorter than three trimmed characters: %j', (name) => {
    expect(validateNewBatch(makeInput({ name }))).toEqual({
      name: 'Give your toy a name with at least 3 characters.',
    })
  })

  it.each(['a'.repeat(81), `  ${'a'.repeat(81)}  `])('rejects a name longer than 80 trimmed characters: %s', (name) => {
    expect(validateNewBatch(makeInput({ name }))).toEqual({ name: 'Keep the toy name to 80 characters or fewer.' })
  })

  it.each([0, -1, 10_001, 1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('rejects invalid numeric quantity %s', (quantity) => {
    expect(validateNewBatch(makeInput({ quantity }))).toEqual({
      quantity: 'Choose a whole number between 1 and 10,000.',
    })
  })

  it('does not coerce a numeric string into a valid quantity', () => {
    const input = { ...makeInput(), quantity: '100' } as unknown as NewBatchInput

    expect(validateNewBatch(input)).toEqual({ quantity: 'Choose a whole number between 1 and 10,000.' })
  })

  it.each(['', ' \n\t', 'A', ' A '])('rejects a destination shorter than two trimmed characters: %j', (destination) => {
    expect(validateNewBatch(makeInput({ destination }))).toEqual({
      destination: 'Add a destination for these little wonders.',
    })
  })

  it.each(['', ' \n\t'])('rejects an empty elf assignment: %j', (elf) => {
    expect(validateNewBatch(makeInput({ elf }))).toEqual({ elf: 'Choose an elf to lead this batch.' })
  })

  it.each(['', 'doll', 'PLUSH', null, undefined])('rejects an unsupported category: %j', (category) => {
    const input = { ...makeInput(), category } as unknown as NewBatchInput

    expect(validateNewBatch(input)).toEqual({ category: 'Choose a toy category.' })
  })

  it.each(['', 'urgent', 'HIGH', null, undefined])('rejects an unsupported priority: %j', (priority) => {
    const input = { ...makeInput(), priority } as unknown as NewBatchInput

    expect(validateNewBatch(input)).toEqual({ priority: 'Choose normal or high priority.' })
  })

  it('reports every invalid field together, without adding an error for an empty note', () => {
    const input = {
      name: ' ',
      quantity: 0,
      destination: ' ',
      category: 'invalid',
      elf: ' ',
      priority: 'invalid',
      note: '',
    } as unknown as NewBatchInput

    expect(validateNewBatch(Object.freeze(input))).toEqual({
      name: 'Give your toy a name with at least 3 characters.',
      quantity: 'Choose a whole number between 1 and 10,000.',
      destination: 'Add a destination for these little wonders.',
      category: 'Choose a toy category.',
      elf: 'Choose an elf to lead this batch.',
      priority: 'Choose normal or high priority.',
    })
  })

  it('returns an independent error object on each validation', () => {
    const input = makeInput({ name: '' })
    const first = validateNewBatch(input)
    const second = validateNewBatch(input)
    first.name = 'Changed by the caller'

    expect(second.name).toBe('Give your toy a name with at least 3 characters.')
    expect(first).not.toBe(second)
  })
})

describe('createBatch', () => {
  it('creates a queued batch with all supplied values and workshop defaults', () => {
    const input = makeInput({ priority: 'high' })

    expect(createBatch(input, [])).toEqual({
      ...input,
      id: 'TB-2401',
      completed: 0,
      stage: 'queued',
      color: '#e7eee3',
      icon: 'bear',
      due: 'Tomorrow, 16:00',
    })
  })

  it.each([
    { category: 'plush', color: '#e7eee3', icon: 'bear' },
    { category: 'wooden', color: '#f5e8db', icon: 'train' },
    { category: 'tech', color: '#e9e7f3', icon: 'rocket' },
    { category: 'creative', color: '#f7efd7', icon: 'paint' },
  ] as const)('uses the correct appearance for $category toys', ({ category, color, icon }) => {
    expect(createBatch(makeInput({ category }), [])).toMatchObject({ category, color, icon })
  })

  it('trims all submitted text fields without mutating the input or existing batches', () => {
    const input = Object.freeze(makeInput({
      name: '  Little   artist kit \n',
      destination: '\t Oslo, Norway  ',
      elf: '  Juniper Evergreen \n',
      note: '\n Hand-stitched little scarves. \t',
    }))
    const inputSnapshot = { ...input }
    const existing = createInitialState().batches
    const existingSnapshot = existing.map((batch) => ({ ...batch }))
    existing.forEach((batch) => Object.freeze(batch))
    Object.freeze(existing)

    const created = createBatch(input, existing)

    expect(created).toMatchObject({
      name: 'Little   artist kit',
      destination: 'Oslo, Norway',
      elf: 'Juniper Evergreen',
      note: 'Hand-stitched little scarves.',
    })
    expect(input).toEqual(inputSnapshot)
    expect(existing).toEqual(existingSnapshot)
    expect(existing).not.toContain(created)
  })

  it.each(['', ' \n\t '])('supplies the default note for blank input %j', (note) => {
    expect(createBatch(makeInput({ note }), []).note).toBe('A new little wonder, waiting for a little workshop magic.')
  })

  it.each([
    { label: 'an empty workspace', ids: [], expected: 'TB-2401' },
    { label: 'the initial workspace', ids: INITIAL_BATCHES.map((batch) => batch.id), expected: 'TB-2409' },
    { label: 'IDs below the workshop baseline', ids: ['TB-2399', 'TB-0001'], expected: 'TB-2401' },
    { label: 'unordered IDs', ids: ['TB-2800', 'TB-2401', 'TB-2700'], expected: 'TB-2801' },
    { label: 'gaps in the ID sequence', ids: ['TB-2401', 'TB-2409'], expected: 'TB-2410' },
    { label: 'leading zeroes in an ID', ids: ['TB-003000', 'TB-2499'], expected: 'TB-3001' },
    { label: 'unparseable legacy IDs', ids: ['TB-invalid', 'old-demo'], expected: 'TB-2401' },
  ])('allocates $expected after $label', ({ ids, expected }) => {
    const existing = ids.map((id) => makeBatch({ id }))

    expect(createBatch(makeInput(), existing).id).toBe(expected)
  })

  it('keeps IDs unique across repeated additions', () => {
    const existing = createInitialState().batches
    const initialIds = existing.map((batch) => batch.id)

    for (let index = 0; index < 30; index += 1) {
      const created = createBatch(makeInput({ name: `Toy batch ${index}` }), existing)
      expect(existing.some((batch) => batch.id === created.id)).toBe(false)
      existing.push(created)
    }

    expect(new Set(existing.map((batch) => batch.id)).size).toBe(existing.length)
    expect(existing.slice(0, initialIds.length).map((batch) => batch.id)).toEqual(initialIds)
    expect(existing.at(-1)?.id).toBe('TB-2438')
    expect(isWorkspaceState({ ...createInitialState(), batches: existing })).toBe(true)
  })

  it('does not reuse an existing ID when its suffix exceeds the safe integer range', () => {
    const existing = [makeBatch({ id: 'TB-9007199254740992' })]
    const created = createBatch(makeInput(), existing)

    expect(created.id).toMatch(/^TB-\d+$/)
    expect(existing.map((batch) => batch.id)).not.toContain(created.id)
  })

  const invalidInputs: { label: string; overrides: Record<string, unknown>; message: string }[] = [
    { label: 'name', overrides: { name: '' }, message: 'Give your toy a name with at least 3 characters.' },
    { label: 'quantity', overrides: { quantity: 0 }, message: 'Choose a whole number between 1 and 10,000.' },
    { label: 'destination', overrides: { destination: '' }, message: 'Add a destination for these little wonders.' },
    { label: 'category', overrides: { category: 'invalid' }, message: 'Choose a toy category.' },
    { label: 'elf', overrides: { elf: '' }, message: 'Choose an elf to lead this batch.' },
    { label: 'priority', overrides: { priority: 'invalid' }, message: 'Choose normal or high priority.' },
  ]

  it.each(invalidInputs)('rejects an invalid $label instead of creating a batch', ({ overrides, message }) => {
    const input = Object.freeze({ ...makeInput(), ...overrides } as NewBatchInput)
    const existing = createInitialState().batches
    const snapshot = existing.map((batch) => ({ ...batch }))
    Object.freeze(existing)

    expect(() => createBatch(input, existing)).toThrow(message)
    expect(existing).toEqual(snapshot)
  })

  it('throws the first validation message when multiple fields are invalid', () => {
    expect(() => createBatch(makeInput({ name: '', quantity: 0, destination: '' }), [])).toThrow(
      'Give your toy a name with at least 3 characters.',
    )
  })
})

describe('isWorkspaceState', () => {
  it('accepts the complete initial workspace without mutating it', () => {
    const state = freezeWorkspace(createInitialState())
    const snapshot = createInitialState()

    expect(isWorkspaceState(state)).toBe(true)
    expect(state).toEqual(snapshot)
  })

  it('accepts an empty task list and every combination of boolean preferences', () => {
    for (const sound of [false, true]) {
      for (const snow of [false, true]) {
        for (const compact of [false, true]) {
          expect(isWorkspaceState({ ...createInitialState(), tasks: [], preferences: { sound, snow, compact } })).toBe(true)
        }
      }
    }
  })

  it.each(STAGES)('accepts the %s batch stage', (stage) => {
    expect(isWorkspaceState({ ...createInitialState(), batches: [makeBatch({ stage })] })).toBe(true)
  })

  it.each(['plush', 'wooden', 'tech', 'creative'] as const)('accepts the %s batch category', (category) => {
    expect(isWorkspaceState({ ...createInitialState(), batches: [makeBatch({ category })] })).toBe(true)
  })

  it.each(['bear', 'train', 'rocket', 'paint', 'music', 'puzzle'] as const)('accepts the %s batch icon', (icon) => {
    expect(isWorkspaceState({ ...createInitialState(), batches: [makeBatch({ icon })] })).toBe(true)
  })

  it.each(['normal', 'high'] as const)('accepts %s priority for batches and tasks', (priority) => {
    const state = createInitialState()

    expect(isWorkspaceState({
      ...state,
      batches: [makeBatch({ priority })],
      tasks: [{ ...state.tasks[0], priority }],
    })).toBe(true)
  })

  it.each([
    { quantity: 1, completed: 0 },
    { quantity: 1, completed: 1 },
    { quantity: 10_000, completed: 0 },
    { quantity: 10_000, completed: 10_000 },
  ])('accepts valid unit boundaries $completed / $quantity', ({ quantity, completed }) => {
    expect(isWorkspaceState({ ...createInitialState(), batches: [makeBatch({ quantity, completed })] })).toBe(true)
  })

  it('tolerates additional metadata in an otherwise valid workspace', () => {
    expect(isWorkspaceState({ ...createInitialState(), lastOpened: '2026-11-30' })).toBe(true)
  })

  it.each([null, undefined, false, true, 1, 'workspace', [], {}].map((value) => ({ value })))('rejects non-workspace value $value', ({ value }) => {
    expect(isWorkspaceState(value)).toBe(false)
  })

  it.each([undefined, null, 0, 2, '1', true])('rejects unsupported schema version %j', (version) => {
    expect(isWorkspaceState({ ...createInitialState(), version })).toBe(false)
  })

  it.each(['version', 'batches', 'tasks', 'preferences'])('rejects a missing top-level %s field', (field) => {
    const state: Record<string, unknown> = { ...createInitialState() }
    delete state[field]

    expect(isWorkspaceState(state)).toBe(false)
  })

  it.each([undefined, null, {}, 'batches', []].map((batches) => ({ batches })))('rejects an invalid or empty batch collection $batches', ({ batches }) => {
    expect(isWorkspaceState({ ...createInitialState(), batches })).toBe(false)
  })

  it.each([null, undefined, {}, [], 'batch', 12].map((batch) => ({ batch })))('rejects an invalid batch entry $batch', ({ batch }) => {
    expect(isWorkspaceState({ ...createInitialState(), batches: [batch] })).toBe(false)
  })

  it('rejects a malformed entry even when the other batches are valid', () => {
    const state = createInitialState()

    expect(isWorkspaceState({ ...state, batches: [...state.batches, { id: 'TB-9999' }] })).toBe(false)
  })

  it('rejects duplicate batch IDs even when their other fields differ', () => {
    expect(isWorkspaceState({
      ...createInitialState(),
      batches: [makeBatch(), makeBatch({ name: 'Another toy', quantity: 20 })],
    })).toBe(false)
  })

  const batchFields: (keyof ToyBatch)[] = [
    'id', 'name', 'quantity', 'completed', 'stage', 'category', 'priority', 'icon',
    'destination', 'elf', 'color', 'due', 'note',
  ]

  it.each(batchFields)('rejects a batch missing %s', (field) => {
    const batch: Record<string, unknown> = { ...makeBatch() }
    delete batch[field]

    expect(isWorkspaceState({ ...createInitialState(), batches: [batch] })).toBe(false)
  })

  const invalidBatchFields: { label: string; field: keyof ToyBatch; value: unknown }[] = [
    { label: 'a numeric ID', field: 'id', value: 2401 },
    { label: 'an ID without the prefix', field: 'id', value: '2401' },
    { label: 'a lowercase ID prefix', field: 'id', value: 'tb-2401' },
    { label: 'an empty ID suffix', field: 'id', value: 'TB-' },
    { label: 'a negative ID suffix', field: 'id', value: 'TB--1' },
    { label: 'a fractional ID suffix', field: 'id', value: 'TB-1.5' },
    { label: 'a nonnumeric ID suffix', field: 'id', value: 'TB-2401x' },
    { label: 'leading whitespace in an ID', field: 'id', value: ' TB-2401' },
    { label: 'trailing whitespace in an ID', field: 'id', value: 'TB-2401 ' },
    { label: 'a numeric name', field: 'name', value: 123 },
    { label: 'a null name', field: 'name', value: null },
    { label: 'an empty name', field: 'name', value: '' },
    { label: 'a whitespace-only name', field: 'name', value: ' \n\t ' },
    { label: 'zero quantity', field: 'quantity', value: 0 },
    { label: 'negative quantity', field: 'quantity', value: -1 },
    { label: 'fractional quantity', field: 'quantity', value: 1.5 },
    { label: 'quantity over 10,000', field: 'quantity', value: 10_001 },
    { label: 'NaN quantity', field: 'quantity', value: Number.NaN },
    { label: 'infinite quantity', field: 'quantity', value: Number.POSITIVE_INFINITY },
    { label: 'string quantity', field: 'quantity', value: '100' },
    { label: 'negative completed units', field: 'completed', value: -1 },
    { label: 'completed units exceeding quantity', field: 'completed', value: 101 },
    { label: 'fractional completed units', field: 'completed', value: 1.5 },
    { label: 'NaN completed units', field: 'completed', value: Number.NaN },
    { label: 'infinite completed units', field: 'completed', value: Number.POSITIVE_INFINITY },
    { label: 'string completed units', field: 'completed', value: '0' },
    { label: 'an unsupported stage', field: 'stage', value: 'shipped' },
    { label: 'a null stage', field: 'stage', value: null },
    { label: 'an unsupported category', field: 'category', value: 'doll' },
    { label: 'an unsupported priority', field: 'priority', value: 'urgent' },
    { label: 'an unsupported icon', field: 'icon', value: 'snowflake' },
    { label: 'a non-string destination', field: 'destination', value: 123 },
    { label: 'a non-string elf assignment', field: 'elf', value: null },
    { label: 'a non-string color', field: 'color', value: {} },
    { label: 'a non-string due time', field: 'due', value: false },
    { label: 'a non-string note', field: 'note', value: [] },
  ]

  it.each(invalidBatchFields)('rejects batches with $label', ({ field, value }) => {
    expect(isWorkspaceState({ ...createInitialState(), batches: [{ ...makeBatch(), [field]: value }] })).toBe(false)
  })

  it.each([undefined, null, {}, 'tasks', false].map((tasks) => ({ tasks })))('rejects an invalid task collection $tasks', ({ tasks }) => {
    expect(isWorkspaceState({ ...createInitialState(), tasks })).toBe(false)
  })

  it.each([undefined, null, {}, [], 'task', 12].map((task) => ({ task })))('rejects an invalid task entry $task', ({ task }) => {
    expect(isWorkspaceState({ ...createInitialState(), tasks: [task] })).toBe(false)
  })

  it.each(['id', 'title', 'detail', 'time', 'done', 'priority'])('rejects a task missing %s', (field) => {
    const task: Record<string, unknown> = { ...INITIAL_TASKS[0] }
    delete task[field]

    expect(isWorkspaceState({ ...createInitialState(), tasks: [task] })).toBe(false)
  })

  it.each([
    { label: 'numeric ID', field: 'id', value: 1 },
    { label: 'null title', field: 'title', value: null },
    { label: 'numeric detail', field: 'detail', value: 12 },
    { label: 'numeric time', field: 'time', value: 1030 },
    { label: 'numeric done flag', field: 'done', value: 0 },
    { label: 'string done flag', field: 'done', value: 'false' },
    { label: 'unsupported priority', field: 'priority', value: 'urgent' },
  ])('rejects tasks with $label', ({ field, value }) => {
    expect(isWorkspaceState({
      ...createInitialState(),
      tasks: [{ ...INITIAL_TASKS[0], [field]: value }],
    })).toBe(false)
  })

  it.each([undefined, null, {}, [], false, 'preferences'].map((preferences) => ({ preferences })))('rejects an invalid preference object $preferences', ({ preferences }) => {
    expect(isWorkspaceState({ ...createInitialState(), preferences })).toBe(false)
  })

  it.each(['sound', 'snow', 'compact'] as const)('rejects missing or nonboolean %s preferences', (field) => {
    const state = createInitialState()
    const preferences: Record<string, unknown> = { ...state.preferences }
    delete preferences[field]
    expect(isWorkspaceState({ ...state, preferences })).toBe(false)

    for (const value of [undefined, null, 0, 1, 'false', 'true']) {
      expect(isWorkspaceState({ ...state, preferences: { ...state.preferences, [field]: value } })).toBe(false)
    }
  })
})

describe('readWorkspace', () => {
  it('loads a valid persisted state using the versioned storage key', () => {
    const state = createInitialState()
    state.batches[0].name = 'Previously saved bear'
    state.tasks[0].done = true
    state.preferences = { sound: true, snow: false, compact: true }
    const storage = mockStorage(JSON.stringify(state))

    const restored = readWorkspace(storage)

    expect(restored).toEqual(state)
    expect(restored).not.toBe(state)
    expect(restored.batches[0]).not.toBe(state.batches[0])
    expect(storage.getItem).toHaveBeenCalledOnce()
    expect(storage.getItem).toHaveBeenCalledWith(STORAGE_KEY)
  })

  it('returns the initial workspace when no storage is provided', () => {
    expect(readWorkspace()).toEqual(createInitialState())
  })

  it.each([null, ''])('returns the initial workspace for an absent value %j', (raw) => {
    const storage = mockStorage(raw)

    expect(readWorkspace(storage)).toEqual(createInitialState())
    expect(storage.getItem).toHaveBeenCalledWith(STORAGE_KEY)
  })

  it.each([
    { label: 'malformed JSON', raw: '{this is not JSON' },
    { label: 'truncated JSON', raw: '{"version":1,' },
    { label: 'JSON null', raw: 'null' },
    { label: 'a JSON boolean', raw: 'false' },
    { label: 'a JSON string', raw: '"workspace"' },
    { label: 'an old array-only schema', raw: JSON.stringify(INITIAL_BATCHES) },
    { label: 'an old unversioned schema', raw: JSON.stringify({ batches: INITIAL_BATCHES, tasks: INITIAL_TASKS }) },
    { label: 'an unsupported version', raw: JSON.stringify({ ...createInitialState(), version: 2 }) },
    { label: 'an empty batch list', raw: JSON.stringify({ ...createInitialState(), batches: [] }) },
    { label: 'duplicate batch IDs', raw: JSON.stringify({ ...createInitialState(), batches: [makeBatch(), makeBatch()] }) },
    { label: 'invalid batch data', raw: JSON.stringify({ ...createInitialState(), batches: [makeBatch({ completed: 101 })] }) },
    { label: 'invalid task data', raw: JSON.stringify({ ...createInitialState(), tasks: [{ ...INITIAL_TASKS[0], done: 'false' }] }) },
    { label: 'invalid preferences', raw: JSON.stringify({ ...createInitialState(), preferences: { sound: true } }) },
  ])('recovers from $label', ({ raw }) => {
    expect(readWorkspace(mockStorage(raw))).toEqual(createInitialState())
  })

  it.each([
    new Error('Storage is unavailable'),
    new DOMException('Storage access was denied', 'SecurityError'),
  ])('recovers when reading storage throws %s', (error) => {
    const storage = { getItem: vi.fn<Storage['getItem']>().mockImplementation(() => { throw error }) }

    expect(() => readWorkspace(storage)).not.toThrow()
    expect(readWorkspace(storage)).toEqual(createInitialState())
  })

  it('recovers when even accessing the getItem method is blocked', () => {
    const storage = {
      get getItem(): Storage['getItem'] {
        throw new DOMException('Storage access was denied', 'SecurityError')
      },
    }

    expect(readWorkspace(storage)).toEqual(createInitialState())
  })

  it('returns independent initial state copies without sharing mutable seed data', () => {
    const batchesSnapshot = INITIAL_BATCHES.map((batch) => ({ ...batch }))
    const tasksSnapshot = INITIAL_TASKS.map((task) => ({ ...task }))
    const first = readWorkspace(mockStorage('{broken'))
    const second = readWorkspace(mockStorage(null))

    expect(first).not.toBe(second)
    expect(first.batches).not.toBe(second.batches)
    expect(first.tasks).not.toBe(second.tasks)
    expect(first.preferences).not.toBe(second.preferences)
    first.batches.forEach((batch, index) => {
      expect(batch).not.toBe(second.batches[index])
      expect(batch).not.toBe(INITIAL_BATCHES[index])
    })
    first.tasks.forEach((task, index) => {
      expect(task).not.toBe(second.tasks[index])
      expect(task).not.toBe(INITIAL_TASKS[index])
    })

    first.batches[0].name = 'Changed only in the first workspace'
    first.tasks[0].done = true
    first.preferences.sound = true
    first.batches.pop()
    first.tasks.pop()

    expect(second).toEqual(createInitialState())
    expect(INITIAL_BATCHES).toEqual(batchesSnapshot)
    expect(INITIAL_TASKS).toEqual(tasksSnapshot)
  })

  it('does not write or repair storage as a side effect of reading it', () => {
    const storage = { ...mockStorage('{broken'), setItem: vi.fn<Storage['setItem']>() }

    readWorkspace(storage)

    expect(storage.setItem).not.toHaveBeenCalled()
  })
})

describe('saveWorkspace', () => {
  it('writes the entire workspace as JSON and reports success without mutating it', () => {
    const state = freezeWorkspace(createInitialState())
    const storage = { setItem: vi.fn<Storage['setItem']>() }

    expect(saveWorkspace(storage, state)).toBe(true)
    expect(storage.setItem).toHaveBeenCalledOnce()
    expect(storage.setItem).toHaveBeenCalledWith(STORAGE_KEY, JSON.stringify(state))
    expect(JSON.parse(storage.setItem.mock.calls[0][1])).toEqual(state)
    expect(state).toEqual(createInitialState())
  })

  it('reports failure when storage is not available', () => {
    expect(saveWorkspace(undefined, createInitialState())).toBe(false)
  })

  it.each([
    new Error('Storage is unavailable'),
    new DOMException('Storage access was denied', 'SecurityError'),
    new DOMException('Storage quota is full', 'QuotaExceededError'),
  ])('reports failure without throwing when a write throws %s', (error) => {
    const state = freezeWorkspace(createInitialState())
    const storage = { setItem: vi.fn<Storage['setItem']>().mockImplementation(() => { throw error }) }

    expect(saveWorkspace(storage, state)).toBe(false)
    expect(storage.setItem).toHaveBeenCalledOnce()
    expect(state).toEqual(createInitialState())
  })

  it('reports failure when accessing the setItem method is blocked', () => {
    const storage = {
      get setItem(): Storage['setItem'] {
        throw new DOMException('Storage access was denied', 'SecurityError')
      },
    }

    expect(saveWorkspace(storage, createInitialState())).toBe(false)
  })

  it('reports serialization failure for circular data without attempting a write', () => {
    const state: WorkspaceState & { self?: WorkspaceState } = createInitialState()
    state.self = state
    const storage = { setItem: vi.fn<Storage['setItem']>() }

    expect(saveWorkspace(storage, state)).toBe(false)
    expect(storage.setItem).not.toHaveBeenCalled()
    expect(state.self).toBe(state)
  })

  it('reports serialization failure for unsupported values without attempting a write', () => {
    const state = { ...createInitialState(), unsupportedValue: 1n }
    const storage = { setItem: vi.fn<Storage['setItem']>() }

    expect(saveWorkspace(storage, state)).toBe(false)
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it('round-trips a modified workspace through the read and save helpers', () => {
    let raw: string | null = null
    const storage = {
      getItem: vi.fn<Storage['getItem']>().mockImplementation(() => raw),
      setItem: vi.fn<Storage['setItem']>().mockImplementation((_key, value) => { raw = value }),
    }
    const state = createInitialState()
    state.batches.unshift(createBatch(makeInput(), state.batches))
    state.batches[0] = advanceBatch(state.batches[0])
    state.tasks[0].done = true
    state.preferences.compact = true

    expect(saveWorkspace(storage, state)).toBe(true)
    expect(readWorkspace(storage)).toEqual(state)
    expect(isWorkspaceState(readWorkspace(storage))).toBe(true)
  })
})

describe('initials', () => {
  it.each([
    { name: 'Juniper Evergreen', expected: 'JE' },
    { name: 'nova tinsel', expected: 'NT' },
    { name: '  Holly\t Hearth \n', expected: 'HH' },
    { name: 'Mira Very Merry', expected: 'MV' },
    { name: 'Pip', expected: 'P' },
    { name: 'élise winter', expected: 'ÉW' },
    { name: '', expected: '' },
    { name: ' \t\n ', expected: '' },
  ])('returns $expected for $name', ({ name, expected }) => {
    expect(initials(name)).toBe(expected)
  })
})
