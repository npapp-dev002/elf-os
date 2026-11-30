import { useId, useState } from 'react'
import { Check, Heart, HeartHandshake, Search, SearchX, Sparkles, UsersRound } from 'lucide-react'
import type { TeamMember } from '../types'
import './ElfTeam.css'

type DepartmentFilter = 'All elves' | 'Toymaking' | 'Quality' | 'Logistics'

const departments: DepartmentFilter[] = ['All elves', 'Toymaking', 'Quality', 'Logistics']

const team: TeamMember[] = [
  {
    id: 'juniper',
    name: 'Juniper Evergreen',
    role: 'Senior Toymaker',
    department: 'Toymaking',
    initials: 'JE',
    color: '#e4eee3',
    status: 'crafting',
    specialty: 'Extra-soft plush toys',
  },
  {
    id: 'pip',
    name: 'Pip Pine',
    role: 'Wooden toy specialist',
    department: 'Toymaking',
    initials: 'PP',
    color: '#f2eadc',
    status: 'crafting',
    specialty: 'Handcrafted wooden toys',
  },
  {
    id: 'ivy',
    name: 'Ivy Frost',
    role: 'Quality lead',
    department: 'Quality',
    initials: 'IF',
    color: '#e2ebef',
    status: 'available',
    specialty: 'Making every detail count',
  },
  {
    id: 'nova',
    name: 'Nova Tinsel',
    role: 'Tech toy designer',
    department: 'Toymaking',
    initials: 'NT',
    color: '#ebe7f0',
    status: 'crafting',
    specialty: 'Robots, rockets, and bright ideas',
  },
  {
    id: 'mira',
    name: 'Mira Merry',
    role: 'Creative toy designer',
    department: 'Toymaking',
    initials: 'MM',
    color: '#f3e2df',
    status: 'available',
    specialty: 'Art kits with a little imagination',
  },
  {
    id: 'holly',
    name: 'Holly Hearth',
    role: 'Music box maker',
    department: 'Toymaking',
    initials: 'HH',
    color: '#f0ecd9',
    status: 'crafting',
    specialty: 'Hand-cranked music boxes',
  },
  {
    id: 'noelle',
    name: 'Noelle North',
    role: 'Route planner',
    department: 'Logistics',
    initials: 'NN',
    color: '#e3eee9',
    status: 'available',
    specialty: 'The scenic (and speedy) route',
  },
  {
    id: 'wren',
    name: 'Wren Winter',
    role: 'Quality specialist',
    department: 'Quality',
    initials: 'WW',
    color: '#e7e7f3',
    status: 'available',
    specialty: 'Puzzles, checked piece by piece',
  },
]

const statusLabels: Record<TeamMember['status'], string> = {
  crafting: 'Crafting something lovely',
  break: 'Taking a cocoa break',
  available: 'Available to lend a hand',
}

