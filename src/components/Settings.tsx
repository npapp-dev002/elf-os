import { useId } from 'react'
import { HardDrive, PanelLeft, RotateCcw, ShieldCheck, Snowflake, Sparkles, Volume2 } from 'lucide-react'
import type { AppPreferences } from '../types'
import './Settings.css'

type SettingsProps = {
  preferences: AppPreferences
  onPreferencesChange: (preferences: AppPreferences) => void
  onReset: () => void
  saved?: boolean
}

const preferenceOptions = [
  {
    key: 'snow',
    title: 'Gentle snowfall',
    description: 'Let a little snow drift through your workspace.',
    icon: Snowflake,
  },
  {
    key: 'sound',
    title: 'Sound effects',
    description: 'Play soft sounds for little workshop moments.',
    icon: Volume2,
  },
  {
    key: 'compact',
    title: 'Compact sidebar',
    description: 'A little less navigation, a little more room to create.',
    icon: PanelLeft,
  },
] as const

export function Settings({ preferences, onPreferencesChange, onReset, saved = true }: SettingsProps) {
  const sectionId = useId()

  return (
    <section className="settings-page" aria-labelledby={`${sectionId}-title`}>
      <header className="settings-header">
        <p className="settings-kicker">WORKSPACE SETTINGS</p>
        <h1 id={`${sectionId}-title`}>Make yourself at ho-ho-home.</h1>
        <p className="settings-intro">A few little touches to make the workshop feel like yours.</p>
      </header>

      <div className="settings-layout">
        <div className="settings-main">
          <section className="settings-preferences-card" aria-labelledby={`${sectionId}-preferences`}>
            <div className="settings-card-heading">
              <div>
                <h2 id={`${sectionId}-preferences`}>Your workshop, your way</h2>
                <p>Small details. A little extra magic.</p>
              </div>
              <span className="settings-device-badge">
                <HardDrive size={13} strokeWidth={1.7} aria-hidden="true" />
                This device
              </span>
            </div>

            <div className="settings-preference-list">
              {preferenceOptions.map(({ key, title, description, icon: Icon }) => (
                <div className="settings-preference-row" key={key}>
                  <span className={`settings-preference-icon settings-preference-icon--${key}`}>
                    <Icon size={21} strokeWidth={1.6} aria-hidden="true" />
                  </span>
                  <div className="settings-preference-copy">
                    <h3 id={`${sectionId}-${key}-label`}>{title}</h3>
                    <p id={`${sectionId}-${key}-description`}>{description}</p>
                  </div>
                  <button
                    type="button"
                    className="settings-switch"
                    role="switch"
                    aria-checked={preferences[key]}
                    aria-labelledby={`${sectionId}-${key}-label`}
                    aria-describedby={`${sectionId}-${key}-description`}
                    onClick={() => onPreferencesChange({ ...preferences, [key]: !preferences[key] })}
                  >
                    <span className="settings-switch-track" aria-hidden="true">
                      <span className="settings-switch-thumb" />
                    </span>
                  </button>
                </div>
              ))}
            </div>

            <p className="settings-local-note">
              <ShieldCheck size={14} strokeWidth={1.7} aria-hidden="true" />
              {saved ? 'These preferences are saved on this device only.' : 'Storage is unavailable. Preferences last for this session only.'}
            </p>
          </section>

          <section className="settings-reset-card" aria-labelledby={`${sectionId}-reset`}>
            <div className="settings-reset-copy">
              <h2 id={`${sectionId}-reset`}>A fresh start</h2>
              <p>Restore the sample data and give the workshop a clean slate.</p>
              <span>You’ll have a chance to confirm first.</span>
            </div>
            <button className="settings-reset-button" type="button" onClick={onReset}>
              <RotateCcw size={15} strokeWidth={1.7} aria-hidden="true" />
              Reset demo data
            </button>
          </section>
        </div>

        <aside className="settings-aside" aria-label="About this workspace">
          <section className="settings-prototype-card" aria-labelledby={`${sectionId}-about`}>
            <span className="settings-brand-icon">
              <Sparkles size={25} strokeWidth={1.4} aria-hidden="true" />
            </span>
            <p className="settings-prototype-kicker">A little everyday magic</p>
            <h2 id={`${sectionId}-about`}>Elf OS</h2>
            <p className="settings-prototype-description">A thoughtful home for the most wonderful work of the year.</p>
            <dl className="settings-build-details">
              <div>
                <dt>Version</dt>
                <dd>1.0.0</dd>
              </div>
              <div>
                <dt>Status</dt>
                <dd className="settings-prototype-status">
                  <span aria-hidden="true" />
                  Prototype
                </dd>
              </div>
            </dl>
            <p className="settings-prototype-footer">Built for good things, together.</p>
          </section>

          <div className="settings-device-note">
            <span className="settings-device-note-icon"><ShieldCheck size={19} strokeWidth={1.6} aria-hidden="true" /></span>
            <div>
              <h3>Just your little corner</h3>
              <p>Your choices stay in this browser, on this device. No syncing, no extra fuss.</p>
            </div>
          </div>
        </aside>
      </div>
    </section>
  )
}
