import type { GameSnapshot, Point2 } from '../game/types'

interface ArcadeMinimapProps { snapshot: GameSnapshot }

/** A supplemental radar, driven only by the real 3D simulation snapshot. */
export function ArcadeMinimap({ snapshot }: ArcadeMinimapProps) {
  const radar = snapshot.radar
  const x = (value: number) => (value / radar.size + 0.5) * 160
  const y = (value: number) => (0.5 - value / radar.size) * 160
  function districtAt(point: Point2) {
    let nearest = radar.districts[0]
    let distance = Infinity
    for (const district of radar.districts) {
      const next = Math.hypot(district.x - point.x, district.z - point.z)
      if (next < distance) { distance = next; nearest = district }
    }
    return nearest
  }
  const currentDistrict = districtAt({ x: snapshot.playerX, z: snapshot.playerZ })
  return (
    <aside className="arcade-minimap" aria-label="City radar">
      <div className="arcade-minimap-heading"><strong>City radar</strong><span>{radar.goblins.length} goblins</span></div>
      <svg viewBox="0 0 160 160" role="img" aria-label={`City minimap: ${radar.goblins.length} goblins, ${radar.children.length} waiting children, ${radar.threats.length} snowballs`}>
        <rect width="160" height="160" rx="8" fill="#263e30" />
        {Array.from({ length: 64 }, (_, index) => {
          const column = index % 8
          const row = Math.floor(index / 8)
          const point = { x: ((column + 0.5) / 8 - 0.5) * radar.size, z: (0.5 - (row + 0.5) / 8) * radar.size }
          const cheer = districtAt(point)?.cheer ?? 0
          return <rect key={index} x={column * 20} y={row * 20} width="20" height="20" fill={`rgb(${Math.round(46 + cheer * 52)}, ${Math.round(67 + cheer * 75)}, ${Math.round(47 + cheer * 45)})`} />
        })}
        {radar.roads.map((road) => <g key={road} stroke="#d7e1ca" strokeOpacity="0.25" strokeWidth="4"><line x1={x(road)} y1="0" x2={x(road)} y2="160" /><line x1="0" y1={y(road)} x2="160" y2={y(road)} /></g>)}
        {radar.children.map((child) => <g key={child.id} data-radar-marker="child" data-actor-id={child.id}>
          {child.id === snapshot.giftTargetId && <circle cx={x(child.x)} cy={y(child.z)} r="5" fill="none" stroke={snapshot.giftInRange ? '#ffe49d' : '#d2c28e'} strokeWidth="1.3" />}
          <circle cx={x(child.x)} cy={y(child.z)} r="2.1" fill="#ffe19a" stroke="#273b28" strokeWidth="0.7" />
        </g>)}
        {radar.goblins.map((goblin) => <g key={goblin.id} data-radar-marker="goblin" data-actor-id={goblin.id} transform={`translate(${x(goblin.x)} ${y(goblin.z)})`}>
          {snapshot.aim?.id === goblin.id && <circle r="6" fill="none" stroke="#fff7d5" strokeWidth="1" />}
          {goblin.kind === 'big' ? <path d="M0-4 4 0 0 4-4 0Z" fill="#d39abf" stroke="#241d29" strokeWidth="0.9" /> : goblin.kind === 'protester' ? <rect x="-2.7" y="-2.7" width="5.4" height="5.4" fill="#e2decd" stroke="#293a27" strokeWidth="0.8" /> : <circle r="2.5" fill="#a8d784" stroke="#243724" strokeWidth="0.8" />}
        </g>)}
        {radar.threats.map((threat) => <g key={threat.id} data-radar-marker="threat" data-actor-id={threat.id} stroke="#9bdef2" strokeWidth="1.2">
          <line x1={x(threat.x - threat.vx * 0.3)} y1={y(threat.z - threat.vz * 0.3)} x2={x(threat.x)} y2={y(threat.z)} />
          <circle cx={x(threat.x)} cy={y(threat.z)} r="2.2" fill="#d5f4ff" />
        </g>)}
        <g data-radar-marker="player" transform={`translate(${x(snapshot.playerX)} ${y(snapshot.playerZ)}) rotate(${snapshot.playerYaw * 180 / Math.PI})`}><path d="M0-5 3.7 4 0 2.4-3.7 4Z" fill="#f26458" stroke="#fff1d7" strokeWidth="1" /></g>
        <text x="148" y="12" textAnchor="middle" fill="#f1ead5" fontSize="7">N</text>
      </svg>
      {currentDistrict && <p className="arcade-district-status"><strong>{currentDistrict.name}</strong><span>{currentDistrict.cleared >= currentDistrict.total ? 'Neighborhood freed' : `${currentDistrict.cleared} / ${currentDistrict.total} goblins cleared`}</span></p>}
      <p className="arcade-minimap-legend"><span><i className="radar-key radar-key--goblin" />Goblins</span><span><i className="radar-key radar-key--child" />Children</span><span><i className="radar-key radar-key--threat" />Snowballs</span></p>
    </aside>
  )
}
