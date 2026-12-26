import { Harness, label, role, testId } from '@harnessed-ts/core'
import { InlayHarness } from './inlay-harness'

/**
 * A Formwright form (`<Form>` of `@ember-formwright/ember`) on Inlay answers. Give the form an
 * `aria-label`, and use `FormHarness.at(env, role('form', { name }))` when a page has two forms.
 */
@Harness({ host: role('form') })
export class FormHarness extends InlayHarness {
  /** The value of the field with the label `name`. */
  async value(name: string): Promise<string> {
    return this.elementBy(label(name)).inputValue()
  }

  /** Types `value` in the field with the label `name`, in place of its value. */
  async fill(name: string, value: string): Promise<void> {
    await this.elementBy(label(name)).fill(value)
  }
}

/**
 * The Form app of the demos: the questions that people write and fill in. Use
 * `FormAppHarness.at(env, role('group', { name: 'Form app of Ana' }))` for the app of one person.
 */
@Harness({ host: role('group') })
export class FormAppHarness extends InlayHarness {
  /** Shows the mode `Fill in` or `Edit questions`. */
  async mode(name: 'Fill in' | 'Edit questions'): Promise<void> {
    await this.press(name)
  }

  /** The title and the number of answers. */
  async status(): Promise<string> {
    return oneLine(await this.elementBy(testId('form-status')).text())
  }

  /** The text of each question in "Fill in", with the word "Required", in order. */
  async questions(): Promise<string[]> {
    const answers = this.elementBy(testId('form-answer'))
    const texts: string[] = []
    for (let index = 0; index < (await answers.count()); index++)
      texts.push(oneLine(await answers.nth(index).text()))
    return texts
  }

  /** The value of the field of the question `name`. */
  async value(name: string): Promise<string> {
    return this.elementBy(label(name)).inputValue()
  }

  /** Types `value` in the field with the label `name`, in place of its value. */
  async fill(name: string, value: string): Promise<void> {
    await this.elementBy(label(name)).fill(value)
  }

  /** Chooses the option `name` of a choice. */
  async choose(name: string): Promise<void> {
    await this.elementBy(role('radio', { name })).click()
  }

  /** True when the option `name` of a choice is the answer. */
  async isChosen(name: string): Promise<boolean> {
    return this.elementBy(role('radio', { name })).isChecked()
  }

  /** The first names of the other people who are in a question. */
  async people(): Promise<string[]> {
    return (await this.elementBy(testId('form-person')).texts()).map(oneLine)
  }

  /** Clicks the button with the accessible name `name`, for example `Add a question`. */
  async press(name: string): Promise<void> {
    await this.elementBy(role('button', { name })).click()
  }

  /** Chooses the type `type` (for example `choice`) of the question with the number `number`. */
  async setType(number: number, type: string): Promise<void> {
    await this.elementBy(label(`Type of question ${number}`)).selectOption(type)
  }

  /** Types the text of the question with the number `number`. */
  async write(number: number, text: string): Promise<void> {
    await this.fill(`Text of question ${number}`, text)
  }
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()
