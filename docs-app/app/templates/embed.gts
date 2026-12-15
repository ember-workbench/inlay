import type { TOC } from '@ember/component/template-only'
import { demoOf } from '../components/demo/embeds.ts'
import '../components/demo/embed.css'

/**
 * One live demo of the landing page (docs/site/index.html loads it in a frame): the two panes of
 * Ana and Ben, which sync in the page with no network. The application template shows no guide
 * chrome on this route, and the room shows no controls.
 */
export default <template>
  <main class='embed-demo' data-embed={{@model.kind}}>
    <h1 class='embed-demo-title'>A live demo of Inlay</h1>
    <h2 class='embed-demo-title'>Ana and Ben edit one document: {{@model.kind}}</h2>
    {{#let (demoOf @model.kind) as |Demo|}}
      {{#if Demo}}
        <Demo />
      {{/if}}
    {{/let}}
  </main>
</template> satisfies TOC<{ Args: { model: { kind: string } } }>
