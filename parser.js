/**
 * 简谱 + 歌词解析器 & 智能和弦/钢琴伴奏编曲引擎
 */
(function (global) {
  'use strict';

  // 12 大调基础配置（主音相对于 C4=60 的偏移，调号升降号数量，正数为升号，负数为降号）
  const KEY_CONFIG = {
    C:  { semitone: 0,  fifths: 0,  preferFlat: false },
    G:  { semitone: 7,  fifths: 1,  preferFlat: false },
    D:  { semitone: 2,  fifths: 2,  preferFlat: false },
    A:  { semitone: 9,  fifths: 3,  preferFlat: false },
    E:  { semitone: 4,  fifths: 4,  preferFlat: false },
    B:  { semitone: 11, fifths: 5,  preferFlat: false },
    F:  { semitone: 5,  fifths: -1, preferFlat: true  },
    Bb: { semitone: 10, fifths: -2, preferFlat: true  },
    Eb: { semitone: 3,  fifths: -3, preferFlat: true  },
    Ab: { semitone: 8,  fifths: -4, preferFlat: true  },
    Db: { semitone: 1,  fifths: -5, preferFlat: true  },
    Gb: { semitone: 6,  fifths: -6, preferFlat: true  }
  };

  // 大调音阶 1..7 对应的半音偏移
  const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];

  // 音名到半音偏移（用于解析 [Am], [Bb], [G7] 等和弦）
  const NOTE_NAME_TO_PC = {
    C: 0, 'C#': 1, Db: 1,
    D: 2, 'D#': 3, Eb: 3,
    E: 4,
    F: 5, 'F#': 6, Gb: 6,
    G: 7, 'G#': 8, Ab: 8,
    A: 9, 'A#': 10, Bb: 10,
    B: 11
  };

  const PC_TO_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const PC_TO_FLAT  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  /**
   * 拆分歌单：按 --- 或多个 # 标题拆分成独立歌曲文本块
   */
  function splitPlaylist(fullText) {
    const cleaned = (fullText || '').replace(/\r\n/g, '\n').trim();
    if (!cleaned) return [];

    // 先按 --- 分割
    const roughChunks = cleaned.split(/\n\s*-{3,}\s*\n/g);
    const songs = [];

    roughChunks.forEach((chunk) => {
      const trimmed = chunk.trim();
      if (!trimmed) return;
      // 如果单个块里出现多次 "# 歌名"，继续拆分
      const subParts = trimmed.split(/(?=^#\s+.+$)/m).map((s) => s.trim()).filter(Boolean);
      subParts.forEach((p) => songs.push(p));
    });

    return songs;
  }

  /**
   * 判断一行是否为简谱行
   */
  function isJianpuLine(line) {
    const s = line.trim();
    if (!s) return false;
    if (/^#/.test(s)) return false;
    if (/^(1\s*=|key\s*=|bpm\s*=|速度|调号|拍号|标题)/i.test(s)) return false;
    // 去掉和弦标记 [C] [Am] 后检查是否主要由简谱数字与符号组成
    const stripped = s.replace(/\[[^\]]+\]/g, '').trim();
    if (!stripped) return false;
    const jpChars = (stripped.match(/[0-7|\-\.\(\)\/#b',_^~\s]/g) || []).length;
    const digits = (stripped.match(/[0-7]/g) || []).length;
    return digits >= 1 && jpChars / stripped.length >= 0.72;
  }

  /**
   * 将歌词行切分为单个可对齐的音节（中文逐字，英文按词）
   */
  function tokenizeLyrics(line) {
    const tokens = [];
    const s = line.trim();
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (/\s|[|｜\-—_]/.test(ch)) {
        i++;
        continue;
      }
      // 英文单词
      if (/[A-Za-z]/.test(ch)) {
        let word = '';
        while (i < s.length && /[A-Za-z'’\-]/.test(s[i])) {
          word += s[i++];
        }
        tokens.push(word);
        continue;
      }
      // 中文或标点：把紧跟在汉字后面的标点附着到当前字上
      let unit = ch;
      i++;
      while (i < s.length && /[，。！？、,.!?;；：:）)】”’》]/.test(s[i])) {
        unit += s[i++];
      }
      tokens.push(unit);
    }
    return tokens;
  }

  /**
   * 解析单行简谱中的音符事件
   */
  function parseJianpuLineTokens(line, keySemitone) {
    const items = []; // { type: 'note'|'rest'|'bar', midi, degree, octave, accidental, duration, chord, lyric }
    let i = 0;
    let parenDepth = 0;
    let pendingChord = null;
    const len = line.length;

    while (i < len) {
      const ch = line[i];

      if (/\s/.test(ch)) {
        i++;
        continue;
      }

      // 和弦标记 [C], [Am], [G7]
      if (ch === '[') {
        const end = line.indexOf(']', i);
        if (end !== -1) {
          pendingChord = line.slice(i + 1, end).trim();
          i = end + 1;
          continue;
        }
      }

      // 括号缩减时值
      if (ch === '(' || ch === '（') {
        parenDepth++;
        i++;
        continue;
      }
      if (ch === ')' || ch === '）') {
        parenDepth = Math.max(0, parenDepth - 1);
        i++;
        continue;
      }

      // 小节线
      if (ch === '|' || ch === '｜') {
        items.push({ type: 'bar' });
        i++;
        continue;
      }

      // 延长线 - ：给上一个音符增加 1 拍
      if (ch === '-' || ch === '—') {
        for (let k = items.length - 1; k >= 0; k--) {
          if (items[k].type === 'note' || items[k].type === 'rest') {
            items[k].duration += 1;
            break;
          }
        }
        i++;
        continue;
      }

      // 升降号
      let accidental = 0;
      if (ch === '#' || ch === '♯') {
        accidental = 1;
        i++;
      } else if (ch === 'b' || ch === '♭') {
        accidental = -1;
        i++;
      }

      if (i >= len) break;
      const dCh = line[i];

      if (dCh >= '0' && dCh <= '7') {
        const degree = parseInt(dCh, 10);
        i++;

        // 八度标记 ' ^ (高八度) , _ (低八度)
        let octave = 0;
        while (i < len && (line[i] === "'" || line[i] === '’' || line[i] === '^' || line[i] === ',' || line[i] === '，' || line[i] === '_')) {
          if (line[i] === "'" || line[i] === '’' || line[i] === '^') octave++;
          else octave--;
          i++;
        }

        // 基础时值（受括号深度影响）
        let duration = 1 / Math.pow(2, parenDepth);

        // 后置斜杠缩减时值 / 或 //
        while (i < len && line[i] === '/') {
          duration /= 2;
          i++;
        }

        // 附点 .
        if (i < len && (line[i] === '.' || line[i] === '·')) {
          duration *= 1.5;
          i++;
        }

        if (degree === 0) {
          items.push({
            type: 'rest',
            duration,
            chord: pendingChord,
            lyric: ''
          });
        } else {
          // 简谱 1 在当前调的主音位置（C4=60 附近，若调号 >= A 则主音稍降以适合人声/高音谱表）
          const baseC4 = keySemitone >= 9 ? 48 + keySemitone : 60 + keySemitone;
          const midi = baseC4 + MAJOR_SCALE[degree - 1] + accidental + octave * 12;
          items.push({
            type: 'note',
            degree,
            octave,
            accidental,
            midi,
            duration,
            chord: pendingChord,
            lyric: ''
          });
        }
        pendingChord = null;
        continue;
      }

      // 无法识别字符跳过
      i++;
    }

    return items;
  }

  /**
   * 解析和弦名 -> { symbol, rootPc, quality, notes(MIDI in bass range) }
   */
  function parseChordSymbol(symbol) {
    if (!symbol) return null;
    const m = symbol.trim().match(/^([A-G])([#b]?)(m|min|dim|aug|sus2|sus4)?(7|maj7)?/i);
    if (!m) return null;
    const rootName = m[1].toUpperCase() + (m[2] || '');
    const rootPc = NOTE_NAME_TO_PC[rootName];
    if (rootPc === undefined) return null;

    const qual = (m[3] || '').toLowerCase();
    const ext = (m[4] || '').toLowerCase();

    let intervals = [0, 4, 7]; // major
    if (qual === 'm' || qual === 'min') intervals = [0, 3, 7];
    else if (qual === 'dim') intervals = [0, 3, 6];
    else if (qual === 'aug') intervals = [0, 4, 8];
    else if (qual === 'sus2') intervals = [0, 2, 7];
    else if (qual === 'sus4') intervals = [0, 5, 7];

    if (ext === '7') intervals.push(10);
    else if (ext === 'maj7') intervals.push(11);

    // 锚定到钢琴左手音域 (C3=48 附近, F2=41 ~ E3=52)
    let bassRoot = 48 + rootPc;
    if (bassRoot > 53) bassRoot -= 12; // 防止左手太高撞到右手

    const chordNotes = intervals.map((iv) => bassRoot + iv);
    return {
      symbol: symbol.trim(),
      rootPc,
      bassRoot,
      intervals,
      chordNotes
    };
  }

  /**
   * 获取当前大调的 6 个常用顺阶和弦 (I, ii, iii, IV, V, vi)
   */
  function getDiatonicChords(keyName) {
    const cfg = KEY_CONFIG[keyName] || KEY_CONFIG.C;
    const names = cfg.preferFlat ? PC_TO_FLAT : PC_TO_SHARP;
    const specs = [
      { deg: 0, suffix: ''  }, // I
      { deg: 1, suffix: 'm' }, // ii
      { deg: 2, suffix: 'm' }, // iii
      { deg: 3, suffix: ''  }, // IV
      { deg: 4, suffix: ''  }, // V
      { deg: 5, suffix: 'm' }  // vi
    ];
    return specs.map((sp) => {
      const pc = (cfg.semitone + MAJOR_SCALE[sp.deg]) % 12;
      const sym = names[pc] + sp.suffix;
      return parseChordSymbol(sym);
    });
  }

  /**
   * 为没有指定和弦的小节智能推导最和谐的顺阶和弦
   */
  function inferMeasureChord(measureNotes, diatonicChords, isFirst, isLast) {
    if (isLast) return diatonicChords[0]; // 终止式回到主和弦 I
    const pitchWeights = new Map();
    measureNotes.forEach((ev, idx) => {
      if (ev.type !== 'note') return;
      const pc = ((ev.midi % 12) + 12) % 12;
      const weight = ev.duration * (idx === 0 ? 1.6 : 1.0); // 强拍加权
      pitchWeights.set(pc, (pitchWeights.get(pc) || 0) + weight);
    });

    if (pitchWeights.size === 0) return diatonicChords[0];

    let best = diatonicChords[0];
    let bestScore = -1;

    diatonicChords.forEach((ch, idx) => {
      let score = 0;
      const chordPcs = ch.intervals.map((iv) => (ch.rootPc + iv) % 12);
      pitchWeights.forEach((w, pc) => {
        if (pc === ch.rootPc) score += w * 1.45;
        else if (chordPcs.includes(pc)) score += w * 1.1;
      });
      // 第一小节优先 I 级，整体微调偏好 I/IV/V/vi
      if (isFirst && idx === 0) score += 0.9;
      if (idx === 0 || idx === 3 || idx === 4 || idx === 5) score += 0.15;
      if (score > bestScore) {
        bestScore = score;
        best = ch;
      }
    });

    return best;
  }

  /**
   * 根据单小节和弦与伴奏风格生成左手钢琴音符列表
   * 返回数组：{ startBeat, duration, midiNotes: number[], velocity }
   */
  function buildLeftHandMeasure(chord, measureStartBeat, beatsPerMeasure, style) {
    const events = [];
    const root = chord.bassRoot;              // 根音（如 C3=48）
    const third = chord.chordNotes[1];        // 三音
    const fifth = chord.chordNotes[2];        // 五音
    const octave = root + 12;                 // 高八度根音

    if (style === 'block') {
      // 沉稳柱式和弦：强拍铺底，每2拍或整小节一次
      if (beatsPerMeasure >= 4) {
        events.push({ startBeat: measureStartBeat, duration: 2, midiNotes: [root, third, fifth], velocity: 0.62 });
        events.push({ startBeat: measureStartBeat + 2, duration: 2, midiNotes: [root, third, fifth], velocity: 0.54 });
      } else {
        events.push({ startBeat: measureStartBeat, duration: beatsPerMeasure, midiNotes: [root, third, fifth], velocity: 0.6 });
      }
    } else if (style === 'alberti') {
      // 阿尔贝蒂低音：1 - 5 - 3 - 5 半拍分解
      const step = 0.5;
      const pattern = [root, fifth, third, fifth];
      const count = Math.max(1, Math.round(beatsPerMeasure / step));
      for (let k = 0; k < count; k++) {
        events.push({
          startBeat: measureStartBeat + k * step,
          duration: step,
          midiNotes: [pattern[k % 4]],
          velocity: k % 4 === 0 ? 0.62 : 0.48
        });
      }
    } else if (style === 'waltz') {
      // 华尔兹 / 圆舞曲：咚 - 嚓 - 嚓
      events.push({ startBeat: measureStartBeat, duration: 1, midiNotes: [root], velocity: 0.68 });
      for (let b = 1; b < beatsPerMeasure; b++) {
        events.push({
          startBeat: measureStartBeat + b,
          duration: 1,
          midiNotes: [third, fifth],
          velocity: 0.48
        });
      }
    } else {
      // 默认 'pop' 流行分解：1 - 5 - 8 - 5 (温暖抒情流动感)
      if (beatsPerMeasure === 3) {
        events.push({ startBeat: measureStartBeat, duration: 1, midiNotes: [root], velocity: 0.66 });
        events.push({ startBeat: measureStartBeat + 1, duration: 1, midiNotes: [fifth], velocity: 0.52 });
        events.push({ startBeat: measureStartBeat + 2, duration: 1, midiNotes: [third + 12 > 64 ? third : third + 12], velocity: 0.5 });
      } else if (beatsPerMeasure === 2) {
        events.push({ startBeat: measureStartBeat, duration: 0.5, midiNotes: [root], velocity: 0.66 });
        events.push({ startBeat: measureStartBeat + 0.5, duration: 0.5, midiNotes: [fifth], velocity: 0.52 });
        events.push({ startBeat: measureStartBeat + 1.0, duration: 1.0, midiNotes: [third, fifth], velocity: 0.54 });
      } else {
        // 4/4 或 6/8 等
        const seq = [
          { offset: 0.0, dur: 0.5, notes: [root], vel: 0.68 },
          { offset: 0.5, dur: 0.5, notes: [fifth], vel: 0.52 },
          { offset: 1.0, dur: 1.0, notes: [octave], vel: 0.56 },
          { offset: 2.0, dur: 0.5, notes: [root], vel: 0.6 },
          { offset: 2.5, dur: 0.5, notes: [fifth], vel: 0.5 },
          { offset: 3.0, dur: 1.0, notes: [third, fifth], vel: 0.52 }
        ];
        seq.forEach((s) => {
          if (s.offset < beatsPerMeasure) {
            events.push({
              startBeat: measureStartBeat + s.offset,
              duration: Math.min(s.dur, beatsPerMeasure - s.offset),
              midiNotes: s.notes,
              velocity: s.vel
            });
          }
        });
      }
    }

    return events;
  }

  /**
   * 核心入口：解析单首带歌词简谱并生成完整编曲数据结构
   */
  function parseSong(rawText, overrides) {
    const opts = overrides || {};
    const lines = (rawText || '').replace(/\r\n/g, '\n').split('\n');

    let title = '未命名曲目';
    let key = 'C';
    let timeSig = '4/4';
    let bpm = 88;

    // 1. 提取元信息
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const titleMatch = line.match(/^#\s*(.+)$/) || line.match(/^标题[：:]\s*(.+)$/);
      if (titleMatch && title === '未命名曲目') {
        title = titleMatch[1].trim();
      }
      const keyMatch = line.match(/1\s*=\s*([A-G][#b]?)/i);
      if (keyMatch) {
        const norm = keyMatch[1][0].toUpperCase() + (keyMatch[1][1] || '').toLowerCase();
        if (KEY_CONFIG[norm]) key = norm;
      }
      const timeMatch = line.match(/\b(2\/4|3\/4|4\/4|6\/8)\b/);
      if (timeMatch) timeSig = timeMatch[1];

      const bpmMatch = line.match(/(?:BPM|速度)\s*[=：:]\s*(\d{2,3})/i);
      if (bpmMatch) {
        const val = parseInt(bpmMatch[1], 10);
        if (val >= 40 && val <= 220) bpm = val;
      }
    }

    if (opts.key && KEY_CONFIG[opts.key]) key = opts.key;
    if (opts.timeSig) timeSig = opts.timeSig;
    if (opts.bpm) bpm = Number(opts.bpm) || bpm;

    const keyCfg = KEY_CONFIG[key] || KEY_CONFIG.C;
    const [numStr, denStr] = timeSig.split('/');
    const beatsPerMeasure = timeSig === '6/8' ? 3 : parseInt(numStr, 10) || 4;
    const style = opts.style || (timeSig === '3/4' ? 'waltz' : 'pop');

    // 2. 解析简谱行并对齐紧随其后的歌词行
    const rawEvents = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line || !isJianpuLine(line)) continue;

      const lineTokens = parseJianpuLineTokens(line, keyCfg.semitone);

      // 检查下一非空行是否为歌词行
      let nextIdx = i + 1;
      while (nextIdx < lines.length && !lines[nextIdx].trim()) nextIdx++;
      if (nextIdx < lines.length) {
        const nextLine = lines[nextIdx].trim();
        if (nextLine && !isJianpuLine(nextLine) && !/^#/.test(nextLine) && !/^(1\s*=|bpm)/i.test(nextLine)) {
          const lyricTokens = tokenizeLyrics(nextLine);
          let lIdx = 0;
          for (let k = 0; k < lineTokens.length && lIdx < lyricTokens.length; k++) {
            if (lineTokens[k].type === 'note') {
              lineTokens[k].lyric = lyricTokens[lIdx++];
            }
          }
          i = nextIdx; // 跳过已消耗的歌词行
        }
      }

      lineTokens.forEach((tk) => rawEvents.push(tk));
      // 行尾若没有小节线，补一个小节边界提示
      if (rawEvents.length > 0 && rawEvents[rawEvents.length - 1].type !== 'bar') {
        rawEvents.push({ type: 'bar' });
      }
    }

    // 3. 切分为小节 measures
    const measures = [];
    let currentMeasure = [];
    let currentBeatInMeasure = 0;

    rawEvents.forEach((ev) => {
      if (ev.type === 'bar') {
        if (currentMeasure.length > 0) {
          measures.push(currentMeasure);
          currentMeasure = [];
          currentBeatInMeasure = 0;
        }
        return;
      }
      // 如果超过每小节拍数且没有手动小节线，自动换小节
      if (currentBeatInMeasure + ev.duration > beatsPerMeasure + 0.01 && currentMeasure.length > 0) {
        measures.push(currentMeasure);
        currentMeasure = [];
        currentBeatInMeasure = 0;
      }
      currentMeasure.push(ev);
      currentBeatInMeasure += ev.duration;
    });
    if (currentMeasure.length > 0) measures.push(currentMeasure);

    // 4. 计算全局时间线 + 自动和弦 + 左手伴奏音符
    const diatonicChords = getDiatonicChords(key);
    let globalBeat = 0;
    const melodyEvents = [];
    const accompanimentEvents = [];
    const structuredMeasures = [];

    measures.forEach((mNotes, mIdx) => {
      const measureStartBeat = globalBeat;
      let explicitChord = null;
      let beatCursor = 0;

      const enrichedNotes = mNotes.map((ev) => {
        if (ev.chord && !explicitChord) {
          explicitChord = parseChordSymbol(ev.chord);
        }
        const item = {
          id: melodyEvents.length,
          measureIndex: mIdx,
          type: ev.type,
          midi: ev.midi,
          degree: ev.degree,
          octave: ev.octave,
          accidental: ev.accidental,
          duration: ev.duration,
          startBeat: measureStartBeat + beatCursor,
          chordSymbol: ev.chord || null,
          lyric: ev.lyric || ''
        };
        beatCursor += ev.duration;
        melodyEvents.push(item);
        return item;
      });

      const actualMeasureBeats = Math.max(beatCursor, 0.5);
      const chordObj = explicitChord || inferMeasureChord(enrichedNotes, diatonicChords, mIdx === 0, mIdx === measures.length - 1);
      const leftEvents = buildLeftHandMeasure(chordObj, measureStartBeat, actualMeasureBeats, style);

      leftEvents.forEach((le) => accompanimentEvents.push(le));

      structuredMeasures.push({
        index: mIdx,
        startBeat: measureStartBeat,
        beats: actualMeasureBeats,
        chord: chordObj,
        melody: enrichedNotes,
        leftHand: leftEvents
      });

      globalBeat += actualMeasureBeats;
    });

    const totalBeats = globalBeat;
    const totalSeconds = (totalBeats * 60) / bpm;

    return {
      title,
      key,
      keyConfig: keyCfg,
      timeSig,
      beatsPerMeasure,
      bpm,
      style,
      rawText,
      measures: structuredMeasures,
      melodyEvents,
      accompanimentEvents,
      totalBeats,
      totalSeconds
    };
  }

  global.JianpuParser = {
    KEY_CONFIG,
    splitPlaylist,
    parseSong
  };
})(window);
