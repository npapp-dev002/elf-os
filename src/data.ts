import type { ToyBatch, WorkshopTask, WorkspaceState } from './types'

export const INITIAL_BATCHES: ToyBatch[] = [
  { id: 'TB-2401', name: 'Polar cuddle bear', category: 'plush', quantity: 640, completed: 416, stage: 'crafting', priority: 'high', destination: 'Oslo, Norway', elf: 'Juniper Evergreen', color: '#e7eee3', due: 'Today, 14:00', note: 'Extra-soft recycled fabric. Each bear gets a hand-stitched little scarf.', icon: 'bear' },
  { id: 'TB-2402', name: 'Starlight express', category: 'wooden', quantity: 320, completed: 320, stage: 'quality', priority: 'normal', destination: 'Munich, Germany', elf: 'Pip Pine', color: '#f5e8db', due: 'Today, 16:00', note: 'Check the wheels and the non-toxic paint before packing. Made with responsibly sourced wood.', icon: 'train' },
  { id: 'TB-2403', name: 'Moonbeam rocket', category: 'tech', quantity: 180, completed: 0, stage: 'queued', priority: 'high', destination: 'Tokyo, Japan', elf: 'Nova Tinsel', color: '#e9e7f3', due: 'Tomorrow, 09:00', note: 'A pocket-sized rocket with a soft, starry night light. Include rechargeable batteries.', icon: 'rocket' },
  { id: 'TB-2404', name: 'Little artist kit', category: 'creative', quantity: 480, completed: 480, stage: 'ready', priority: 'normal', destination: 'London, United Kingdom', elf: 'Mira Merry', color: '#f7efd7', due: 'Today, 12:00', note: 'Washable colors, a tiny easel, and a whole lot of imagination. Gift wrapping is complete.', icon: 'paint' },
  { id: 'TB-2405', name: 'Melody music box', category: 'wooden', quantity: 260, completed: 156, stage: 'crafting', priority: 'normal', destination: 'Paris, France', elf: 'Holly Hearth', color: '#f3e4e4', due: 'Tomorrow, 11:00', note: 'Hand-cranked music boxes playing a gentle winter melody. No batteries needed.', icon: 'music' },
  { id: 'TB-2406', name: 'Arctic adventure puzzle', category: 'wooden', quantity: 200, completed: 0, stage: 'queued', priority: 'normal', destination: 'Helsinki, Finland', elf: 'Wren Winter', color: '#e2edf1', due: 'Tomorrow, 15:00', note: 'A 64-piece adventure through the snowy forest. Verify every piece before sealing.', icon: 'puzzle' },
  { id: 'TB-2407', name: 'Pocket wonder robot', category: 'tech', quantity: 150, completed: 150, stage: 'quality', priority: 'high', destination: 'Toronto, Canada', elf: 'Nova Tinsel', color: '#e9e7f3', due: 'Today, 17:00', note: 'A friendly little robot that teaches the basics of coding. Run the safety check on every unit.', icon: 'rocket' },
  { id: 'TB-2408', name: 'Forest friend fox', category: 'plush', quantity: 360, completed: 360, stage: 'ready', priority: 'normal', destination: 'Wellington, New Zealand', elf: 'Juniper Evergreen', color: '#f5e8db', due: 'Today, 13:00', note: 'Soft little foxes in knitted green scarves, packed and ready for their big adventure.', icon: 'bear' },
]

export const INITIAL_TASKS: WorkshopTask[] = [
  { id: 'task-1', title: 'Review the Starlight Express batch', detail: 'Quality corner · Batch TB-2402', time: '10:30', done: false, priority: 'high' },
  { id: 'task-2', title: 'Finish the sleigh safety checklist', detail: 'Sleigh hangar · With Rudolph', time: '11:00', done: false, priority: 'normal' },
  { id: 'task-3', title: "Pack Oslo’s first wish shipment", detail: 'Packing station · 640 little smiles', time: '14:00', done: false, priority: 'normal' },
  { id: 'task-4', title: 'Collect a well-earned cocoa', detail: 'The Cocoa Corner · You deserve it', time: '15:00', done: true, priority: 'normal' },
]

export const STAGE_LABELS = {
  queued: 'Queued',
  crafting: 'In production',
  quality: 'Quality check',
  ready: 'Ready to go',
} as const

export const NEXT_STAGE_ACTION = {
  queued: 'Start crafting',
  crafting: 'Send to quality',
  quality: 'Mark ready',
  ready: 'View batch',
} as const

export function createInitialState(): WorkspaceState {
  return {
    version: 1,
    batches: INITIAL_BATCHES.map((batch) => ({ ...batch })),
    tasks: INITIAL_TASKS.map((task) => ({ ...task })),
    preferences: { sound: false, snow: true, compact: false },
  }
}
