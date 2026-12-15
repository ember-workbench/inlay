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
  addRoutes(this)
})
