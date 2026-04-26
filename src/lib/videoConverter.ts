import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';

let ffmpeg: FFmpeg | null = null;

/**
 * Converts a .webm object URL to a .mp4 object URL using FFmpeg.wasm
 * @param webmUrl The blob URL of the webm file
 * @returns A promise resolving to the blob URL of the converted mp4 file
 */
export async function convertWebmToMp4(webmUrl: string, onProgress?: (progress: number) => void): Promise<string> {
  if (!ffmpeg) {
    ffmpeg = new FFmpeg();
    
    if (onProgress) {
      ffmpeg.on('progress', ({ progress }) => {
        // progress is a float from 0 to 1
        onProgress(Math.round(progress * 100));
      });
    }

    const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
    await ffmpeg.load({
      coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
    });
  } else if (onProgress) {
    // Re-bind progress if ffmpeg is already loaded
    ffmpeg.off('progress', () => {});
    ffmpeg.on('progress', ({ progress }) => {
      onProgress(Math.round(progress * 100));
    });
  }

  const inputName = 'input.webm';
  const outputName = 'output.mp4';

  // Write the file to memory
  await ffmpeg.writeFile(inputName, await fetchFile(webmUrl));

  // Run FFmpeg to convert to mp4
  // -c:v libx264 -preset fast -crf 23 -c:a aac
  await ffmpeg.exec([
    '-i', inputName, 
    '-c:v', 'libx264', 
    '-preset', 'ultrafast', // ultrafast to make in-browser conversion tolerable
    '-crf', '28', 
    '-c:a', 'aac', 
    '-b:a', '128k', 
    outputName
  ]);

  // Read the result
  const data = await ffmpeg.readFile(outputName);
  
  // Create object URL for download
  const blob = new Blob([data], { type: 'video/mp4' });
  const url = URL.createObjectURL(blob);

  // Clean up memory
  await ffmpeg.deleteFile(inputName);
  await ffmpeg.deleteFile(outputName);

  return url;
}
