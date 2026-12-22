// The comments of a document of a demo: a list in the map `demo:comments` of the document, so
// each person sees each comment. A person adds a comment, and each person can resolve it.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { registerDestructor } from '@ember/destroyable'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import type Owner from '@ember/owner'
import { Button, Input, Label } from '@ember-joinery/ember'
import type { DocHandle } from '@dovetail-ts/crdt'

/** The map of the comments. A name with `demo:` is of the demos, not of a kind. */
const COMMENTS = 'demo:comments'

interface Comment {
  id: string
  name: string
  text: string
  at: number
}

/** A remote value is not trusted: a value that is not a comment is not shown. */
function readComment(value: unknown): Comment | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const { id, name, text, at } = value as Record<string, unknown>
  if (typeof id !== 'string' || typeof name !== 'string' || typeof text !== 'string') return null
  return { id, name, text, at: typeof at === 'number' ? at : 0 }
}

interface CommentsSignature {
  Args: {
    handle: DocHandle
    name: string
    /** True: the list shows the comments, with no Resolve button and no field for a new one. */
    readOnly?: boolean
  }
}

export default class Comments extends Component<CommentsSignature> {
  /** Changes at each change of the comments, so the list reads them again. */
  @tracked private changes = 0
  @tracked draft = ''

  constructor(owner: Owner, args: CommentsSignature['Args']) {
    super(owner, args)
    registerDestructor(
      this,
      args.handle.map(COMMENTS).onChange(() => this.changes++),
    )
  }

  get comments(): Comment[] {
    void this.changes
    return this.args.handle
      .map(COMMENTS)
      .entries()
      .flatMap(([, value]) => readComment(value) ?? [])
      .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
  }

  setDraft = (draft: string) => (this.draft = draft)

  add = (event: SubmitEvent) => {
    event.preventDefault()
    const text = this.draft.trim()
    if (!text) return
    const id = crypto.randomUUID()
    this.args.handle.map(COMMENTS).set(id, { id, name: this.args.name, text, at: Date.now() })
    this.draft = ''
  }

  resolve = (id: string) => this.args.handle.map(COMMENTS).delete(id)

  <template>
    <aside class='demo-comments' aria-label='Comments of {{@name}}'>
      <div data-test-demo-comments>
        {{#each this.comments key='id' as |comment|}}
          <article class='demo-comment'>
            <strong>{{comment.name}}</strong>
            <p>{{comment.text}}</p>
            {{#unless @readOnly}}
              <Button @variant='outline' @size='sm' {{on 'click' (fn this.resolve comment.id)}}>
                Resolve
              </Button>
            {{/unless}}
          </article>
        {{else}}
          <p class='demo-comments-empty'>No comments</p>
        {{/each}}
      </div>
      {{#unless @readOnly}}
        <form class='demo-comments-form' {{on 'submit' this.add}}>
          <Label for='demo-comment-{{@name}}'>New comment</Label>
          <Input
            id='demo-comment-{{@name}}'
            autocomplete='off'
            @value={{this.draft}}
            @onValueChange={{this.setDraft}}
          />
          <Button type='submit' @size='sm'>Add comment</Button>
        </form>
      {{/unless}}
    </aside>
  </template>
}
