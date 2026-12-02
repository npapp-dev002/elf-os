import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { GameSnapshot } from '../game/types'
import { ArcadeMinimap } from './ArcadeMinimap'

function snapshot(): GameSnapshot {
  return {
    runId: 0, difficulty: 'easy', goblinGoal: 8, phase: 'playing', ready: true, error: null,
    remainingSeconds: 120, speedKph: 0, delivered: 0, goblinsTagged: 0, giftsRemaining: 24,
    carHp: 100, maxCarHp: 100, protestersTagged: 0, protesterGoal: 2, shotsFired: 0, score: 0,
    cityCheer: 0, quality: 'medium', cosmetic: 'scarlet', soundEnabled: false, soundAvailable: null,
    loadingStage: 'Ready', loadingProgress: 1, gamepadConnected: false,
    radar: {
      size: 200, roads: [-36, 0, 36],
      goblins: [{ id: 'guard', x: 25, z: 40, kind: 'big', hp: 5, maxHp: 5 }, { id: 'placard', x: -30, z: -10, kind: 'protester', hp: 1, maxHp: 1 }],
      children: [{ id: 'child', x: 8, z: 6 }],
      threats: [{ id: 'snowball', x: 4, z: 10, vx: -1, vz: -14 }],
      districts: [{ id: 'north', name: 'North', x: 0, z: 50, cleared: 0, total: 1, cheer: 0 }],
    },
    aim: null, incoming: null, giftTargetId: 'child', giftInRange: true, giftTargetDistance: 10,
    playerX: 0, playerZ: 0, playerYaw: Math.PI, message: '', frames: 1, triangles: 10000,
  }
}

describe('supplemental city radar UI', () => {
  it('shows the real supplied enemy/child/threat counts and correctly maps player position and heading', () => {
    const data = snapshot()
    const { container } = render(<ArcadeMinimap snapshot={data} />)
    expect(screen.getByRole('img', { name: 'City minimap: 2 goblins, 1 waiting children, 1 snowballs' })).toBeVisible()
    expect(container.querySelectorAll('[data-radar-marker="goblin"]')).toHaveLength(2)
    expect(container.querySelectorAll('[data-radar-marker="child"]')).toHaveLength(1)
    expect(container.querySelectorAll('[data-radar-marker="threat"]')).toHaveLength(1)
    expect(container.querySelector('[data-radar-marker="player"]')).toHaveAttribute('transform', 'translate(80 80) rotate(180)')
    expect(container.querySelector('[data-actor-id="guard"]')).toHaveAttribute('transform', 'translate(100 48)')
  })

  it('updates markers after supplied simulation facts change without manufacturing new actors', () => {
    const data = snapshot()
    const { rerender, container } = render(<ArcadeMinimap snapshot={data} />)
    const updated = { ...data, radar: { ...data.radar, goblins: [data.radar.goblins[1]], children: [], threats: [] } }
    rerender(<ArcadeMinimap snapshot={updated} />)
    expect(screen.getByRole('img', { name: 'City minimap: 1 goblins, 0 waiting children, 0 snowballs' })).toBeVisible()
    expect(container.querySelector('[data-actor-id="guard"]')).toBeNull()
    expect(container.querySelectorAll('[data-radar-marker="child"]')).toHaveLength(0)
  })

  it('colors neighborhood cells from restoration data and never mutates the snapshot', () => {
    const data = snapshot()
    const original = structuredClone(data)
    const { rerender, container } = render(<ArcadeMinimap snapshot={data} />)
    const cold = container.querySelectorAll('svg > rect')[1].getAttribute('fill')
    rerender(<ArcadeMinimap snapshot={{ ...data, radar: { ...data.radar, districts: [{ ...data.radar.districts[0], cheer: 1, cleared: 1 }] } }} />)
    expect(container.querySelectorAll('svg > rect')[1].getAttribute('fill')).not.toBe(cold)
    expect(data).toEqual(original)
  })

  it('names the current neighborhood and reports its real local goal, not the global clear count', () => {
    const data = snapshot()
    const districts = [
      { id: 'north', name: 'Snowline Gate', x: 0, z: 50, cleared: 1, total: 1, cheer: 1 },
      { id: 'south', name: 'Cocoa Lane', x: 0, z: -50, cleared: 1, total: 3, cheer: 1 / 3 },
    ]
    const { rerender } = render(<ArcadeMinimap snapshot={{ ...data, playerZ: 40, radar: { ...data.radar, districts } }} />)
    expect(screen.getByText('Snowline Gate')).toBeVisible()
    expect(screen.getByText('Neighborhood freed')).toBeVisible()
    rerender(<ArcadeMinimap snapshot={{ ...data, playerZ: -40, radar: { ...data.radar, districts } }} />)
    expect(screen.getByText('Cocoa Lane')).toBeVisible()
    expect(screen.getByText('1 / 3 goblins cleared')).toBeVisible()
  })
})
