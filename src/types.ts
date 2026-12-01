export type Page = 'overview' | 'workshop' | 'wishes' | 'team' | 'minigame' | 'settings'

export type BatchStage = 'queued' | 'crafting' | 'quality' | 'ready'
export type ToyCategory = 'plush' | 'wooden' | 'tech' | 'creative'

export interface ToyBatch {
  id: string
  name: string
  category: ToyCategory
  quantity: number
  completed: number
  stage: BatchStage
  priority: 'normal' | 'high'
  destination: string
  elf: string
  color: string
  due: string
  note: string
  icon: 'bear' | 'train' | 'rocket' | 'paint' | 'music' | 'puzzle'
}

export interface WorkshopTask {
  id: string
  title: string
  detail: string
  time: string
  done: boolean
  priority: 'normal' | 'high'
}

export interface AppPreferences {
  sound: boolean
  snow: boolean
  compact: boolean
}

export interface TeamMember {
  id: string
  name: string
  role: string
  department: string
  initials: string
  color: string
  status: 'crafting' | 'break' | 'available'
  specialty: string
}

export interface TourRegion {
  id: string
  name: string
  wishes: number
  delivered: number
  x: number
  y: number
  description: string
}

export interface WorkspaceState {
  version: 1
  batches: ToyBatch[]
  tasks: WorkshopTask[]
  preferences: AppPreferences
}

export interface NewBatchInput {
  name: string
  category: ToyCategory
  quantity: number
  destination: string
  elf: string
  priority: 'normal' | 'high'
  note: string
}
