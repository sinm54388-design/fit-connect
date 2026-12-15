import {
  BlobSource, BufferTarget, Conversion, Input, MP4, Mp4OutputFormat, Output, QTFF, WEBM
} from './vendor/mediabunny-1.66.2.mjs';

const HIGH_VIDEO_BITRATE = 4_500_000;
const SLOW_UPLOAD_VIDEO_BITRATE = 3_200_000;
const AUDIO_BITRATE = 128_000;

export async function compressIfWorthwhile(file, signal, onProgress, bytesPerSecond = 0, { onEstimate, onFallback } = {}) {
  const original = reason => {
    onFallback?.(reason);
    return file;
  };
  const input = new Input({ formats: [MP4, QTFF, WEBM], source: new BlobSource(file) });
  let conversion;
  const cancel = () => { if (conversion) void conversion.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const video = await input.getPrimaryVideoTrack();
    if (!video) return original('format');
    const duration = await input.getDurationFromMetadata();
    if (!Number.isFinite(duration) || duration <= 0) return original('format');
    const bitrate = bytesPerSecond > 0 && bytesPerSecond < 1_500_000
      ? SLOW_UPLOAD_VIDEO_BITRATE : HIGH_VIDEO_BITRATE;
    const [width, height, hdr, sourceVideo, sourceAudio] = await Promise.all([
      video.getDisplayWidth(), video.getDisplayHeight(), video.hasHighDynamicRange(),
      input.getVideoTracks(), input.getAudioTracks()
    ]);
    if (hdr) return original('hdr');
    if (!width || !height) return original('format');
    const estimatedBytes = duration * (bitrate + sourceAudio.length * 2 * AUDIO_BITRATE) / 8 * 1.12;
    if (estimatedBytes > Math.min(50_000_000, file.size * 0.70)) return original('savings');
    onEstimate?.(estimatedBytes);
    signal.throwIfAborted();
    if (!await video.canDecode()) return original('codec');

    const [longEdge, shortEdge] = width >= height ? [width, height] : [height, width];
    const scale = Math.min(1, 1920 / longEdge, 1080 / shortEdge);
    const outputWidth = Math.max(2, Math.floor(width * scale / 2) * 2);
    const outputHeight = Math.max(2, Math.floor(height * scale / 2) * 2);
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    signal.throwIfAborted();
    conversion = await Conversion.init({
      input, output,
      video: {
        codec: 'avc', width: outputWidth, height: outputHeight, fit: 'contain',
        bitrate, hardwareAcceleration: 'prefer-hardware', forceTranscode: true
      },
      audio: async track => await track.getCodec() === 'aac'
        ? { codec: 'aac' }
        : { codec: 'aac', bitrate: AUDIO_BITRATE }
    });
    signal.throwIfAborted();
    if (!conversion.isValid || [...sourceVideo, ...sourceAudio].some(track => !conversion.utilizedTracks.includes(track))) {
      return original('codec');
    }
    conversion.onProgress = ratio => onProgress(Math.floor(ratio * 100));
    signal.throwIfAborted();
    await conversion.execute();
    const bytes = target.buffer;
    if (!bytes?.byteLength || bytes.byteLength > Math.min(50_000_000, file.size * 0.8)) return original('savings');

    const result = new File([bytes], file.name.replace(/\.[^.]+$/, '') + '.mp4', { type: 'video/mp4' });
    const check = new Input({ formats: [MP4], source: new BlobSource(result) });
    try {
      const [actualDuration, encodedVideo, encodedAudio] = await Promise.all([
        check.getDurationFromMetadata(), check.getPrimaryVideoTrack(), check.getAudioTracks()
      ]);
      if (!encodedVideo || encodedAudio.length !== sourceAudio.length || !Number.isFinite(actualDuration) ||
          Math.abs(duration - actualDuration) > 0.5) return original('verification');
      const [actualWidth, actualHeight] = await Promise.all([encodedVideo.getDisplayWidth(), encodedVideo.getDisplayHeight()]);
      if (actualWidth !== outputWidth || actualHeight !== outputHeight) return original('verification');
      return result;
    } finally {
      check.dispose();
    }
  } finally {
    if (signal.aborted) await conversion?.cancel().catch(() => {});
    signal.removeEventListener('abort', cancel);
    input.dispose();
  }
}

