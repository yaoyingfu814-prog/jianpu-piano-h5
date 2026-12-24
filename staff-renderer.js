/**
 * 高精度 SVG 五线谱渲染器（支持钢琴双手大谱表 & 单行旋律谱 + 和弦 + 中文歌词 + 高清 PNG 长图导出）
 */
(function (global) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  // 半音到五线谱音级 (C=0, D=1, E=2, F=3, G=4, A=5, B=6) 及临时升降号映射
  const PC_MAP_SHARP = [
    { step: 0, acc: 0 }, // C
    { step: 0, acc: 1 }, // C#
    { step: 1, acc: 0 }, // D
    { step: 1, acc: 1 }, // D#
    { step: 2, acc: 0 }, // E
    { step: 3, acc: 0 }, // F
    { step: 3, acc: 1 }, // F#
    { step: 4, acc: 0 }, // G
    { step: 4, acc: 1 }, // G#
    { step: 5, acc: 0 }, // A
    { step: 5, acc: 1 }, // A#
    { step: 6, acc: 0 }  // B
  ];

  const PC_MAP_FLAT = [
    { step: 0, acc: 0  }, // C
    { step: 1, acc: -1 }, // Db
    { step: 1, acc: 0  }, // D
    { step: 2, acc: -1 }, // Eb
    { step: 2, acc: 0  }, // E
    { step: 3, acc: 0  }, // F
    { step: 4, acc: -1 }, // Gb
    { step: 4, acc: 0  }, // G
    { step: 5, acc: -1 }, // Ab
    { step: 5, acc: 0  }, // A
    { step: 6, acc: -1 }, // Bb
    { step: 6, acc: 0  }  // B
  ];

  // 高音谱表升号/降号顺序对应的 diatonic position (C4=28)
  // 升号顺序: F5(38), C5(35), G5(39), D5(36), A4(33), E5(37)
  const TREBLE_SHARP_POS = [38, 35, 39, 36, 33, 37];
  // 降号顺序: B4(34), E5(37), A4(33), D5(36), G4(32), C5(35)
  const TREBLE_FLAT_POS  = [34, 37, 33, 36, 32, 35];

  // 低音谱表升/降号顺序 (低两个八度-14? 实际低音谱表 F3=24, C3=21...)
  const BASS_SHARP_POS = [24, 21, 25, 22, 19, 23];
  const BASS_FLAT_POS  = [20, 23, 19, 22, 18, 21];

  // 调号中已经被默认升降的音级（用于避免重复画临时升降号）
  const SHARP_ORDER_STEPS = [3, 0, 4, 1, 5, 2]; // F C G D A E
  const FLAT_ORDER_STEPS  = [6, 2, 5, 1, 4, 0]; // B E A D G C

  function el(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => node.setAttribute(k, String(attrs[k])));
    }
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /**
   * 将 MIDI 转为绝对自然音级 (C4 = 4*7 + 0 = 28) 及需要显示的临时升降号
   */
  function midiToStaffPosition(midi, keyConfig) {
    const octave = Math.floor(midi / 12) - 1; // MIDI 60 -> octave 4
    const pc = ((midi % 12) + 12) % 12;
    const map = keyConfig.preferFlat ? PC_MAP_FLAT : PC_MAP_SHARP;
    const info = map[pc];
    const diatonicPos = octave * 7 + info.step;

    // 计算当前调号下该音级原本的升降状态
    let keyAcc = 0;
    const fifths = keyConfig.fifths || 0;
    if (fifths > 0 && SHARP_ORDER_STEPS.slice(0, fifths).includes(info.step)) keyAcc = 1;
    if (fifths < 0 && FLAT_ORDER_STEPS.slice(0, -fifths).includes(info.step)) keyAcc = -1;

    let displayAcc = null;
    if (info.acc !== keyAcc) {
      if (info.acc === 1) displayAcc = '♯';
      else if (info.acc === -1) displayAcc = '♭';
      else displayAcc = '♮';
    }

    return { diatonicPos, displayAcc };
  }

  /**
   * 计算给定自然音级在五线谱上的 Y 坐标
   * 高音谱表底线 E4 = 30，低音谱表底线 G2 = 18
   */
  function posToY(diatonicPos, bottomLinePos, bottomLineY, lineGap) {
    const stepsAboveBottom = diatonicPos - bottomLinePos;
    return bottomLineY - stepsAboveBottom * (lineGap / 2);
  }

  /**
   * 绘制五条水平谱线
   */
  function drawFiveLines(parent, x1, x2, topY, lineGap) {
    for (let i = 0; i < 5; i++) {
      const y = topY + i * lineGap;
      parent.appendChild(el('line', {
        x1, y1: y, x2, y2: y,
        stroke: '#3a3530',
        'stroke-width': 1
      }));
    }
  }

  /**
   * 绘制高音谱号 / 低音谱号（高清晰度字体+兜底位置）
   */
  function drawClef(parent, type, x, topY, lineGap) {
    if (type === 'treble') {
      parent.appendChild(el('text', {
        x: x + 2,
        y: topY + lineGap * 3.75,
        'font-size': lineGap * 5.2,
        'font-family': '"Bravura", "Petaluma", "Segoe UI Symbol", "Apple Symbols", serif',
        fill: '#1e1b18'
      }, '𝄞'));
    } else {
      parent.appendChild(el('text', {
        x: x + 3,
        y: topY + lineGap * 3.45,
        'font-size': lineGap * 3.8,
        'font-family': '"Bravura", "Petaluma", "Segoe UI Symbol", "Apple Symbols", serif',
        fill: '#1e1b18'
      }, '𝄢'));
    }
  }

  /**
   * 绘制调号升降号
   */
  function drawKeySignature(parent, fifths, clef, startX, bottomLineY, lineGap) {
    if (!fifths) return 0;
    const isSharp = fifths > 0;
    const count = Math.abs(fifths);
    const bottomPos = clef === 'treble' ? 30 : 18;
    const posList = clef === 'treble'
      ? (isSharp ? TREBLE_SHARP_POS : TREBLE_FLAT_POS)
      : (isSharp ? BASS_SHARP_POS : BASS_FLAT_POS);
    const symbol = isSharp ? '♯' : '♭';

    for (let i = 0; i < count; i++) {
      const y = posToY(posList[i], bottomPos, bottomLineY, lineGap);
      parent.appendChild(el('text', {
        x: startX + i * 8.5,
        y: y + 4.5,
        'font-size': 13.5,
        'font-weight': '600',
        fill: '#1e1b18'
      }, symbol));
    }
    return count * 8.5 + 4;
  }

  /**
   * 绘制拍号
   */
  function drawTimeSignature(parent, timeSig, x, topY, lineGap) {
    const [num, den] = (timeSig || '4/4').split('/');
    parent.appendChild(el('text', {
      x,
      y: topY + lineGap * 1.85,
      'font-size': 15.5,
      'font-weight': '700',
      'font-family': 'Georgia, serif',
      fill: '#1e1b18'
    }, num));
    parent.appendChild(el('text', {
      x,
      y: topY + lineGap * 3.85,
      'font-size': 15.5,
      'font-weight': '700',
      'font-family': 'Georgia, serif',
      fill: '#1e1b18'
    }, den));
  }

  /**
   * 绘制加线（Ledger Lines）
   */
  function drawLedgerLines(parent, diatonicPos, bottomLinePos, bottomLineY, lineGap, cx) {
    const topLinePos = bottomLinePos + 8;
    if (diatonicPos < bottomLinePos - 1) {
      for (let p = bottomLinePos - 2; p >= diatonicPos; p -= 2) {
        const y = posToY(p, bottomLinePos, bottomLineY, lineGap);
        parent.appendChild(el('line', {
          x1: cx - 8.5, y1: y, x2: cx + 8.5, y2: y,
          stroke: '#3a3530', 'stroke-width': 1
        }));
      }
    } else if (diatonicPos > topLinePos + 1) {
      for (let p = topLinePos + 2; p <= diatonicPos; p += 2) {
        const y = posToY(p, bottomLinePos, bottomLineY, lineGap);
        parent.appendChild(el('line', {
          x1: cx - 8.5, y1: y, x2: cx + 8.5, y2: y,
          stroke: '#3a3530', 'stroke-width': 1
        }));
      }
    }
  }

  /**
   * 绘制单个音符或和弦音柱（支持全/二分/四分/八分/十六分 + 附点 + 符尾）
   */
  function drawNoteOrChord(parent, midiList, duration, cx, bottomLinePos, bottomLineY, lineGap, keyConfig, opts) {
    const o = opts || {};
    const isHollow = duration >= 1.95; // 二分、全音符空心
    const hasStem = duration < 3.8;    // 全音符无符干
    const isEighth = duration <= 0.6;
    const isSixteenth = duration <= 0.3;
    const isDotted = Math.abs(duration - 1.5) < 0.08 || Math.abs(duration - 3.0) < 0.08 || Math.abs(duration - 0.75) < 0.08;

    const positions = midiList.map((m) => midiToStaffPosition(m, keyConfig));
    const ys = positions.map((p) => posToY(p.diatonicPos, bottomLinePos, bottomLineY, lineGap));
    const midLineY = bottomLineY - lineGap * 2;
    const avgY = ys.reduce((a, b) => a + b, 0) / ys.length;
    const stemUp = o.forceStemUp !== undefined ? o.forceStemUp : avgY >= midLineY;

    const group = el('g', {
      class: o.noteId !== undefined ? 'note-group' : 'accomp-note-group',
      'data-note-id': o.noteId !== undefined ? o.noteId : ''
    });

    positions.forEach((p, idx) => {
      const cy = ys[idx];
      drawLedgerLines(group, p.diatonicPos, bottomLinePos, bottomLineY, lineGap, cx);

      if (p.displayAcc) {
        group.appendChild(el('text', {
          x: cx - 13.5,
          y: cy + 4,
          'font-size': 12.5,
          fill: '#1e1b18'
        }, p.displayAcc));
      }

      // 符头椭圆（略微倾斜更具印刷感）
      group.appendChild(el('ellipse', {
        cx, cy,
        rx: 5.2, ry: 3.8,
        transform: `rotate(-18 ${cx} ${cy})`,
        fill: isHollow ? '#ffffff' : (o.color || '#1e1b18'),
        stroke: o.color || '#1e1b18',
        'stroke-width': isHollow ? 1.7 : 1
      }));

      if (isDotted) {
        group.appendChild(el('circle', {
          cx: cx + 9,
          cy: cy - 1,
          r: 1.7,
          fill: o.color || '#1e1b18'
        }));
      }
    });

    if (hasStem) {
      const topNoteY = Math.min(...ys);
      const botNoteY = Math.max(...ys);
      const stemX = stemUp ? cx + 4.8 : cx - 4.8;
      const stemStartY = stemUp ? botNoteY : topNoteY;
      const stemEndY = stemUp ? topNoteY - 26 : botNoteY + 26;

      group.appendChild(el('line', {
        x1: stemX, y1: stemStartY,
        x2: stemX, y2: stemEndY,
        stroke: o.color || '#1e1b18',
        'stroke-width': 1.3
      }));

      // 符尾
      if (isEighth) {
        const dir = stemUp ? 1 : -1;
        const flagPath = stemUp
          ? `M ${stemX} ${stemEndY} C ${stemX + 8} ${stemEndY + 5}, ${stemX + 8} ${stemEndY + 13}, ${stemX + 2} ${stemEndY + 17}`
          : `M ${stemX} ${stemEndY} C ${stemX + 8} ${stemEndY - 5}, ${stemX + 8} ${stemEndY - 13}, ${stemX + 2} ${stemEndY - 17}`;
        group.appendChild(el('path', {
          d: flagPath,
          fill: 'none',
          stroke: o.color || '#1e1b18',
          'stroke-width': 1.6,
          'stroke-linecap': 'round'
        }));

        if (isSixteenth) {
          const offset = dir * 5.5;
          const flagPath2 = stemUp
            ? `M ${stemX} ${stemEndY + offset} C ${stemX + 8} ${stemEndY + offset + 5}, ${stemX + 8} ${stemEndY + offset + 12}, ${stemX + 2} ${stemEndY + offset + 15}`
            : `M ${stemX} ${stemEndY + offset} C ${stemX + 8} ${stemEndY + offset - 5}, ${stemX + 8} ${stemEndY + offset - 12}, ${stemX + 2} ${stemEndY + offset - 15}`;
          group.appendChild(el('path', {
            d: flagPath2,
            fill: 'none',
            stroke: o.color || '#1e1b18',
            'stroke-width': 1.5,
            'stroke-linecap': 'round'
          }));
        }
      }
    }

    // 歌词
    if (o.lyric) {
      group.appendChild(el('text', {
        x: cx,
        y: o.lyricY,
        'text-anchor': 'middle',
        'font-size': 12,
        class: 'lyric-text',
        fill: '#2b2621',
        'font-family': '"PingFang SC", "Microsoft YaHei", sans-serif'
      }, o.lyric));
    }

    // 初学者识谱对照标注（简谱数字 / 唱名 DoReMi / 音名 C4）
    if (o.helperLabel) {
      group.appendChild(el('text', {
        x: cx,
        y: o.helperY,
        'text-anchor': 'middle',
        'font-size': 10.5,
        'font-weight': '700',
        class: 'note-helper-label',
        fill: '#3f6ea6',
        'font-family': 'Arial, "PingFang SC", sans-serif'
      }, o.helperLabel));
    }

    parent.appendChild(group);
  }

  const SOLFEGE_NAMES = ['', 'Do', 'Re', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
  const PITCH_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const PITCH_NAMES_FLAT  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

  function formatHelperLabel(ev, mode, keyConfig) {
    if (!mode || mode === 'none' || ev.type !== 'note') return '';
    if (mode === 'jianpu') {
      const acc = ev.accidental === 1 ? '#' : (ev.accidental === -1 ? 'b' : '');
      const oct = ev.octave > 0 ? "'".repeat(ev.octave) : (ev.octave < 0 ? ','.repeat(-ev.octave) : '');
      return `${acc}${ev.degree}${oct}`;
    }
    if (mode === 'solfege') {
      return SOLFEGE_NAMES[ev.degree] || '';
    }
    if (mode === 'pitch') {
      const oct = Math.floor(ev.midi / 12) - 1;
      const pc = ((ev.midi % 12) + 12) % 12;
      const names = keyConfig && keyConfig.preferFlat ? PITCH_NAMES_FLAT : PITCH_NAMES_SHARP;
      return `${names[pc]}${oct}`;
    }
    return '';
  }

  /**
   * 绘制休止符
   */
  function drawRest(parent, duration, cx, topY, lineGap) {
    const midY = topY + lineGap * 2;
    if (duration >= 2) {
      // 二分/全休止符小矩形
      parent.appendChild(el('rect', {
        x: cx - 5,
        y: duration >= 3.8 ? topY + lineGap : topY + lineGap * 1.5,
        width: 10,
        height: 4.5,
        fill: '#1e1b18'
      }));
    } else {
      const sym = duration <= 0.6 ? '𝄾' : '𝄽';
      parent.appendChild(el('text', {
        x: cx,
        y: midY + 7,
        'text-anchor': 'middle',
        'font-size': 20,
        fill: '#3a3530'
      }, sym));
    }
  }

  /**
   * 主渲染方法：生成完整五线谱 SVG 元素
   */
  function renderStaffSVG(song, options) {
    const opts = options || {};
    const mode = opts.mode || 'grand'; // 'grand' | 'melody'
    const noteLabelMode = opts.noteLabelMode || 'jianpu'; // 'jianpu' | 'solfege' | 'pitch' | 'none'
    const measuresPerRow = opts.measuresPerRow || 2;
    const width = opts.width || (measuresPerRow >= 4 ? 860 : 520);
    const marginX = 24;
    const lineGap = 9;
    const staffHeight = lineGap * 4; // 36px
    const bassOffset = 104;          // 大谱表高低音间距（为对照标注、歌词与低音上加线留足空间）
    const rowHeight = mode === 'grand' ? 206 : 124;
    const headerHeight = 68;

    const measures = song.measures || [];
    const totalRows = Math.max(1, Math.ceil(measures.length / measuresPerRow));
    const totalHeight = headerHeight + totalRows * rowHeight + 28;

    const svg = el('svg', {
      xmlns: SVG_NS,
      viewBox: `0 0 ${width} ${totalHeight}`,
      width,
      height: totalHeight
    });

    // 纯白微暖底纸（导出 PNG 清晰）
    svg.appendChild(el('rect', {
      x: 0, y: 0, width, height: totalHeight,
      fill: '#ffffff'
    }));

    // 乐谱标题与元信息
    svg.appendChild(el('text', {
      x: width / 2,
      y: 30,
      'text-anchor': 'middle',
      'font-size': 20,
      'font-weight': '700',
      fill: '#1e1b18',
      'font-family': '"PingFang SC", "Microsoft YaHei", serif'
    }, song.title || '未命名曲目'));

    const metaText = `1 = ${song.key}    ${song.timeSig}    ♩ = ${song.bpm}    ${mode === 'grand' ? '钢琴双手伴奏谱' : '旋律五线谱'}`;
    svg.appendChild(el('text', {
      x: width / 2,
      y: 50,
      'text-anchor': 'middle',
      'font-size': 11.5,
      fill: '#756b60'
    }, metaText));

    if (measures.length === 0) {
      svg.appendChild(el('text', {
        x: width / 2, y: 120,
        'text-anchor': 'middle', 'font-size': 14, fill: '#998f84'
      }, '请输入或拍照识别简谱，五线谱将在此实时生成'));
      return svg;
    }

    const fifths = (song.keyConfig && song.keyConfig.fifths) || 0;
    const keySigWidth = Math.abs(fifths) * 8.5 + (fifths ? 6 : 0);

    for (let row = 0; row < totalRows; row++) {
      const rowMeasures = measures.slice(row * measuresPerRow, (row + 1) * measuresPerRow);
      const trebleTopY = headerHeight + row * rowHeight + 28;
      const trebleBottomY = trebleTopY + staffHeight;
      const bassTopY = trebleTopY + bassOffset;
      const bassBottomY = bassTopY + staffHeight;
      const helperY = trebleBottomY + 24;
      const lyricY = noteLabelMode === 'none' ? trebleBottomY + 26 : trebleBottomY + 40;

      const xStart = marginX;
      const xEnd = width - marginX;

      // 左侧连谱竖线
      svg.appendChild(el('line', {
        x1: xStart, y1: trebleTopY,
        x2: xStart, y2: mode === 'grand' ? bassBottomY : trebleBottomY,
        stroke: '#1e1b18', 'stroke-width': 1.6
      }));

      // 钢琴大谱表左侧大括号装饰
      if (mode === 'grand') {
        const midY = (trebleTopY + bassBottomY) / 2;
        svg.appendChild(el('path', {
          d: `M ${xStart - 2} ${trebleTopY} C ${xStart - 11} ${trebleTopY + 14}, ${xStart - 3} ${midY - 8}, ${xStart - 11} ${midY} C ${xStart - 3} ${midY + 8}, ${xStart - 11} ${bassBottomY - 14}, ${xStart - 2} ${bassBottomY}`,
          fill: 'none',
          stroke: '#1e1b18',
          'stroke-width': 1.7
        }));
      }

      // 绘制五线与谱号
      drawFiveLines(svg, xStart, xEnd, trebleTopY, lineGap);
      drawClef(svg, 'treble', xStart + 3, trebleTopY, lineGap);

      if (mode === 'grand') {
        drawFiveLines(svg, xStart, xEnd, bassTopY, lineGap);
        drawClef(svg, 'bass', xStart + 3, bassTopY, lineGap);
      }

      let cursorX = xStart + 32;
      // 调号
      const ksW = drawKeySignature(svg, fifths, 'treble', cursorX, trebleBottomY, lineGap);
      if (mode === 'grand') {
        drawKeySignature(svg, fifths, 'bass', cursorX, bassBottomY, lineGap);
      }
      cursorX += ksW;

      // 仅第一行画拍号
      if (row === 0) {
        drawTimeSignature(svg, song.timeSig, cursorX + 2, trebleTopY, lineGap);
        if (mode === 'grand') {
          drawTimeSignature(svg, song.timeSig, cursorX + 2, bassTopY, lineGap);
        }
        cursorX += 20;
      }

      const contentWidth = xEnd - cursorX;
      const measureWidth = contentWidth / rowMeasures.length;

      rowMeasures.forEach((m, idxInRow) => {
        const mX = cursorX + idxInRow * measureWidth;
        const mEndX = mX + measureWidth;
        const innerLeft = mX + 14;
        const innerWidth = Math.max(24, measureWidth - 24);
        const totalBeats = Math.max(m.beats, 0.5);

        // 小节上方和弦标记
        if (m.chord && m.chord.symbol) {
          svg.appendChild(el('text', {
            x: innerLeft - 2,
            y: trebleTopY - 9,
            'font-size': 12,
            'font-weight': '700',
            fill: '#b8762c',
            'font-family': 'Arial, sans-serif'
          }, m.chord.symbol));
        }

        // 右手旋律音符
        m.melody.forEach((ev) => {
          const relBeat = ev.startBeat - m.startBeat;
          const cx = innerLeft + (relBeat / totalBeats) * innerWidth;
          if (ev.type === 'rest') {
            drawRest(svg, ev.duration, cx, trebleTopY, lineGap);
          } else {
            drawNoteOrChord(
              svg,
              [ev.midi],
              ev.duration,
              cx,
              30, // E4
              trebleBottomY,
              lineGap,
              song.keyConfig,
              {
                noteId: ev.id,
                lyric: ev.lyric,
                lyricY,
                helperLabel: formatHelperLabel(ev, noteLabelMode, song.keyConfig),
                helperY
              }
            );
          }
        });

        // 左手钢琴伴奏音符（大谱表模式）
        if (mode === 'grand' && m.leftHand) {
          m.leftHand.forEach((le) => {
            const relBeat = le.startBeat - m.startBeat;
            const cx = innerLeft + (relBeat / totalBeats) * innerWidth;
            drawNoteOrChord(
              svg,
              le.midiNotes,
              le.duration,
              cx,
              18, // G2
              bassBottomY,
              lineGap,
              song.keyConfig,
              { color: '#4d463e' }
            );
          });
        }

        // 小节线（末小节画终止双竖线）
        const isLastMeasure = m.index === measures.length - 1;
        const lineBottom = mode === 'grand' ? bassBottomY : trebleBottomY;
        if (isLastMeasure) {
          svg.appendChild(el('line', {
            x1: mEndX - 4, y1: trebleTopY, x2: mEndX - 4, y2: lineBottom,
            stroke: '#1e1b18', 'stroke-width': 1
          }));
          svg.appendChild(el('line', {
            x1: mEndX, y1: trebleTopY, x2: mEndX, y2: lineBottom,
            stroke: '#1e1b18', 'stroke-width': 2.6
          }));
        } else {
          svg.appendChild(el('line', {
            x1: mEndX, y1: trebleTopY, x2: mEndX, y2: lineBottom,
            stroke: '#4a433b', 'stroke-width': 1
          }));
        }
      });
    }

    // 页脚水印
    svg.appendChild(el('text', {
      x: width / 2,
      y: totalHeight - 10,
      'text-anchor': 'middle',
      'font-size': 10,
      fill: '#a69c90'
    }, '由「琴语伴奏」自动生成'));

    return svg;
  }

  /**
   * 将五线谱 SVG 渲染为高清 PNG DataURL（供微信端长按保存）
   */
  function exportSongToPngDataUrl(song, mode, noteLabelMode) {
    return new Promise((resolve, reject) => {
      try {
        // 导出图采用宽版每行 4 小节，阅读与打印体验最佳
        const exportSvg = renderStaffSVG(song, {
          mode: mode || 'grand',
          noteLabelMode: noteLabelMode || 'jianpu',
          measuresPerRow: 4,
          width: 920
        });
        const svgStr = new XMLSerializer().serializeToString(exportSvg);
        const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(svgBlob);

        const img = new Image();
        img.onload = function () {
          const scale = 2; // 2x 高清视网膜分辨率
          const canvas = document.createElement('canvas');
          canvas.width = exportSvg.getAttribute('width') * scale;
          canvas.height = exportSvg.getAttribute('height') * scale;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.scale(scale, scale);
          ctx.drawImage(img, 0, 0);
          URL.revokeObjectURL(url);
          resolve(canvas.toDataURL('image/png'));
        };
        img.onerror = function (err) {
          URL.revokeObjectURL(url);
          reject(err);
        };
        img.src = url;
      } catch (e) {
        reject(e);
      }
    });
  }

  global.StaffRenderer = {
    renderStaffSVG,
    exportSongToPngDataUrl
  };
})(window);
