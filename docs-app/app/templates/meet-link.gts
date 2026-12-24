import MeetRoom from '../components/demo/meet.gts'
import '../components/demo/meet.css'
import type { TOC } from '@ember/component/template-only'

/** A short link of the meet page: the meet page with the room of the code (routes/meet-link.ts). */
export default <template>
  <div class='meet-page'>
    <MeetRoom @code={{@model}} />
  </div>
</template> satisfies TOC<{ Args: { model: string } }>
