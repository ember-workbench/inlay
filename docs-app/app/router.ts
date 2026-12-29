import EmberRouter from '@embroider/router'
import type { DSL } from '@ember/routing/lib/dsl'
import { addRoutes } from 'kolay'
import config from 'docs-app/config/environment'

export default class Router extends EmberRouter {
  location = config.locationType
  rootURL = config.rootURL
}

/** The places in a room. The route of the room is the grid. */
function places(this: DSL) {
  this.route('stage')
  this.route('workspace', function () {
    this.route('document', { path: '/:document_id' })
  })
}

Router.map(function () {
  // The live demo of the landing page: the board demo with no guide chrome (`guide/#hero`).
  this.route('hero')
  // The meet page, with no guide chrome (meet.inlay.ember-workbench.dev). The application template
  // shows the page for this route and for `meet-link`, so a call stays when the route changes. A
  // room with no short link is in `?room=`.
  this.route('meet', function () {
    this.route('new')
    places.call(this)
  })
  // One demo with no guide chrome, for a frame of the landing page (`guide/#demo=board`).
  this.route('embed', { path: '/embed/:kind' })
  // A short link of the meet page (`/kqz-mwtr-pfa`). Each other path of this form goes to the guide
  // page of that path (routes/meet-link.ts).
  this.route('meet-link', { path: '/:code' }, places)
  addRoutes(this)
})
