import { describe, expect, it } from 'vitest'
import { Draft, Follow, PanelMachine, Tab } from '../src/panel-machine.ts'

describe('PanelMachine', () => {
  it('starts on the chat tab', () => {
    const m = new PanelMachine()
    expect(m.matches(Tab.Chat)).toBe(true)
    expect(m.tabName).toBe('chat')
    m.showTab('agenda')
    expect(m.matches(Tab.Agenda)).toBe(true)
  })

  it('moves between the tabs', () => {
    const m = new PanelMachine()
    for (const tab of [
      'hands',
      'reactions',
      'agenda',
      'documents',
      'transcript',
      'chat',
    ] as const) {
      m.showTab(tab)
      expect(m.tabName).toBe(tab)
    }
  })

  it('says when a message cannot go, until the person changes it', () => {
    const m = new PanelMachine()
    m.draftRejected()
    expect(m.matches(Draft.Problem)).toBe(true)
    m.draftChanged()
    expect(m.matches(Draft.Ok)).toBe(true)
  })

  it('follows the presenter, and opens the presented document', () => {
    const m = new PanelMachine()
    const opened: string[] = []
    m.on(m.openPresented, () => opened.push('open'))
    m.follow()
    expect(m.matches(Follow.On)).toBe(true)
    expect(opened).toEqual(['open'])
    m.unfollow()
    expect(m.matches(Follow.Off)).toBe(true)
  })
})
