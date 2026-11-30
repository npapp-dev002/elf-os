/* global document */
const video = document.querySelector('#pitch-video')
const toggle = document.querySelector('#play-toggle')
const label = document.querySelector('#play-label')
const error = document.querySelector('#playback-error')
const captions = document.querySelector('#english-captions')

function useEnglishCaptions() {
  // Safari may prefer the MP4's in-band subtitle track; select the shared WebVTT
  // track once at startup so every browser gets the same readable captions.
  for (const track of video.textTracks) {
    if (track !== captions.track) track.mode = 'disabled'
  }
  captions.track.mode = 'showing'
}

function syncControls() {
  const playing = !video.paused && !video.ended
  toggle.setAttribute('aria-pressed', String(playing))
  label.textContent = playing ? 'Pause the pitch' : video.ended ? 'Replay the pitch' : 'Play the pitch'
}

toggle.addEventListener('click', async () => {
  error.hidden = true
  if (!video.paused && !video.ended) {
    video.pause()
    return
  }
  if (video.ended) video.currentTime = 0
  try { await video.play() } catch { error.hidden = false }
})

for (const event of ['play', 'pause', 'ended']) video.addEventListener(event, syncControls)
video.addEventListener('error', () => { error.hidden = false })
function onMetadata() {
  useEnglishCaptions()
  if (!Number.isFinite(video.duration)) return
  const minutes = Math.floor(video.duration / 60)
  const seconds = Math.round(video.duration % 60).toString().padStart(2, '0')
  document.querySelector('#video-duration').textContent = `${minutes}:${seconds}`
}
video.addEventListener('loadedmetadata', onMetadata)
video.textTracks.addEventListener('addtrack', useEnglishCaptions)
if (video.readyState >= 1) onMetadata()
