"use strict";

(() => {
  const themes = {
    burrow: {
      bpm: 76,
      chords: [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 62],
        [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 64], [50, 53, 57, 64]],
      melody: [[72, 76, 77, 81], [79, 76, 74, 71], [72, 74, 69, 77], [76, 72, 67, 74],
        [72, 76, 81, 84], [83, 79, 77, 74], [76, 79, 71, 74], [72, 69, 65, 69]],
    },
    neon: {
      bpm: 94,
      chords: [[45, 52, 55, 60], [41, 48, 52, 57], [48, 55, 59, 62], [43, 50, 53, 57],
        [45, 52, 55, 60], [41, 48, 52, 57], [38, 45, 48, 53], [40, 47, 50, 55]],
      melody: [[69, 72, 67, 76], [65, 69, 72, 76], [67, 71, 74, 79], [74, 69, 65, 67],
        [69, 76, 79, 84], [81, 76, 72, 69], [77, 72, 69, 65], [76, 71, 67, 71]],
    },
  };

  function score(context, theme) {
    const sampleRate = 22050;
    const beatSeconds = 60 / theme.bpm;
    const frames = Math.round(theme.chords.length * 4 * beatSeconds * sampleRate);
    const buffer = context.createBuffer(2, frames, sampleRate);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    const tau = 2 * Math.PI;

    function mix(note, beat, beats, instrument, level, pan) {
      const start = Math.round(beat * beatSeconds * sampleRate);
      const length = Math.round(beats * beatSeconds * sampleRate);
      const phaseStep = tau * 440 * 2 ** ((note - 69) / 12) / sampleRate;
      const isPad = instrument === "pad";
      const isBell = instrument === "bell";
      const attack = isPad ? .36 : isBell ? .016 : .035;
      const release = isPad ? .54 : .1;
      const leftGain = Math.sqrt((1 - pan) / 2);
      const rightGain = Math.sqrt((1 + pan) / 2);
      const echo = Math.round(beatSeconds * .75 * sampleRate);
      for (let i = 0; i < length; i++) {
        const seconds = i / sampleRate;
        const envelope = Math.min(1, seconds / attack, (length - i) / (release * sampleRate));
        const phase = i * phaseStep;
        let tone = Math.sin(phase);
        if (isPad) {
          tone = .55 * tone + .28 * Math.sin(phase * 1.003 + .4) + .13 * Math.sin(phase * 2);
        } else if (isBell) {
          tone = (.75 * tone + .19 * Math.sin(phase * 2) + .12 * Math.sin(phase * 3.01)) * Math.exp(-seconds * 3.2);
        } else {
          tone = .84 * tone + .16 * Math.sin(phase * 2);
        }
        const sample = tone * level * envelope;
        const frame = (start + i) % frames;
        left[frame] += sample * leftGain;
        right[frame] += sample * rightGain;
        if (isBell) {
          const reflected = (frame + echo) % frames;
          left[reflected] += sample * rightGain * .24;
          right[reflected] += sample * leftGain * .24;
        }
      }
    }

    const neon = theme === themes.neon;
    theme.chords.forEach((chord, bar) => {
      const beat = bar * 4;
      chord.forEach((note, index) => mix(note, beat, 4.35, "pad", .047, (index - 1.5) / 2.4));
      mix(chord[0] - 12, beat, neon ? 1.25 : 2.5, "bass", neon ? .1 : .067, 0);
      if (neon) mix(chord[1] - 12, beat + 2.5, .85, "bass", .069, 0);
      theme.melody[bar].forEach((note, index) => {
        const offset = (neon ? [0, .75, 2, 3.25] : [0, 1.25, 2.25, 3])[index];
        mix(note, beat + offset, 1.8, "bell", index === 0 ? .092 : .071, index % 2 ? .43 : -.39);
      });
    });
    return buffer;
  }

  const button = document.querySelector("[data-music]");
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  if (!button || !AudioContext) return;
  const theme = themes[button.dataset.music];
  let context;
  let playing = false;
  button.hidden = false;

  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      if (!context) {
        context = new AudioContext();
        const source = context.createBufferSource();
        source.buffer = score(context, theme);
        source.loop = true;
        source.connect(context.destination);
        source.start();
      }
      if (playing) await context.suspend();
      else await context.resume();
      playing = !playing;
      button.setAttribute("aria-pressed", String(playing));
      button.textContent = playing ? "Music on" : "Music off";
      button.disabled = false;
    } catch {
      button.textContent = "Music unavailable";
    }
  });
})();
