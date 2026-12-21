import { module, test } from 'qunit'
import { meetSpeakUrl, meetTranscription } from 'docs-app/components/demo/meet-transcription'

const SERVER = 'wss://transcribe.example'
const REMOTE = { engine: 'remote', options: { url: SERVER } }
const BROWSER = { engine: 'browser', allowThirdParty: true }
const WHISPER = { engine: 'whisper' }

module('Unit | the transcription configuration of the meet page', function () {
  test('with no configuration: the browser, then Whisper on the device', function (assert) {
    assert.deepEqual(meetTranscription({}, ''), [BROWSER, WHISPER])
  })

  test('with the address of a transcript server: the server is first', function (assert) {
    assert.deepEqual(meetTranscription({ VITE_MEET_TRANSCRIBE: SERVER }, ''), [
      REMOTE,
      BROWSER,
      WHISPER,
    ])
  })

  test('the build variable gives the engines and their order', function (assert) {
    const one = JSON.stringify({ engine: 'whisper', language: 'fr-CA' })
    assert.deepEqual(meetTranscription({ VITE_MEET_TRANSCRIPTION: one }, ''), [
      { engine: 'whisper', language: 'fr-CA' },
    ])
    const list = JSON.stringify([WHISPER, BROWSER])
    assert.deepEqual(meetTranscription({ VITE_MEET_TRANSCRIPTION: list }, ''), [WHISPER, BROWSER])
  })

  test('a build variable that is not a configuration has no effect', function (assert) {
    for (const wrong of ['', 'whisper', '[]', '[{"engine":1}]', '{"language":"en"}']) {
      assert.deepEqual(meetTranscription({ VITE_MEET_TRANSCRIPTION: wrong }, ''), [
        BROWSER,
        WHISPER,
      ])
    }
  })

  test('the link chooses one engine of the configuration, for a test', function (assert) {
    const env = { VITE_MEET_TRANSCRIBE: SERVER }
    assert.deepEqual(meetTranscription(env, '?transcriber=whisper'), [WHISPER])
    assert.deepEqual(meetTranscription(env, '?relay=x&transcriber=remote'), [REMOTE])
    assert.deepEqual(meetTranscription(env, '?transcriber=whisper,remote'), [WHISPER, REMOTE])
    // The link cannot add an engine, so it cannot send the audio to a new place.
    assert.deepEqual(meetTranscription({}, '?transcriber=remote'), [BROWSER, WHISPER])
    assert.deepEqual(meetTranscription(env, '?transcriber=other'), [REMOTE, BROWSER, WHISPER])
  })

  test('the voice of the replies is on the same transcript server, over https', function (assert) {
    assert.strictEqual(
      meetSpeakUrl({ VITE_MEET_TRANSCRIBE: 'wss://transcribe.example' }),
      'https://transcribe.example/speak',
    )
    assert.strictEqual(
      meetSpeakUrl({ VITE_MEET_TRANSCRIBE: 'ws://localhost:8090/' }),
      'http://localhost:8090/speak',
    )
    assert.strictEqual(meetSpeakUrl({}), undefined)
    assert.strictEqual(meetSpeakUrl({ VITE_MEET_TRANSCRIBE: 'not an address' }), undefined)
  })

  test('a server that sends the voice to a service is a third party, and the page says so', function (assert) {
    const env = { VITE_MEET_TRANSCRIBE: SERVER, VITE_MEET_TRANSCRIBE_THIRD_PARTY: 'true' }
    assert.deepEqual(meetTranscription(env, '')[0], {
      engine: 'remote',
      allowThirdParty: true,
      options: { url: SERVER, thirdParty: true },
    })
  })
})