export function ElfTeam({ onNotify }: { onNotify: (message: string) => void }) {
  const titleId = useId()
  const searchId = useId()
  const [search, setSearch] = useState('')
  const [department, setDepartment] = useState<DepartmentFilter>('All elves')
  const [cheeredElves, setCheeredElves] = useState<Set<string>>(() => new Set())

  const query = search.trim().toLocaleLowerCase()
  const visibleTeam = team.filter((member) => {
    const matchesDepartment = department === 'All elves' || member.department === department
    const matchesSearch = [member.name, member.role, member.department, member.specialty]
      .some((value) => value.toLocaleLowerCase().includes(query))
    return matchesDepartment && matchesSearch
  })

  function sendCheer(member: TeamMember) {
    if (cheeredElves.has(member.id)) return
    setCheeredElves((current) => new Set(current).add(member.id))
    onNotify(`A little cheer sent to ${member.name}.`)
  }

  return (
    <section className="team-page" aria-labelledby={titleId}>
      <header className="team-header">
        <div className="team-heading">
          <p className="team-kicker">THE ELVES BEHIND THE MAGIC</p>
          <h1 id={titleId}>Good things happen together.</h1>
          <p className="team-intro">Meet the merry minds making a little holiday magic, every day.</p>
        </div>
        <div className="team-header-note">
          <span className="team-header-icon"><UsersRound size={23} strokeWidth={1.6} aria-hidden="true" /></span>
          <div>
            <strong>A little team.</strong>
            <span>A whole lot of heart.</span>
          </div>
        </div>
      </header>

      <div className="team-directory">
        <div className="team-toolbar">
          <div className="team-filters" role="group" aria-label="Filter elves by department">
            {departments.map((option) => (
              <button
                key={option}
                type="button"
                className="team-filter"
                aria-pressed={department === option}
                onClick={() => setDepartment(option)}
              >
                {option}
              </button>
            ))}
          </div>
          <div className="team-search">
            <Search size={17} strokeWidth={1.8} aria-hidden="true" />
            <label className="team-sr-only" htmlFor={searchId}>Search elves</label>
            <input
              id={searchId}
              type="search"
              placeholder="Search elves"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>

        <div className="team-results-meta">
          <p className="team-result-count" role="status" aria-live="polite" aria-atomic="true">
            <strong>{visibleTeam.length}</strong> {visibleTeam.length === 1 ? 'elf' : 'elves'}
            {department === 'All elves' ? ' in the workshop' : ` in ${department.toLowerCase()}`}
          </p>
          <p className="team-cheer-note">
            <HeartHandshake size={15} strokeWidth={1.7} aria-hidden="true" />
            A little appreciation goes a long way.
          </p>
        </div>

        {visibleTeam.length > 0 ? (
          <ul className="team-grid">
            {visibleTeam.map((member) => {
              const hasSentCheer = cheeredElves.has(member.id)
              const nameId = `${titleId}-${member.id}`
              return (
                <li className="team-grid-item" key={member.id}>
                  <article className="team-card" aria-labelledby={nameId}>
                    <div className="team-card-top">
                      <div className="team-avatar" style={{ backgroundColor: member.color }} aria-hidden="true">
                        {member.initials}
                      </div>
                      <span className="team-department">{member.department}</span>
                    </div>
                    <h2 className="team-card-name" id={nameId}>{member.name}</h2>
                    <p className="team-card-role">{member.role}</p>
                    <p className={`team-status team-status--${member.status}`}>
                      <span className="team-status-dot" aria-hidden="true" />
                      {statusLabels[member.status]}
                    </p>
                    <div className="team-specialty">
                      <p className="team-specialty-label">
                        <Sparkles size={13} strokeWidth={1.6} aria-hidden="true" />
                        A little magic in
                      </p>
                      <p className="team-specialty-text">{member.specialty}</p>
                    </div>
                    <button
                      className={`team-cheer-button${hasSentCheer ? ' team-cheer-button--sent' : ''}`}
                      type="button"
                      disabled={hasSentCheer}
                      aria-label={hasSentCheer ? `Cheer sent to ${member.name}` : `Send cheer to ${member.name}`}
                      onClick={() => sendCheer(member)}
                    >
                      {hasSentCheer
                        ? <Check size={15} strokeWidth={1.8} aria-hidden="true" />
                        : <Heart size={15} strokeWidth={1.8} aria-hidden="true" />}
                      {hasSentCheer ? 'Cheer sent' : 'Send cheer'}
                    </button>
                  </article>
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="team-empty">
            <span className="team-empty-icon"><SearchX size={28} strokeWidth={1.5} aria-hidden="true" /></span>
            <h2>No elves found. No magic lost.</h2>
            <p>Try another name, specialty, or department to find your merry match.</p>
            <button
              type="button"
              className="team-clear-button"
              onClick={() => {
                setSearch('')
                setDepartment('All elves')
              }}
            >
              Show all elves
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
