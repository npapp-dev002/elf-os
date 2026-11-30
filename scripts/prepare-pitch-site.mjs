import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ffmpeg from 'ffmpeg-static'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const review = JSON.parse(await readFile(join(root, 'artifacts/pitch-andrew-animated-review.json'), 'utf8'))
const video = join(root, review.file)
const hash = createHash('sha256').update(await readFile(video)).digest('hex')
if (hash !== review.sha256 || !review.fullDecodePassed || review.durationSeconds !== 160) throw new Error('Refusing to prepare an unverified or changed video.')
const output = await mkdtemp(join(root, 'artifacts/pitch-watch-site-'))
const pitch = join(output, 'pitch')
await mkdir(join(pitch, 'fonts'), { recursive: true })
await mkdir(join(output, 'brand'))
await mkdir(join(output, 'licenses'))
const source = join(root, review.source)
const text = (await readFile(join(source, 'pitch-narration.txt'), 'utf8')).trim()
const escapeHtml = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const transcript = text.split(/\n\s*\n/).map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join('\n')
const html = (await readFile(join(root, 'website/pitch/index.html'), 'utf8')).replace('<!-- TRANSCRIPT -->', transcript)
await writeFile(join(pitch, 'index.html'), html)
for (const file of ['watch.css', 'watch.js']) await copyFile(join(root, 'website/pitch', file), join(pitch, file))
await copyFile(video, join(pitch, 'video.mp4'))
const srt = (await readFile(join(source, 'elfos-pitch-andrew-animated.srt'), 'utf8')).replace(/^\uFEFF/, '').replaceAll('\r\n', '\n')
const vtt = `WEBVTT\n\n${srt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2')}`
await writeFile(join(pitch, 'captions.vtt'), vtt)
for (const name of ['elfos-mark.svg', 'elfos-mark-light.svg']) await copyFile(join(root, 'public/brand', name), join(output, 'brand', name))
await copyFile(join(root, 'public/licenses/fonts-OFL.txt'), join(output, 'licenses/fonts-OFL.txt'))
for (const [pkg, file, name] of [
  ['dm-sans', 'dm-sans-latin-400-normal.woff2', 'dm-sans-400.woff2'],
  ['dm-sans', 'dm-sans-latin-600-normal.woff2', 'dm-sans-600.woff2'],
  ['manrope', 'manrope-latin-700-normal.woff2', 'manrope-700.woff2'],
]) await copyFile(join(root, 'node_modules/@fontsource', pkg, 'files', file), join(pitch, 'fonts', name))
execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-n', '-ss', '1', '-i', video, '-frames:v', '1', '-vf', 'scale=1080:-2', '-q:v', '3', '-update', '1', join(pitch, 'poster.jpg')], { cwd: root })
const info = { videoSha256: hash, durationSeconds: 160, voice: review.voice, captions: 'English WebVTT, 39 word-aligned cues', preparedAt: new Date().toISOString(), autoplay: false }
await writeFile(join(pitch, 'publish-info.json'), `${JSON.stringify(info, null, 2)}\n`)
await writeFile(join(root, 'artifacts/pitch-watch-preparation.json'), `${JSON.stringify({ output, pitch, ...info }, null, 2)}\n`)
console.log(JSON.stringify({ output, pitch, videoSha256: hash, durationSeconds: 160 }, null, 2))