// Camera MediaRecorder often produces fragmented MP4 (empty duration/sample tables).
// A standard fast-start MP4 keeps the same encoded samples and puts the complete
// index at the front. Leave regular fast-start files unchanged.
async function isFlatFastStart(file) {
  let offset = 0, foundMoov = false;
  for (let n = 0; n < 64 && offset + 8 <= file.size; n++) {
    const bytes = await file.slice(offset, offset + 16).arrayBuffer();
    const view = new DataView(bytes);
    let size = view.getUint32(0);
    const type = String.fromCharCode(...new Uint8Array(bytes, 4, 4));
    if (size === 1) { if (bytes.byteLength < 16) return false; size = Number(view.getBigUint64(8)); }
    if (size === 0) size = file.size - offset;
    if (!Number.isSafeInteger(size) || size < 8 || offset + size > file.size) return false;
    if (type === 'moof') return false;
    if (type === 'moov') foundMoov = true;
    if (type === 'mdat') return foundMoov;
    offset += size;
  }
  return false;
}
// Compatible MOV and camera MP4: repackage only, never transcode.
export async function remuxCompatibleMov(file, signal, onProgress = () => {}) {
  const input = new Input({ formats: [QTFF, MP4], source: new BlobSource(file) });
  let conversion;
  const cancel = () => { if (conversion) void conversion.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    signal.throwIfAborted();
    if (file.type === 'video/mp4' && await isFlatFastStart(file)) return file;
    const [video, videos, audios] = await Promise.all([
      input.getPrimaryVideoTrack(), input.getVideoTracks(), input.getAudioTracks()
    ]);
    const metadataDuration = await input.getDurationFromMetadata();
    const duration = Number.isFinite(metadataDuration) && metadataDuration > 0
      ? metadataDuration : await input.computeDuration();
    if (!video || videos.length !== 1 || !Number.isFinite(duration) || duration <= 0 ||
        await video.getCodec() !== 'avc' || await video.hasHighDynamicRange() ||
        !(await Promise.all(audios.map(track => track.getCodec()))).every(codec => codec === 'aac')) return file;
    const [width, height] = await Promise.all([video.getDisplayWidth(), video.getDisplayHeight()]);
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    conversion = await Conversion.init({ input, output, video: { codec: 'avc' }, audio: { codec: 'aac' } });
    if (!conversion.isValid || [...videos, ...audios].some(track => !conversion.utilizedTracks.includes(track))) return file;
    conversion.onProgress = ratio => onProgress(Math.floor(ratio * 100));
    signal.throwIfAborted();
    await conversion.execute();
    signal.throwIfAborted();
    if (!target.buffer?.byteLength || target.buffer.byteLength > 100_000_000) return file;
    const result = new File([target.buffer], file.name.replace(/\.[^.]+$/, '') + '.mp4', { type: 'video/mp4' });
    const check = new Input({ formats: [MP4], source: new BlobSource(result) });
    try {
      const [outVideo, outAudio, actualDuration] = await Promise.all([
        check.getPrimaryVideoTrack(), check.getAudioTracks(), check.getDurationFromMetadata()
      ]);
      if (!outVideo || await outVideo.getCodec() !== 'avc' || outAudio.length !== audios.length ||
          !(await Promise.all(outAudio.map(track => track.getCodec()))).every(codec => codec === 'aac') ||
          !Number.isFinite(actualDuration) || Math.abs(duration - actualDuration) > 0.5 ||
          await outVideo.getDisplayWidth() !== width || await outVideo.getDisplayHeight() !== height) return file;
      return result;
    } finally { check.dispose(); }
  } finally {
    if (signal.aborted) await conversion?.cancel().catch(() => {});
    signal.removeEventListener('abort', cancel);
    input.dispose();
  }
}
