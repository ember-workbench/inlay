// The start screen of the meet page: start now, plan a meeting, or describe it to the agent.
import type { TOC } from '@ember/component/template-only'
import { on } from '@ember/modifier'
import { Icon, NativeSelect } from '@ember-joinery/ember'
import { send } from '@switchyard-ts/ember'
import { ICONS } from './meet-icons.ts'
import type MeetRoom from './meet.gts'

/** The box for the first message to the agent, by hand or by voice. */
const TellTheAgent: TOC<{ Args: { page: MeetRoom } }> = <template>
  <form class='meet-home-tell' data-test-meet-home-tell {{on 'submit' @page.tellAgent}}>
    <label for='meet-home-message' class='meet-home-label'>Or describe it</label>
    <div class='meet-home-box' data-listening={{if @page.speaking 'true'}}>
      <textarea
        id='meet-home-message'
        rows='2'
        autocomplete='off'
        aria-describedby='meet-home-hint'
        placeholder='Restore drill review, Tuesday at 2:30 for half an hour'
        readonly={{@page.speaking}}
        value={{@page.homeBox}}
        {{on 'input' @page.setHomeMessage}}
        {{on 'keydown' @page.tellOnEnter}}
      ></textarea>
      {{#if @page.speaking}}
        <button
          type='button'
          class='meet-home-stop'
          aria-label='Stop and keep the words'
          data-test-meet-home-stop
          {{on 'click' @page.stopSpeaking}}
        >
          <span class='meet-home-level' aria-hidden='true'>
            {{#each @page.levelBars as |bar|}}<span style={{bar}}></span>{{/each}}
          </span>
          Stop
        </button>
      {{else if @page.devices}}
        <button
          type='button'
          class='meet-home-mic'
          aria-label='Speak'
          title='Speak'
          data-test-meet-home-speak
          data-failed={{if @page.homeHintFailed 'true'}}
          {{on 'click' @page.speak}}
        >
          <Icon
            @icon={{if @page.homeHintFailed ICONS.microphoneOff ICONS.microphone}}
            @size={{20}}
          />
        </button>
      {{/if}}
      <button type='submit' class='meet-home-send' aria-label='Send to the agent'>
        <Icon @icon={{ICONS.send}} @size={{18}} />
      </button>
    </div>
    <div class='meet-home-under'>
      <p
        id='meet-home-hint'
        class='meet-home-hint'
        aria-live='polite'
        data-test-meet-home-hint
        data-state={{if @page.homeHintFailed 'failed' (if @page.speaking 'listening')}}
      >{{@page.homeHint}}</p>
      {{#if @page.microphones.length}}
        <NativeSelect
          class='meet-home-microphone'
          aria-label='Microphone'
          title='Microphone'
          data-test-meet-home-microphone
          @value={{@page.microphoneId}}
          @onValueChange={{@page.chooseMicrophone}}
          as |s|
        >
          {{#each @page.microphones key='id' as |microphone|}}
            <s.Option @value={{microphone.id}}>{{microphone.label}}</s.Option>
          {{/each}}
        </NativeSelect>
      {{/if}}
    </div>
  </form>
</template>

/** The start screen. */
export const MeetHome: TOC<{ Args: { page: MeetRoom } }> = <template>
  <section class='meet-home' data-test-meet-home aria-labelledby='meet-home-title'>
    <h2 id='meet-home-title' class='meet-home-title'>Start a meeting</h2>
    <div class='meet-home-choices'>
      <div class='meet-home-choice meet-home-choice-main'>
        <Icon @icon={{ICONS.video}} @size={{30}} />
        <div>
          <button
            type='button'
            class='meet-home-choice-title'
            aria-describedby='meet-home-start-note'
            {{on 'click' (send @page.m 'startRoom')}}
          >Start now</button>
          <p id='meet-home-start-note' class='meet-home-choice-note'>Get a link to send</p>
        </div>
      </div>
      <div class='meet-home-choice'>
        <Icon @icon={{ICONS.calendar}} @size={{30}} />
        <div>
          <button
            type='button'
            class='meet-home-choice-title'
            aria-describedby='meet-home-setup-note'
            {{on 'click' @page.setUp}}
          >Plan one</button>
          <p id='meet-home-setup-note' class='meet-home-choice-note'>Name, time, agenda, documents</p>
        </div>
      </div>
    </div>
    <TellTheAgent @page={{@page}} />
  </section>
</template>
