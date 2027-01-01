import {build} from 'esbuild'
import {copyFile} from 'node:fs/promises'
await build({
  stdin:{contents:"export {Input,CustomSource,MP4,WEBM,AudioBufferSink} from 'mediabunny'",resolveDir:process.cwd()},
  bundle:true, minify:true, format:'esm',platform:'browser',target:'chrome116',
  outfile:'extension/media-lib.js',banner:{js:'// Mediabunny MPL-2.0; see NOTICE and MEDIA-LICENSE.txt'}
})
await copyFile('node_modules/mediabunny/LICENSE','extension/MEDIA-LICENSE.txt')
