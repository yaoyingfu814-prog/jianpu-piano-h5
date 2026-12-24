/**
 * Web Audio 钢琴合成音源引擎 + 离线 WAV 渲染导出 + 标准 MIDI 导出
 */
(function (global) {
  'use strict';

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  /**
   * 生成轻量室内钢琴混响脉冲响应（零外部音频依赖）
   */
  function createReverbImpulse(ctx, seconds, decay) {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * seconds);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.35;
      }
    }
    return impulse;
  }

  /**
   * 调度单个钢琴音符（在线播放与离线 WAV 渲染共用，保证音色完全一致）
   */
  function schedulePianoNote(ctx, dest, midi, startTime, durationSec, velocity) {
    if (midi == null || isNaN(midi)) return;
    const freq = midiToFreq(midi);
    const vel = Math.max(0.08, Math.min(1, velocity || 0.7));
    const safeDur = Math.max(0.08, durationSec);
    const release = Math.min(0.65, 0.25 + (84 - Math.min(84, midi)) * 0.008);
    const stopTime = startTime + safeDur + release;

    // 随音高调整滤波器截止频率（低音温暖、高音清亮）
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const brightness = Math.min(9500, freq * (3.2 + vel * 3.8));
    filter.frequency.setValueAtTime(brightness, startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.45), startTime + safeDur + release * 0.8);

    const noteGain = ctx.createGain();
    noteGain.gain.setValueAtTime(0.0001, startTime);
    // 快速击弦起音
    noteGain.gain.linearRampToValueAtTime(vel * 0.34, startTime + 0.012);
    // 自然琴弦衰减
    noteGain.gain.exponentialRampToValueAtTime(vel * 0.14, startTime + Math.min(safeDur * 0.7, 0.45) + 0.02);
    noteGain.gain.exponentialRampToValueAtTime(vel * 0.07, startTime + safeDur);
    // 抬键释音
    noteGain.gain.exponentialRampToValueAtTime(0.0001, stopTime);

    filter.connect(noteGain);
    noteGain.connect(dest);

    // 1. 主弦（三角波，温暖基频）
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, startTime);
    const g1 = ctx.createGain();
    g1.gain.value = 0.75;
    osc1.connect(g1);
    g1.connect(filter);

    // 2. 双弦微失谐（正弦波 +1.8 cents，增加钢琴共振厚度）
    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq, startTime);
    osc2.detune.setValueAtTime(1.8, startTime);
    const g2 = ctx.createGain();
    g2.gain.value = 0.48;
    osc2.connect(g2);
    g2.connect(filter);

    // 3. 二次泛音（模拟琴弦泛音衰减）
    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(freq * 2, startTime);
    const g3 = ctx.createGain();
    g3.gain.setValueAtTime(0.24 * vel, startTime);
    g3.gain.exponentialRampToValueAtTime(0.001, startTime + Math.min(safeDur + 0.25, 0.9));
    osc3.connect(g3);
    g3.connect(filter);

    // 4. 三次泛音（轻触亮度）
    const osc4 = ctx.createOscillator();
    osc4.type = 'sine';
    osc4.frequency.setValueAtTime(freq * 3, startTime);
    const g4 = ctx.createGain();
    g4.gain.setValueAtTime(0.09 * vel, startTime);
    g4.gain.exponentialRampToValueAtTime(0.001, startTime + Math.min(safeDur * 0.5, 0.35));
    osc4.connect(g4);
    g4.connect(filter);

    osc1.start(startTime);
    osc2.start(startTime);
    osc3.start(startTime);
    osc4.start(startTime);

    osc1.stop(stopTime + 0.02);
    osc2.stop(stopTime + 0.02);
    osc3.stop(stopTime + 0.02);
    osc4.stop(stopTime + 0.02);
  }

  /**
   * 调度节拍器/预备拍清脆木鱼声（强拍高音、弱拍低音）
   */
  function scheduleClick(ctx, dest, startTime, isAccent) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isAccent ? 1220 : 820, startTime);
    osc.frequency.exponentialRampToValueAtTime(isAccent ? 620 : 440, startTime + 0.032);

    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(isAccent ? 0.32 : 0.2, startTime + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.045);

    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + 0.055);
  }

  /**
   * 实时钢琴播放器类
   */
  class PianoPlayer {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.melodyGain = null;
      this.accompGain = null;
      this.reverbNode = null;

      this.isPlaying = false;
      this.backingOnly = false;
      this.song = null;
      this.startAudioTime = 0;
      this.rafId = null;
      this.onProgress = null;
      this.onEnded = null;
    }

    ensureContext() {
      const AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.85;

        // 干湿混合混响
        this.reverbNode = this.ctx.createConvolver();
        this.reverbNode.buffer = createReverbImpulse(this.ctx, 1.3, 2.6);
        const wetGain = this.ctx.createGain();
        wetGain.gain.value = 0.22;

        this.masterGain.connect(this.ctx.destination);
        this.masterGain.connect(this.reverbNode);
        this.reverbNode.connect(wetGain);
        wetGain.connect(this.ctx.destination);

        this.melodyGain = this.ctx.createGain();
        this.accompGain = this.ctx.createGain();
        this.melodyGain.connect(this.masterGain);
        this.accompGain.connect(this.masterGain);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      this.applyMix();
    }

    setBackingOnly(flag) {
      this.backingOnly = !!flag;
      this.applyMix();
    }

    applyMix() {
      if (!this.melodyGain || !this.accompGain || !this.ctx) return;
      const now = this.ctx.currentTime;
      this.melodyGain.gain.setTargetAtTime(this.backingOnly ? 0.0001 : 1.0, now, 0.03);
      this.accompGain.gain.setTargetAtTime(this.backingOnly ? 1.08 : 0.78, now, 0.03);
    }

    /**
     * 单音即时试弹（供点击钢琴键盘 / 点选简谱小键盘使用）
     */
    playSingleNote(midi, durationSec) {
      if (midi == null || isNaN(midi)) return;
      this.ensureContext();
      const now = this.ctx.currentTime + 0.01;
      schedulePianoNote(this.ctx, this.masterGain, midi, now, durationSec || 0.45, 0.78);
    }

    play(song, callbacks, options) {
      if (!song || song.totalBeats <= 0) return;
      this.stop();
      this.ensureContext();

      const opts = options || {};
      const rate = Math.max(0.4, Math.min(1.5, Number(opts.playbackRate) || 1));
      const useCountIn = !!opts.countIn;
      const useMetronome = !!opts.metronome;

      this.song = song;
      this.onProgress = callbacks && callbacks.onProgress;
      this.onEnded = callbacks && callbacks.onEnded;

      // 重新创建子总线以便随时一键静音中断
      this.melodyGain.disconnect();
      this.accompGain.disconnect();
      if (this.metroGain) {
        try { this.metroGain.disconnect(); } catch (_) {}
      }
      this.melodyGain = this.ctx.createGain();
      this.accompGain = this.ctx.createGain();
      this.metroGain = this.ctx.createGain();
      this.melodyGain.connect(this.masterGain);
      this.accompGain.connect(this.masterGain);
      this.metroGain.connect(this.ctx.destination);
      this.applyMix();

      const effectiveBpm = song.bpm * rate;
      const secPerBeat = 60 / effectiveBpm;
      const countInBeats = useCountIn ? (song.beatsPerMeasure || 4) : 0;
      const startAt = this.ctx.currentTime + 0.08;
      const musicStartAt = startAt + countInBeats * secPerBeat;
      this.startAudioTime = startAt;
      this.isPlaying = true;

      // 调度预备拍（1 - 2 - 3 - 4）
      if (useCountIn) {
        for (let b = 0; b < countInBeats; b++) {
          scheduleClick(this.ctx, this.metroGain, startAt + b * secPerBeat, b === 0);
        }
      }

      // 调度全程节拍器
      if (useMetronome) {
        const bpmMeasures = song.beatsPerMeasure || 4;
        const totalIntegerBeats = Math.ceil(song.totalBeats);
        for (let b = 0; b < totalIntegerBeats; b++) {
          scheduleClick(this.ctx, this.metroGain, musicStartAt + b * secPerBeat, b % bpmMeasures === 0);
        }
      }

      // 调度右手主旋律
      song.melodyEvents.forEach((ev) => {
        if (ev.type !== 'note') return;
        const t = musicStartAt + ev.startBeat * secPerBeat;
        const dur = ev.duration * secPerBeat * 0.96;
        schedulePianoNote(this.ctx, this.melodyGain, ev.midi, t, dur, 0.78);
      });

      // 调度左手钢琴伴奏
      song.accompanimentEvents.forEach((ev) => {
        const t = musicStartAt + ev.startBeat * secPerBeat;
        const dur = ev.duration * secPerBeat * 0.95;
        ev.midiNotes.forEach((m, idx) => {
          schedulePianoNote(this.ctx, this.accompGain, m, t + idx * 0.012, dur, ev.velocity || 0.58);
        });
      });

      const scaledTotalSec = (song.totalBeats * secPerBeat);
      const endSecFromMusicStart = scaledTotalSec + 0.6;

      const tick = () => {
        if (!this.isPlaying) return;
        const now = this.ctx.currentTime;
        if (now < musicStartAt) {
          const countElapsed = Math.max(0, now - startAt);
          const countBeat = Math.min(countInBeats, Math.floor(countElapsed / secPerBeat) + 1);
          if (this.onProgress) {
            this.onProgress({
              inCountIn: true,
              countInBeat: countBeat,
              countInTotal: countInBeats,
              currentBeat: -1,
              elapsedSec: 0,
              totalSec: scaledTotalSec
            });
          }
          this.rafId = requestAnimationFrame(tick);
          return;
        }

        const elapsed = Math.max(0, now - musicStartAt);
        const currentBeat = elapsed / secPerBeat;
        if (this.onProgress) {
          this.onProgress({
            inCountIn: false,
            countInBeat: 0,
            countInTotal: countInBeats,
            currentBeat,
            elapsedSec: Math.min(elapsed, scaledTotalSec),
            totalSec: scaledTotalSec
          });
        }
        if (elapsed >= endSecFromMusicStart) {
          this.stop();
          if (this.onEnded) this.onEnded();
          return;
        }
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    stop() {
      this.isPlaying = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      if (this.melodyGain && this.accompGain && this.ctx) {
        try {
          this.melodyGain.gain.setValueAtTime(0, this.ctx.currentTime);
          this.accompGain.gain.setValueAtTime(0, this.ctx.currentTime);
          this.melodyGain.disconnect();
          this.accompGain.disconnect();
          if (this.metroGain) {
            this.metroGain.gain.setValueAtTime(0, this.ctx.currentTime);
            this.metroGain.disconnect();
          }
          this.melodyGain = this.ctx.createGain();
          this.accompGain = this.ctx.createGain();
          this.melodyGain.connect(this.masterGain);
          this.accompGain.connect(this.masterGain);
        } catch (_) {}
      }
    }
  }

  /**
   * 离线渲染整首钢琴伴奏为 16-bit WAV Blob
   */
  async function renderSongToWavBlob(song, options) {
    const opts = options || {};
    const backingOnly = !!opts.backingOnly;
    const sampleRate = 44100;
    const secPerBeat = 60 / song.bpm;
    const totalSec = Math.max(1, song.totalSeconds + 1.8);
    const frameCount = Math.ceil(totalSec * sampleRate);

    const OfflineCtx = global.OfflineAudioContext || global.webkitOfflineAudioContext;
    const offCtx = new OfflineCtx(2, frameCount, sampleRate);

    const master = offCtx.createGain();
    master.gain.value = 0.88;

    const reverb = offCtx.createConvolver();
    reverb.buffer = createReverbImpulse(offCtx, 1.3, 2.6);
    const wet = offCtx.createGain();
    wet.gain.value = 0.22;

    master.connect(offCtx.destination);
    master.connect(reverb);
    reverb.connect(wet);
    wet.connect(offCtx.destination);

    const melBus = offCtx.createGain();
    melBus.gain.value = backingOnly ? 0 : 1.0;
    const accBus = offCtx.createGain();
    accBus.gain.value = backingOnly ? 1.08 : 0.78;
    melBus.connect(master);
    accBus.connect(master);

    const startOffset = 0.1;

    if (!backingOnly) {
      song.melodyEvents.forEach((ev) => {
        if (ev.type !== 'note') return;
        schedulePianoNote(
          offCtx,
          melBus,
          ev.midi,
          startOffset + ev.startBeat * secPerBeat,
          ev.duration * secPerBeat * 0.96,
          0.78
        );
      });
    }

    song.accompanimentEvents.forEach((ev) => {
      const t = startOffset + ev.startBeat * secPerBeat;
      const dur = ev.duration * secPerBeat * 0.95;
      ev.midiNotes.forEach((m, idx) => {
        schedulePianoNote(offCtx, accBus, m, t + idx * 0.012, dur, ev.velocity || 0.58);
      });
    });

    const renderedBuffer = await offCtx.startRendering();
    return audioBufferToWavBlob(renderedBuffer);
  }

  function audioBufferToWavBlob(buffer) {
    const numCh = buffer.numberOfChannels;
    const length = buffer.length * numCh * 2;
    const arrayBuffer = new ArrayBuffer(44 + length);
    const view = new DataView(arrayBuffer);

    function writeStr(offset, str) {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    }

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + length, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numCh, true);
    view.setUint32(24, buffer.sampleRate, true);
    view.setUint32(28, buffer.sampleRate * numCh * 2, true);
    view.setUint16(32, numCh * 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, length, true);

    const channels = [];
    for (let c = 0; c < numCh; c++) channels.push(buffer.getChannelData(c));

    let offset = 44;
    for (let i = 0; i < buffer.length; i++) {
      for (let c = 0; c < numCh; c++) {
        const sample = Math.max(-1, Math.min(1, channels[c][i]));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }

    return new Blob([arrayBuffer], { type: 'audio/wav' });
  }

  /**
   * 导出标准双轨钢琴 MIDI (.mid) Blob
   */
  function encodeVarLen(value) {
    let v = Math.max(0, Math.round(value));
    const bytes = [v & 0x7f];
    while ((v >>= 7) > 0) {
      bytes.unshift((v & 0x7f) | 0x80);
    }
    return bytes;
  }

  function buildMidiTrack(events) {
    // events: [{ tick, data: number[] }]
    events.sort((a, b) => a.tick - b.tick);
    const body = [];
    let lastTick = 0;
    events.forEach((ev) => {
      const delta = Math.max(0, ev.tick - lastTick);
      lastTick = ev.tick;
      body.push(...encodeVarLen(delta), ...ev.data);
    });
    // End of Track
    body.push(0x00, 0xff, 0x2f, 0x00);

    const len = body.length;
    return [
      0x4d, 0x54, 0x72, 0x6b, // MTrk
      (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff,
      ...body
    ];
  }

  function exportSongToMidiBlob(song, options) {
    const opts = options || {};
    const backingOnly = !!opts.backingOnly;
    const ppq = 480;
    const usPerBeat = Math.round(60000000 / song.bpm);

    // Track 0: Tempo
    const metaEvents = [
      {
        tick: 0,
        data: [0xff, 0x51, 0x03, (usPerBeat >> 16) & 0xff, (usPerBeat >> 8) & 0xff, usPerBeat & 0xff]
      }
    ];
    const track0 = buildMidiTrack(metaEvents);

    // Track 1: Melody (Channel 0, Acoustic Grand Piano = 0)
    const melEvents = [{ tick: 0, data: [0xc0, 0x00] }];
    if (!backingOnly) {
      song.melodyEvents.forEach((ev) => {
        if (ev.type !== 'note') return;
        const t0 = Math.round(ev.startBeat * ppq);
        const t1 = Math.max(t0 + 10, Math.round((ev.startBeat + ev.duration * 0.95) * ppq));
        melEvents.push({ tick: t0, data: [0x90, ev.midi & 0x7f, 96] });
        melEvents.push({ tick: t1, data: [0x80, ev.midi & 0x7f, 0] });
      });
    }
    const track1 = buildMidiTrack(melEvents);

    // Track 2: Accompaniment (Channel 1, Acoustic Grand Piano = 0)
    const accEvents = [{ tick: 0, data: [0xc1, 0x00] }];
    song.accompanimentEvents.forEach((ev) => {
      const t0 = Math.round(ev.startBeat * ppq);
      const t1 = Math.max(t0 + 10, Math.round((ev.startBeat + ev.duration * 0.94) * ppq));
      const vel = Math.round((ev.velocity || 0.6) * 115);
      ev.midiNotes.forEach((m) => {
        accEvents.push({ tick: t0, data: [0x91, m & 0x7f, vel] });
        accEvents.push({ tick: t1, data: [0x81, m & 0x7f, 0] });
      });
    });
    const track2 = buildMidiTrack(accEvents);

    const header = [
      0x4d, 0x54, 0x68, 0x64, // MThd
      0x00, 0x00, 0x00, 0x06, // header length
      0x00, 0x01,             // format 1 (multi-track)
      0x00, 0x03,             // 3 tracks
      (ppq >> 8) & 0xff, ppq & 0xff
    ];

    return new Blob([new Uint8Array([...header, ...track0, ...track1, ...track2])], {
      type: 'audio/midi'
    });
  }

  global.PianoEngine = {
    PianoPlayer,
    renderSongToWavBlob,
    exportSongToMidiBlob
  };
})(window);
