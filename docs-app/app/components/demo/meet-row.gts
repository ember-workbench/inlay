// The row of a document of the meeting: the people who are in it, and Share. It is the same for
// each kind. A kind that has tools of its own puts them in the same row, at its start (meet.css).
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { htmlSafe } from '@ember/template'
import { Button } from '@ember-joinery/ember'
import type { DocHandle } from '@dovetail-ts/crdt'
import type { PeerUser } from '@inlay-ts/core'
import { initialsOf } from '@inlay-ts/ember'
import { peopleOf } from './people.ts'

interface MeetRowSignature {
  Args: {
    handle: DocHandle
    /** Opens the invite of the meeting. */
    onShare: () => void
  }
}

export default class MeetRow extends Component<MeetRowSignature> {
  /** Changes at each change of the awareness. */
  @tracked private changes = 0

  constructor(owner: Owner, args: MeetRowSignature['Args']) {
    super(owner, args)
    registerDestructor(
      this,
      args.handle.awareness.onChange(() => this.changes++),
    )
  }

  get people(): PeerUser[] {
    void this.changes
    return peopleOf(this.args.handle.awareness)
  }

  /** The colour of a person is a hex colour (`peopleOf` checks it), so it is safe in a style. */
  colorOf = (person: PeerUser) => htmlSafe(`background: ${person.color}`)

  <template>
    <div class='meet-doc-row' data-test-meet-doc-row>
      <ul class='meet-doc-people' aria-label='People in the file'>
        {{#each this.people key='id' as |person|}}
          <li style={{this.colorOf person}} data-test-demo-app-person>
            {{! The letters and the tooltip are for the eye. A screen reader says the name one time. }}
            <span aria-hidden='true' title={{person.name}}>{{initialsOf person.name}}</span>
            <span class='meet-sr'>{{person.name}}</span>
          </li>
        {{/each}}
      </ul>
      <Button
        class='meet-doc-share'
        @variant='outline'
        data-test-meet-doc-share
        {{on 'click' @onShare}}
      >Share</Button>
    </div>
  </template>
}
