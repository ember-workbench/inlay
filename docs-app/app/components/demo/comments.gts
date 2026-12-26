// The comments at the side of a doc. A person selects text and writes a comment on it. Each person
// can answer and resolve a comment. A resolved comment stays in the document, and a person can open
// it again.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import type { TOC } from '@ember/component/template-only'
import { fn } from '@ember/helper'
import { on } from '@ember/modifier'
import { modifier } from 'ember-modifier'
import { Button, Icon } from '@ember-joinery/ember'
import type { Comment, CommentThread, DocComments } from './doc-comments.ts'
import { focusOnce } from './focus-once.ts'
import { CLOSE } from './icons.ts'

/** The first letter of the first name and of the last name. */
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/)
  const ends = words.length > 1 ? [words[0], words.at(-1)] : [words[0]]
  return ends
    .map(word => Array.from(word ?? '')[0] ?? '')
    .join('')
    .toUpperCase()
}

/** Dark or white text, the one that a person can read on `color`. */
function inkOn(color: string): string {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16))
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#0b1215' : '#ffffff'
}

const MINUTE = 60_000

/** The age of a comment in short words: `now`, `2 min`, `3 h`, or the date. */
export function ageOf(at: number, now: number): string {
  const minutes = Math.floor((now - at) / MINUTE)
  if (minutes < 1) return 'now'
  if (minutes < 60) return `${minutes} min`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h`
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

/** Enter sends the text of a field. Shift+Enter is a new line, and Escape stops. */
const keysOf = (send: () => void, stop: () => void) => (event: KeyboardEvent) => {
  if (event.isComposing) return
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    send()
  } else if (event.key === 'Escape') {
    event.stopPropagation()
    stop()
  }
}

const focus = modifier((element: HTMLElement) => void focusOnce(element, true))

/** Scrolls to the comment that the person clicked in the text. */
const reveal = modifier((element: HTMLElement, [picked]: [boolean]) => {
  if (picked) element.scrollIntoView({ block: 'nearest' })
})

const Person: TOC<{ Args: { comment: Comment; now: number } }> = <template>
  <div class='doc-comment-person'>
    <span
      class='doc-comment-face'
      aria-hidden='true'
      style='background: {{@comment.color}}; color: {{inkOn @comment.color}}'
    >{{initialsOf @comment.name}}</span>
    <span class='doc-comment-name'>{{@comment.name}}</span>
    <span class='doc-comment-age'>{{ageOf @comment.at @now}}</span>
  </div>
</template>

interface FieldSignature {
  Args: { label: string; action: string; onSend: (text: string) => void; onStop: () => void }
}

/** The field of a new comment or of an answer. */
class Field extends Component<FieldSignature> {
  @tracked text = ''

  write = (event: Event) => {
    if (event.target instanceof HTMLTextAreaElement) this.text = event.target.value
  }

  send = () => {
    if (this.text.trim()) this.args.onSend(this.text)
  }

  submit = (event: SubmitEvent) => {
    event.preventDefault()
    this.send()
  }

  <template>
    <form class='doc-comment-form' {{on 'submit' this.submit}}>
      <textarea
        rows='3'
        aria-label={{@label}}
        value={{this.text}}
        {{focus}}
        {{on 'input' this.write}}
        {{on 'keydown' (keysOf this.send @onStop)}}
      ></textarea>
      <div class='doc-comment-actions'>
        <Button type='submit' @size='sm'>{{@action}}</Button>
        <Button @variant='ghost' @size='sm' {{on 'click' @onStop}}>Cancel</Button>
      </div>
    </form>
  </template>
}

interface CommentsSignature {
  Args: {
    comments: DocComments
    name: string
    /** The words that the person selects in the text, or empty. */
    selected: string
    /** Starts a comment on the selected text. */
    onStart: () => void
    onClose: () => void
  }
}

export default class Comments extends Component<CommentsSignature> {
  @tracked now = Date.now()
  /** The comment that the person answers. */
  @tracked answered: string | null = null
  /** True: the list shows the resolved comments. */
  @tracked past = false

  /** Keeps the ages right while the list shows. */
  clock = modifier(() => {
    const timer = setInterval(() => (this.now = Date.now()), MINUTE / 2)
    return () => clearInterval(timer)
  })

  get canStart(): boolean {
    return this.args.selected !== '' && !this.args.comments.target
  }

  isPicked = (thread: CommentThread) => thread.id === this.args.comments.picked
  isAnswered = (thread: CommentThread) => thread.id === this.answered

  add = (text: string) => this.args.comments.add(text)

  startAnswer = (thread: CommentThread) => (this.answered = thread.id)
  endAnswer = () => (this.answered = null)

  answer = (thread: CommentThread, text: string) => {
    this.args.comments.answer(thread.id, text)
    this.answered = null
  }

  show = (thread: CommentThread) => this.args.comments.show(thread)
  resolve = (thread: CommentThread) => this.args.comments.setResolved(thread.id, true)
  reopen = (thread: CommentThread) => this.args.comments.setResolved(thread.id, false)
  togglePast = () => (this.past = !this.past)

  <template>
    <aside class='doc-comments' aria-label='Comments of {{@name}}' {{this.clock}}>
      <div class='doc-comments-head'>
        <strong>Comments</strong>
        <Button @variant='ghost' aria-label='Close the comments' {{on 'click' @onClose}}>
          <Icon @icon={{CLOSE}} @size={{16}} />
        </Button>
      </div>
      <div class='doc-comments-list' data-test-demo-comments>
        {{#each @comments.open key='id' as |thread|}}
          <article
            class='doc-comment'
            data-picked={{if (this.isPicked thread) 'true' 'false'}}
            {{reveal (this.isPicked thread)}}
          >
            <Person @comment={{thread}} @now={{this.now}} />
            {{#if thread.quote}}
              <button type='button' class='doc-comment-quote' {{on 'click' (fn this.show thread)}}>
                On “{{thread.quote}}”
              </button>
            {{/if}}
            <p class='doc-comment-text'>{{thread.text}}</p>
            {{#each thread.answers key='id' as |answer|}}
              <div class='doc-comment-answer'>
                <Person @comment={{answer}} @now={{this.now}} />
                <p class='doc-comment-text'>{{answer.text}}</p>
              </div>
            {{/each}}
            {{#if (this.isAnswered thread)}}
              <Field
                @label='Reply to {{thread.name}}'
                @action='Reply'
                @onSend={{fn this.answer thread}}
                @onStop={{this.endAnswer}}
              />
            {{else}}
              <div class='doc-comment-actions'>
                <Button @variant='outline' @size='sm' {{on 'click' (fn this.startAnswer thread)}}>
                  Reply
                </Button>
                <Button @variant='ghost' @size='sm' {{on 'click' (fn this.resolve thread)}}>
                  Resolve
                </Button>
              </div>
            {{/if}}
          </article>
        {{else}}
          {{#unless @comments.target}}
            <p class='doc-comments-hint'>No comments</p>
          {{/unless}}
        {{/each}}
        {{#if @comments.target}}
          <div class='doc-comment'>
            <p class='doc-comment-quote'>On “{{@comments.target.quote}}”</p>
            <Field
              @label='New comment'
              @action='Comment'
              @onSend={{this.add}}
              @onStop={{@comments.drop}}
            />
          </div>
        {{/if}}
        {{#if this.past}}
          {{#each @comments.resolved key='id' as |thread|}}
            <article class='doc-comment doc-comment-past'>
              <Person @comment={{thread}} @now={{this.now}} />
              <p class='doc-comment-text'>{{thread.text}}</p>
              <div class='doc-comment-actions'>
                <Button @variant='outline' @size='sm' {{on 'click' (fn this.reopen thread)}}>
                  Open again
                </Button>
              </div>
            </article>
          {{/each}}
        {{/if}}
      </div>
      <div class='doc-comments-foot'>
        {{#if @comments.resolved.length}}
          <button
            type='button'
            class='doc-comments-past'
            aria-expanded={{if this.past 'true' 'false'}}
            {{on 'click' this.togglePast}}
          >{{if this.past 'Hide' 'Show'}} {{@comments.resolved.length}} resolved</button>
        {{/if}}
        {{#if this.canStart}}
          <Button class='doc-comments-start' @variant='outline' {{on 'click' @onStart}}>
            <span>Comment on “{{@selected}}”</span>
          </Button>
        {{else}}
          <p class='doc-comments-hint'>Select text to add a comment.</p>
        {{/if}}
      </div>
    </aside>
  </template>
}
