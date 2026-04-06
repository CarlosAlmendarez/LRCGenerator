export interface LrcLine {
  time: number; // seconds
  text: string;
}

/**
 * Parses an LRC file content into an array of timed lyric lines.
 * Supports formats:
 *   [mm:ss.xx]  — hundredths
 *   [mm:ss.xxx] — milliseconds
 *   [mm:ss:xx]  — some editors use colon instead of dot
 */
export function parseLrc(content: string): LrcLine[] {
  const lines = content.split('\n');
  const result: LrcLine[] = [];

  // Matches one or more timestamp tags at the start of a line
  // e.g. [01:23.45] or [01:23:45] or [01:23.456]
  const tagPattern = /\[(\d{1,2}):(\d{2})[.:](\d{2,3})\]/g;
  // Metadata tags to skip
  const metaPattern = /^\[(?:ti|ar|al|by|offset|re|ve|length):/i;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || metaPattern.test(line)) continue;

    const timestamps: number[] = [];
    let match: RegExpExecArray | null;

    tagPattern.lastIndex = 0;
    while ((match = tagPattern.exec(line)) !== null) {
      const mm = parseInt(match[1], 10);
      const ss = parseInt(match[2], 10);
      const frac = match[3];
      // Normalise fractional part to seconds
      const fracSec = frac.length === 3
        ? parseInt(frac, 10) / 1000
        : parseInt(frac, 10) / 100;
      timestamps.push(mm * 60 + ss + fracSec);
    }

    if (timestamps.length === 0) continue;

    // Strip all tags to get the lyric text
    const text = line.replace(/\[[^\]]*\]/g, '').trim();

    for (const time of timestamps) {
      result.push({ time, text });
    }
  }

  // Sort chronologically (same line can appear at multiple times in karaoke LRCs)
  result.sort((a, b) => a.time - b.time);
  return result;
}

/**
 * Returns the index of the currently active lyric line given a playback position.
 * Returns -1 if the position is before the first lyric.
 */
export function getActiveLine(lines: LrcLine[], currentTime: number): number {
  let active = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time <= currentTime) {
      active = i;
    } else {
      break;
    }
  }
  return active;
}
