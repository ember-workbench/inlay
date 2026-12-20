import EmberRouter from '@embroider/router'
import { addRoutes } from 'kolay'
import config from 'docs-app/config/environment'

export default class Router extends EmberRouter {
  location = config.locationType
  rootURL = config.rootURL
}

Router.map(function () {
  // The live demo of the landing page: the board demo with no guide chrome (`guide/#hero`).
  this.route('hero')
  // The meet page, with no guide chrome (meet.inlay.ember-workbench.dev).
  this.route('meet')
  // One demo with no guide chrome, for a frame of the landing page (`guide/#demo=board`).
  this.route('embed', { path: '/embed/:kind' })
  // A short link of the meet page (`/kqz-mwtr-pfa`). Each other one-part path goes to the guide
  // page of that path (routes/meet-link.ts).
  this.route('meet-link', { path: '/:code' })
  addRoutes(this)
})
