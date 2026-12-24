/**
 * 琴语伴奏（初学者版）· 4大板块 + 小熊/捣蛋小狗成长体系 主控制器
 */
(function () {
  'use strict';

  const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
  const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
  const PC_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  const TAB_SUBTITLES = {
    practice: '🎵 练琴房 · 简谱对照五线谱与同步亮灯伴奏',
    compose:  '✏️ 录谱本 · 点选数字小键盘与歌单编辑',
    pet:      '🐻 小熊屋 · 初学者练琴成长与信箱互动',
    labs:     '🧪 实验舱 · 待开发功能开放试体验'
  };

  const state = {
    activeTab: 'practice',
    playlist: [],
    currentIndex: 0,
    currentSong: null,
    style: 'pop',
    staffMode: 'grand',
    noteLabelMode: 'jianpu',
    backingOnly: false,
    countIn: true,
    metronome: false,
    playbackRate: 1,
    activeNoteId: -1,
    playElapsedSec: 0
  };

  const player = new window.PianoEngine.PianoPlayer();
  const pet = new window.PetSystem.PetManager();
  const pianoKeyEls = new Map();

  const $ = (id) => document.getElementById(id);
  const els = {
    appShell: document.querySelector('.app-shell'),
    topbarSubtitle: $('topbarSubtitle'),
    btnPetMiniPill: $('btnPetMiniPill'),
    miniPetEmoji: $('miniPetEmoji'),
    miniPetLabel: $('miniPetLabel'),
    tabPetIcon: $('tabPetIcon'),
    tabPetDot: $('tabPetDot'),

    // 练琴房
    songCount: $('songCount'),
    playlistChips: $('playlistChips'),
    composePlaylistChips: $('composePlaylistChips'),
    btnGoCompose: $('btnGoCompose'),
    practicePrankBanner: $('practicePrankBanner'),
    practicePrankText: $('practicePrankText'),
    btnGoCleanPrank: $('btnGoCleanPrank'),
    pianoPawOverlay: $('pianoPawOverlay'),
    noteLabelChips: $('noteLabelChips'),
    staffSubtitle: $('staffSubtitle'),
    modeGrand: $('modeGrand'),
    modeMelody: $('modeMelody'),
    staffSvgContainer: $('staffSvgContainer'),
    btnSaveStaffPng: $('btnSaveStaffPng'),
    btnPrintPdf: $('btnPrintPdf'),
    pianoKeyboard: $('pianoKeyboard'),
    toggleBackingOnly: $('toggleBackingOnly'),
    toggleCountIn: $('toggleCountIn'),
    toggleMetronome: $('toggleMetronome'),
    speedGroup: $('speedGroup'),
    styleGrid: $('styleGrid'),

    // 录谱本
    btnAddSong: $('btnAddSong'),
    selectKey: $('selectKey'),
    selectTime: $('selectTime'),
    rangeBpm: $('rangeBpm'),
    bpmVal: $('bpmVal'),
    jianpuInput: $('jianpuInput'),
    btnClearEditor: $('btnClearEditor'),
    parseSummary: $('parseSummary'),
    btnParseApply: $('btnParseApply'),

    // 小熊屋
    petStageCard: $('petStageCard'),
    petTitle: $('petTitle'),
    petStatusSub: $('petStatusSub'),
    petHoney: $('petHoney'),
    petStreak: $('petStreak'),
    petIllustration: $('petIllustration'),
    petSpeech: $('petSpeech'),
    bearProgressBox: $('bearProgressBox'),
    petLevelBadge: $('petLevelBadge'),
    petExpText: $('petExpText'),
    petExpFill: $('petExpFill'),
    petAccessoryText: $('petAccessoryText'),
    btnFeedBear: $('btnFeedBear'),
    dogReturnBox: $('dogReturnBox'),
    petReturnText: $('petReturnText'),
    petReturnFill: $('petReturnFill'),
    btnGoPracticeForBear: $('btnGoPracticeForBear'),
    dogPrankCard: $('dogPrankCard'),
    dogPrankTitle: $('dogPrankTitle'),
    dogPrankDesc: $('dogPrankDesc'),
    btnCleanPrank: $('btnCleanPrank'),
    unreadBadge: $('unreadBadge'),
    mailboxList: $('mailboxList'),
    dailyTaskList: $('dailyTaskList'),
    btnSimSkipDay: $('btnSimSkipDay'),
    btnSimLetter: $('btnSimLetter'),
    btnSimPrank: $('btnSimPrank'),
    petLogList: $('petLogList'),

    // 实验舱
    cameraInput: $('cameraInput'),
    albumInput: $('albumInput'),
    ocrStatusBox: $('ocrStatusBox'),
    ocrThumb: $('ocrThumb'),
    ocrStatusText: $('ocrStatusText'),
    ocrBarFill: $('ocrBarFill'),
    btnExportWav: $('btnExportWav'),
    btnExportMidi: $('btnExportMidi'),
    btnAiConfig: $('btnAiConfig'),
    aiStatusDot: $('aiStatusDot'),

    // 播放器
    playerProgressFill: $('playerProgressFill'),
    playerNowTitle: $('playerNowTitle'),
    playerTimeText: $('playerTimeText'),
    btnStop: $('btnStop'),
    btnPlayPause: $('btnPlayPause'),

    // 弹窗
    modalLetter: $('modalLetter'),
    letterPlace: $('letterPlace'),
    letterDate: $('letterDate'),
    letterSubject: $('letterSubject'),
    letterContent: $('letterContent'),
    letterSticker: $('letterSticker'),
    btnLetterGoPractice: $('btnLetterGoPractice'),
    modalImage: $('modalImage'),
    exportedStaffImg: $('exportedStaffImg'),
    btnDownloadPngDirect: $('btnDownloadPngDirect'),
    modalAiConfig: $('modalAiConfig'),
    aiBaseUrl: $('aiBaseUrl'),
    aiModel: $('aiModel'),
    aiApiKey: $('aiApiKey'),
    btnSaveAiConfig: $('btnSaveAiConfig'),
    btnClearAiConfig: $('btnClearAiConfig'),
    btnSyntaxHelp: $('btnSyntaxHelp'),
    modalSyntax: $('modalSyntax'),
    toast: $('toast')
  };

  let toastTimer = null;
  function showToast(msg, duration) {
    if (!msg) return;
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.add('hidden');
    }, duration || 2600);
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  /**
   * 切换底部 4 大功能板块
   */
  function switchTab(tabName) {
    state.activeTab = tabName;
    els.appShell.dataset.activeTab = tabName;
    els.topbarSubtitle.textContent = TAB_SUBTITLES[tabName] || '';

    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const isAct = btn.dataset.tab === tabName;
      btn.classList.toggle('active', isAct);
      btn.setAttribute('aria-selected', String(isAct));
    });

    if (tabName === 'practice') {
      renderStaff();
    } else if (tabName === 'pet') {
      renderPetHouse();
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /**
   * 绘本风矢量 SVG：可爱小熊（随等级戴装扮，未练琴露委屈表情）与 捣蛋小狗
   */
  function buildPetSvg(st, levelInfo) {
    if (st.petType === 'dog') {
      const hasPrank = Boolean(st.activePrank);
      return `<svg viewBox="0 0 140 120" fill="none">
        ${hasPrank ? '<text x="14" y="28" font-size="16">🐾</text><text x="108" y="30" font-size="15">💢</text>' : '<text x="108" y="28" font-size="15">🦴</text>'}
        <!-- 耷拉耳朵 -->
        <ellipse cx="38" cy="48" rx="14" ry="24" transform="rotate(20 38 48)" fill="#B57B45"/>
        <ellipse cx="102" cy="48" rx="14" ry="24" transform="rotate(-20 102 48)" fill="#B57B45"/>
        <!-- 身体 -->
        <ellipse cx="70" cy="96" rx="30" ry="20" fill="#E3B178"/>
        <ellipse cx="70" cy="98" rx="16" ry="13" fill="#FFF7EB"/>
        <!-- 脑袋 -->
        <ellipse cx="70" cy="56" rx="34" ry="30" fill="#E3B178"/>
        <ellipse cx="70" cy="64" rx="22" ry="17" fill="#FFF7EB"/>
        <!-- 眼睛（调皮亮晶晶） -->
        <circle cx="57" cy="50" r="4.5" fill="#231D18"/>
        <circle cx="58.5" cy="48.5" r="1.4" fill="#FFF"/>
        <circle cx="83" cy="50" r="4.5" fill="#231D18"/>
        <circle cx="84.5" cy="48.5" r="1.4" fill="#FFF"/>
        <!-- 鼻子与吐出的粉红小舌头 -->
        <ellipse cx="70" cy="59" rx="5.5" ry="4" fill="#231D18"/>
        <path d="M63 66 Q70 71 77 66" stroke="#231D18" stroke-width="2" stroke-linecap="round"/>
        <path d="M66 68 Q70 79 74 68 Z" fill="#F07B8B"/>
        <!-- 蓝色小项圈 -->
        <rect x="49" y="81" width="42" height="7" rx="3.5" fill="#3F6EA6"/>
        <circle cx="70" cy="88" r="4" fill="#F2C14E"/>
      </svg>`;
    }

    const lv = levelInfo.cur.level;
    const isSad = st.missedDays >= 1;
    return `<svg viewBox="0 0 140 120" fill="none">
      <!-- 圆圆熊耳朵 -->
      <circle cx="42" cy="34" r="14" fill="#A66D3B"/>
      <circle cx="42" cy="34" r="8" fill="#E4BC93"/>
      <circle cx="98" cy="34" r="14" fill="#A66D3B"/>
      <circle cx="98" cy="34" r="8" fill="#E4BC93"/>
      <!-- 身体 -->
      <ellipse cx="70" cy="96" rx="31" ry="21" fill="#A66D3B"/>
      <ellipse cx="70" cy="99" rx="18" ry="13" fill="#E9C7A1"/>
      <!-- 脑袋 -->
      <ellipse cx="70" cy="58" rx="34" ry="30" fill="#B87E49"/>
      <!-- 奶油口鼻区 -->
      <ellipse cx="70" cy="66" rx="16" ry="12" fill="#F8E7D2"/>
      <!-- 腮红 -->
      <ellipse cx="47" cy="64" rx="5.5" ry="3.2" fill="#F29B9B" opacity="0.55"/>
      <ellipse cx="93" cy="64" rx="5.5" ry="3.2" fill="#F29B9B" opacity="0.55"/>
      <!-- 眼睛与表情 -->
      <circle cx="57" cy="53" r="4.2" fill="#231D18"/>
      <circle cx="58.5" cy="51.6" r="1.4" fill="#FFF"/>
      <circle cx="83" cy="53" r="4.2" fill="#231D18"/>
      <circle cx="84.5" cy="51.6" r="1.4" fill="#FFF"/>
      ${isSad
        ? '<path d="M51 45 L61 48" stroke="#4E3420" stroke-width="2" stroke-linecap="round"/><path d="M89 45 L79 48" stroke="#4E3420" stroke-width="2" stroke-linecap="round"/><path d="M64 71 Q70 67 76 71" stroke="#3D291A" stroke-width="2" stroke-linecap="round"/>'
        : '<path d="M64 67 Q70 73 76 67" stroke="#3D291A" stroke-width="2" stroke-linecap="round"/>'}
      <ellipse cx="70" cy="61" rx="5" ry="3.6" fill="#3D291A"/>
      <!-- 等级装扮 -->
      ${lv >= 2 ? '<path d="M61 84 L70 89 L79 84 L79 93 L70 89 L61 93 Z" fill="#D98B2B"/>' : ''}
      ${lv >= 3 ? '<rect x="46" y="81" width="48" height="8" rx="4" fill="#C95944"/><rect x="78" y="86" width="9" height="16" rx="3" fill="#C95944"/>' : ''}
      ${lv === 4 ? '<rect x="52" y="12" width="36" height="16" rx="4" fill="#26211D"/><rect x="44" y="25" width="52" height="5" rx="2.5" fill="#26211D"/><rect x="52" y="22" width="36" height="3" fill="#D98B2B"/>' : ''}
      ${lv >= 5 ? '<path d="M53 28 L56 12 L64 20 L70 9 L76 20 L84 12 L87 28 Z" fill="#F2BE42" stroke="#B8762C" stroke-width="1.5"/>' : ''}
    </svg>`;
  }

  /**
   * 渲染小熊屋完整界面 + 跨板块同步小红点与小狗踩脚印装饰
   */
  function renderPetHouse() {
    const st = pet.getState();
    const lvInfo = pet.getLevelInfo();
    const unread = pet.getUnreadLetterCount();
    const isDog = st.petType === 'dog';

    // 顶部迷你状态 & 底部 Tab 图标和小红点
    els.miniPetEmoji.textContent = isDog ? '🐶' : '🐻';
    els.miniPetLabel.textContent = isDog ? `回归${st.returnProgress}%` : `Lv.${lvInfo.cur.level}`;
    els.tabPetIcon.textContent = isDog ? '🐶' : '🐻';
    els.tabPetDot.classList.toggle('hidden', unread === 0 && !st.activePrank);

    // 练琴房跨板块视觉联动（仅视觉提示与梅花脚印，绝不改曲谱速度/设置）
    const showPaw = isDog && st.activePrank && st.activePrank.id === 'pawprints';
    els.pianoPawOverlay.classList.toggle('hidden', !showPaw);
    if (isDog && st.activePrank) {
      els.practicePrankBanner.classList.remove('hidden');
      els.practicePrankText.textContent = `🐶 ${st.activePrank.title}（纯视觉捣蛋，不影响曲谱设置）`;
    } else {
      els.practicePrankBanner.classList.add('hidden');
    }

    // 小熊屋主卡片
    els.petStageCard.classList.toggle('is-dog', isDog);
    els.petHoney.textContent = String(st.honey);
    els.petStreak.textContent = String(st.streakDays);
    els.petIllustration.innerHTML = buildPetSvg(st, lvInfo);

    if (isDog) {
      els.petTitle.textContent = '🐶 捣蛋小狗代班看家中';
      els.petStatusSub.textContent = '小熊离家旅行去了，积极练琴攒满诚意值就能唤它回家！';
      els.petSpeech.textContent = st.activePrank
        ? `「汪汪！我刚刚不小心${st.activePrank.title.replace(/^[^\s]+\s*/, '')}嘿嘿～」`
        : '「汪！主人快去练琴房弹一首，听说你认真练琴小熊就会回来哦！」';
      els.bearProgressBox.classList.add('hidden');
      els.dogReturnBox.classList.remove('hidden');
      els.petReturnText.textContent = `${st.returnProgress}%`;
      els.petReturnFill.style.width = `${st.returnProgress}%`;
    } else {
      els.petTitle.textContent = `🐻 ${lvInfo.cur.name}的琴房`;
      els.petStatusSub.textContent = st.missedDays > 0
        ? `已经 ${st.missedDays} 天没练琴啦，再偷懒小熊可能会离家出走哦！`
        : '坚持每天练琴，小熊就会升级解锁可爱装扮';
      els.petSpeech.textContent = st.missedDays > 0
        ? '「主人好久没弹琴了，我都有点想打包行李去散心了…」'
        : '「主人今天想弹哪一首呀？我在钢琴边给你打拍子！」';
      els.bearProgressBox.classList.remove('hidden');
      els.dogReturnBox.classList.add('hidden');
      els.petLevelBadge.textContent = `Lv.${lvInfo.cur.level} ${lvInfo.cur.name}`;
      els.petExpText.textContent = lvInfo.next
        ? `${st.exp} / ${lvInfo.next.minExp} 音符经验`
        : `${st.exp} 音符经验（已满级）`;
      els.petExpFill.style.width = `${lvInfo.pct}%`;
      els.petAccessoryText.textContent = lvInfo.cur.accessory;
    }

    // 小狗搞破坏卡片
    if (isDog && st.activePrank) {
      els.dogPrankCard.classList.remove('hidden');
      els.dogPrankTitle.textContent = st.activePrank.title;
      els.dogPrankDesc.textContent = st.activePrank.desc;
      els.btnCleanPrank.textContent = st.activePrank.actionText;
    } else {
      els.dogPrankCard.classList.add('hidden');
    }

    // 小熊信箱
    els.unreadBadge.textContent = String(unread);
    els.unreadBadge.classList.toggle('hidden', unread === 0);
    els.mailboxList.innerHTML = '';
    if (st.letters.length === 0) {
      els.mailboxList.innerHTML = '<div class="mail-empty">信箱暂时空空的～小熊正乖乖陪在你身边哦 🐻</div>';
    } else {
      st.letters.forEach((ltr) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mail-item' + (ltr.read ? '' : ' unread');
        btn.innerHTML = `
          <span class="mail-sticker">${escapeHtml(ltr.sticker)}</span>
          <span class="mail-info">
            <strong>${escapeHtml(ltr.title)}</strong>
            <small>📍 ${escapeHtml(ltr.place)} · ${escapeHtml(ltr.date)}</small>
          </span>
          ${ltr.read ? '' : '<span class="mail-pill">新来信</span>'}
        `;
        btn.addEventListener('click', () => openLetterModal(ltr.id));
        els.mailboxList.appendChild(btn);
      });
    }

    // 今日练琴任务清单
    els.dailyTaskList.innerHTML = '';
    window.PetSystem.DAILY_TASKS.forEach((t) => {
      const done = st.completedToday.includes(t.id);
      const row = document.createElement('div');
      row.className = 'task-row' + (done ? ' done' : '');
      const rewardTxt = isDog
        ? `回归诚意 +${t.returnGain}% · 经验 +${t.exp}`
        : `经验 +${t.exp} · 蜂蜜 +${t.honey}`;
      row.innerHTML = `
        <div class="task-main">
          <strong>${escapeHtml(t.title)}</strong>
          <small>${rewardTxt}</small>
        </div>
        <span class="task-status">${done ? '✓ 已完成' : '待完成'}</span>
      `;
      els.dailyTaskList.appendChild(row);
    });

    // 动态日志
    els.petLogList.innerHTML = st.eventLog.map((line) => `<div>• ${escapeHtml(line)}</div>`).join('');
  }

  function openLetterModal(letterId) {
    const ltr = pet.markLetterRead(letterId);
    if (!ltr) return;
    els.letterPlace.textContent = `📍 ${ltr.place}`;
    els.letterDate.textContent = ltr.date;
    els.letterSubject.textContent = ltr.title;
    els.letterContent.textContent = ltr.body;
    els.letterSticker.textContent = ltr.sticker;
    openModal('modalLetter');
  }

  function updateAiStatusDot() {
    const ok = window.OcrVision.hasValidConfig();
    els.aiStatusDot.classList.toggle('active', ok);
  }

  /**
   * 渲染 3 个八度可视化钢琴键盘 (C3=48 ~ B5=83)
   */
  function renderPianoKeyboard() {
    els.pianoKeyboard.innerHTML = '';
    pianoKeyEls.clear();

    const startMidi = 48;
    const endMidi = 83;
    const whiteWidthPx = 24;
    let whiteIdx = 0;
    const blacks = [];

    for (let m = startMidi; m <= endMidi; m++) {
      const pc = m % 12;
      const oct = Math.floor(m / 12) - 1;
      if (WHITE_PCS.includes(pc)) {
        const keyBtn = document.createElement('button');
        keyBtn.type = 'button';
        keyBtn.className = 'pk-white' + (m === 60 ? ' is-c4' : '');
        keyBtn.dataset.midi = String(m);
        keyBtn.setAttribute('aria-label', `${PC_NAMES[pc]}${oct}`);
        keyBtn.textContent = pc === 0 ? (m === 60 ? 'C4中' : `C${oct}`) : '';
        keyBtn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          triggerManualKey(m, true);
        });
        els.pianoKeyboard.appendChild(keyBtn);
        pianoKeyEls.set(m, keyBtn);
        whiteIdx++;
      } else {
        blacks.push({ midi: m, leftPx: whiteIdx * whiteWidthPx });
      }
    }

    blacks.forEach((bk) => {
      const keyBtn = document.createElement('button');
      keyBtn.type = 'button';
      keyBtn.className = 'pk-black';
      keyBtn.style.left = `${(bk.leftPx / (whiteIdx * whiteWidthPx)) * 100}%`;
      keyBtn.dataset.midi = String(bk.midi);
      keyBtn.setAttribute('aria-label', `${PC_NAMES[bk.midi % 12]}${Math.floor(bk.midi / 12) - 1}`);
      keyBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        triggerManualKey(bk.midi, true);
      });
      els.pianoKeyboard.appendChild(keyBtn);
      pianoKeyEls.set(bk.midi, keyBtn);
    });
  }

  function triggerManualKey(midi, countForTask) {
    player.playSingleNote(midi, 0.5);
    const el = pianoKeyEls.get(midi);
    if (el) {
      el.classList.add('active-rh');
      setTimeout(() => {
        if (!player.isPlaying) el.classList.remove('active-rh');
      }, 240);
    }
    if (countForTask) {
      pet.recordKeyTap();
    }
  }

  function clearPianoHighlights() {
    pianoKeyEls.forEach((el) => {
      el.classList.remove('active-rh', 'active-lh', 'active-both');
    });
  }

  function updatePianoHighlights(currentBeat) {
    clearPianoHighlights();
    if (!state.currentSong || currentBeat < 0) return;

    const rhSet = new Set();
    const lhSet = new Set();

    if (!state.backingOnly) {
      state.currentSong.melodyEvents.forEach((ev) => {
        if (ev.type === 'note' && currentBeat >= ev.startBeat && currentBeat < ev.startBeat + ev.duration * 0.94) {
          rhSet.add(ev.midi);
        }
      });
    }

    state.currentSong.accompanimentEvents.forEach((ev) => {
      if (currentBeat >= ev.startBeat && currentBeat < ev.startBeat + ev.duration * 0.92) {
        ev.midiNotes.forEach((m) => lhSet.add(m));
      }
    });

    new Set([...rhSet, ...lhSet]).forEach((m) => {
      const el = pianoKeyEls.get(m);
      if (!el) return;
      const inRh = rhSet.has(m);
      const inLh = lhSet.has(m);
      if (inRh && inLh) el.classList.add('active-both');
      else if (inRh) el.classList.add('active-rh');
      else if (inLh) el.classList.add('active-lh');
    });
  }

  /**
   * 渲染练琴房与录谱本的歌单胶囊
   */
  function renderPlaylistChips() {
    els.songCount.textContent = String(state.playlist.length);
    [els.playlistChips, els.composePlaylistChips].forEach((container) => {
      if (!container) return;
      container.innerHTML = '';
      state.playlist.forEach((rawText, idx) => {
        const preview = window.JianpuParser.parseSong(rawText);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'song-chip' + (idx === state.currentIndex ? ' active' : '');
        btn.innerHTML = `<span>${escapeHtml(preview.title)}</span><span class="song-chip-key">1=${preview.key}</span>`;
        btn.addEventListener('click', () => selectSong(idx));
        container.appendChild(btn);
      });
    });
  }

  function selectSong(idx) {
    if (idx < 0 || idx >= state.playlist.length) return;
    stopPlayback(false);
    state.currentIndex = idx;
    const rawText = state.playlist[idx];
    els.jianpuInput.value = rawText;

    const parsed = window.JianpuParser.parseSong(rawText);
    els.selectKey.value = parsed.key;
    els.selectTime.value = parsed.timeSig;
    els.rangeBpm.value = parsed.bpm;
    els.bpmVal.textContent = String(parsed.bpm);

    if (parsed.timeSig === '3/4') {
      setStyle('waltz', false);
    } else if (state.style === 'waltz') {
      setStyle('pop', false);
    }

    rebuildCurrentSong();
    renderPlaylistChips();
  }

  function rebuildCurrentSong() {
    const rawText = els.jianpuInput.value;
    state.playlist[state.currentIndex] = rawText;

    const song = window.JianpuParser.parseSong(rawText, {
      key: els.selectKey.value,
      timeSig: els.selectTime.value,
      bpm: Number(els.rangeBpm.value),
      style: state.style
    });
    state.currentSong = song;

    const noteCount = song.melodyEvents.filter((e) => e.type === 'note').length;
    const scaledSec = song.totalSeconds / state.playbackRate;
    els.parseSummary.textContent = `已解析 ${song.measures.length} 小节 · ${noteCount} 个音符 · 1=${song.key}`;
    els.playerNowTitle.textContent = `${song.title}（${state.backingOnly ? '纯伴奏' : '旋律+伴奏'}${state.playbackRate !== 1 ? ' · ' + state.playbackRate + 'x' : ''}）`;
    els.playerTimeText.textContent = `00:00 / ${formatTime(scaledSec)}`;
    els.playerProgressFill.style.width = '0%';

    renderStaff();
  }

  function renderStaff() {
    if (!state.currentSong) return;
    const stageWidth = Math.max(320, els.staffSvgContainer.clientWidth || 360);
    const measuresPerRow = stageWidth >= 480 ? 3 : 2;
    const svg = window.StaffRenderer.renderStaffSVG(state.currentSong, {
      mode: state.staffMode,
      noteLabelMode: state.noteLabelMode,
      measuresPerRow,
      width: Math.max(460, stageWidth)
    });
    els.staffSvgContainer.innerHTML = '';
    els.staffSvgContainer.appendChild(svg);

    const labelMap = { jianpu: '简谱对照', solfege: '唱名对照', pitch: '音名对照', none: '纯净五线谱' };
    els.staffSubtitle.textContent = `${state.staffMode === 'grand' ? '钢琴双手大谱表' : '高音旋律谱'} · ${labelMap[state.noteLabelMode] || ''} · 含歌词`;
  }

  function highlightPlayingNote(currentBeat) {
    if (!state.currentSong || currentBeat < 0) {
      clearNoteHighlight();
      return;
    }
    let foundId = -1;
    const list = state.currentSong.melodyEvents;
    for (let i = 0; i < list.length; i++) {
      const ev = list[i];
      if (ev.type === 'note' && currentBeat >= ev.startBeat && currentBeat < ev.startBeat + ev.duration) {
        foundId = ev.id;
        break;
      }
    }
    if (foundId === state.activeNoteId) return;

    const prev = els.staffSvgContainer.querySelector('.note-group.is-playing');
    if (prev) prev.classList.remove('is-playing');

    state.activeNoteId = foundId;
    if (foundId !== -1) {
      const cur = els.staffSvgContainer.querySelector(`.note-group[data-note-id="${foundId}"]`);
      if (cur) cur.classList.add('is-playing');
    }
  }

  function clearNoteHighlight() {
    state.activeNoteId = -1;
    const prev = els.staffSvgContainer.querySelector('.note-group.is-playing');
    if (prev) prev.classList.remove('is-playing');
  }

  function startPlayback() {
    if (!state.currentSong || state.currentSong.measures.length === 0) {
      showToast('请先在录谱本输入或点选简谱');
      return;
    }
    state.playElapsedSec = 0;
    player.setBackingOnly(state.backingOnly);
    els.btnPlayPause.classList.add('playing');
    els.btnPlayPause.textContent = state.countIn ? '🥁 预备拍准备…' : '⏸ 停止试听';

    player.play(
      state.currentSong,
      {
        onProgress(info) {
          if (info.inCountIn) {
            els.btnPlayPause.textContent = `🥁 预备拍 ${info.countInBeat} / ${info.countInTotal}`;
            els.playerProgressFill.style.width = '0%';
            clearPianoHighlights();
            return;
          }
          state.playElapsedSec = info.elapsedSec;
          els.btnPlayPause.textContent = '⏸ 停止试听';
          const pct = info.totalSec > 0 ? Math.min(100, (info.elapsedSec / info.totalSec) * 100) : 0;
          els.playerProgressFill.style.width = `${pct}%`;
          els.playerTimeText.textContent = `${formatTime(info.elapsedSec)} / ${formatTime(info.totalSec)}`;
          highlightPlayingNote(info.currentBeat);
          updatePianoHighlights(info.currentBeat);
        },
        onEnded() {
          resetPlayerUI();
          pet.completeTask('play_song');
          if (state.playbackRate < 1) {
            pet.completeTask('slow_practice');
          }
        }
      },
      {
        countIn: state.countIn,
        metronome: state.metronome,
        playbackRate: state.playbackRate
      }
    );
  }

  function stopPlayback(checkTaskReward) {
    const practicedSec = state.playElapsedSec;
    player.stop();
    resetPlayerUI();
    // 跟练超过 3 秒手动停止也计入一次认真练琴
    if (checkTaskReward && practicedSec >= 3) {
      pet.completeTask('play_song');
      if (state.playbackRate < 1) {
        pet.completeTask('slow_practice');
      }
    }
    state.playElapsedSec = 0;
  }

  function resetPlayerUI() {
    els.btnPlayPause.classList.remove('playing');
    els.btnPlayPause.textContent = '▶ 试听钢琴伴奏';
    els.playerProgressFill.style.width = '0%';
    if (state.currentSong) {
      const scaledSec = state.currentSong.totalSeconds / state.playbackRate;
      els.playerTimeText.textContent = `00:00 / ${formatTime(scaledSec)}`;
    }
    clearNoteHighlight();
    clearPianoHighlights();
  }

  function setStyle(styleName, triggerRebuild) {
    state.style = styleName;
    els.styleGrid.querySelectorAll('.style-chip').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.style === styleName);
    });
    if (triggerRebuild !== false) {
      stopPlayback(false);
      rebuildCurrentSong();
    }
  }

  /**
   * 录谱本：点选小键盘插入
   */
  function insertAtCursor(str, stripLeadingSpace) {
    const ta = els.jianpuInput;
    const start = ta.selectionStart != null ? ta.selectionStart : ta.value.length;
    const end = ta.selectionEnd != null ? ta.selectionEnd : ta.value.length;
    let before = ta.value.slice(0, start);
    const after = ta.value.slice(end);

    if (stripLeadingSpace && before.endsWith(' ')) {
      before = before.slice(0, -1);
    }
    const lastNl = before.lastIndexOf('\n');
    const curLine = before.slice(lastNl + 1);
    if (!stripLeadingSpace && /[\u4e00-\u9fa5]/.test(curLine)) {
      before += '\n';
    }

    ta.value = before + str + after;
    const nextPos = before.length + str.length;
    ta.setSelectionRange(nextPos, nextPos);
    rebuildCurrentSong();
    renderPlaylistChips();
  }

  function backspaceAtCursor() {
    const ta = els.jianpuInput;
    const start = ta.selectionStart != null ? ta.selectionStart : ta.value.length;
    const end = ta.selectionEnd != null ? ta.selectionEnd : ta.value.length;
    if (start !== end) {
      ta.value = ta.value.slice(0, start) + ta.value.slice(end);
      ta.setSelectionRange(start, start);
    } else if (start > 0) {
      ta.value = ta.value.slice(0, start - 1) + ta.value.slice(start);
      ta.setSelectionRange(start - 1, start - 1);
    }
    rebuildCurrentSong();
    renderPlaylistChips();
  }

  function playDegreePreview(degree) {
    if (degree < 1 || degree > 7) return;
    const keyCfg = window.JianpuParser.KEY_CONFIG[els.selectKey.value] || window.JianpuParser.KEY_CONFIG.C;
    const baseC4 = keyCfg.semitone >= 9 ? 48 + keyCfg.semitone : 60 + keyCfg.semitone;
    const midi = baseC4 + MAJOR_SCALE[degree - 1];
    triggerManualKey(midi, false);
  }

  async function handleImageSelected(file) {
    if (!file) return;
    const thumbUrl = URL.createObjectURL(file);
    els.ocrThumb.src = thumbUrl;
    els.ocrStatusBox.classList.remove('hidden');
    els.ocrBarFill.style.width = '18%';
    els.ocrStatusText.textContent = '正在准备识别简谱图片…';

    if (!window.OcrVision.hasValidConfig()) {
      els.ocrStatusBox.classList.add('hidden');
      URL.revokeObjectURL(thumbUrl);
      showToast('请先填入你的视觉大模型 API Key 即可试体验拍照识谱', 3200);
      openModal('modalAiConfig');
      return;
    }

    try {
      const res = await window.OcrVision.recognizeJianpuImage(file, (pct, msg) => {
        els.ocrBarFill.style.width = `${pct}%`;
        els.ocrStatusText.textContent = msg;
      });
      els.ocrBarFill.style.width = '100%';
      els.ocrStatusText.textContent = '识别成功！已自动导入录谱本';
      const parts = window.JianpuParser.splitPlaylist(res.text);
      if (parts.length > 0) {
        const startIdx = state.playlist.length;
        parts.forEach((p) => state.playlist.push(p));
        selectSong(startIdx);
        switchTab('compose');
        showToast(`AI 识谱成功，已导入 ${parts.length} 首曲目！`);
      }
      setTimeout(() => {
        els.ocrStatusBox.classList.add('hidden');
        URL.revokeObjectURL(thumbUrl);
      }, 1500);
    } catch (err) {
      els.ocrStatusBox.classList.add('hidden');
      URL.revokeObjectURL(thumbUrl);
      showToast(err.message || '识谱失败，请检查网络或 API Key', 3600);
    }
  }

  function triggerDownloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function openModal(id) {
    const m = $(id);
    if (m) m.classList.remove('hidden');
  }

  function closeModal(id) {
    const m = $(id);
    if (m) m.classList.add('hidden');
  }

  function bindEvents() {
    // 底部 4 大 Tab 切换
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    els.btnPetMiniPill.addEventListener('click', () => switchTab('pet'));
    els.btnGoCompose.addEventListener('click', () => switchTab('compose'));
    els.btnGoCleanPrank.addEventListener('click', () => switchTab('pet'));
    els.btnGoPracticeForBear.addEventListener('click', () => switchTab('practice'));
    els.btnLetterGoPractice.addEventListener('click', () => {
      closeModal('modalLetter');
      switchTab('practice');
    });

    // 小熊屋互动
    els.btnFeedBear.addEventListener('click', () => showToast(pet.feedBear()));
    els.btnCleanPrank.addEventListener('click', () => showToast(pet.cleanUpPrank()));
    els.btnSimSkipDay.addEventListener('click', () => pet.simulateSkipDay());
    els.btnSimLetter.addEventListener('click', () => pet.simulateBearLetter());
    els.btnSimPrank.addEventListener('click', () => pet.simulateDogPrank());

    // 录谱本点选小键盘
    document.querySelectorAll('.kp-btn[data-note]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const deg = parseInt(btn.dataset.note, 10);
        if (deg >= 1 && deg <= 7) playDegreePreview(deg);
        insertAtCursor(`${deg} `, false);
      });
    });
    document.querySelectorAll('.kp-btn[data-insert]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const token = btn.dataset.insert;
        const attachTight = token === "'" || token === ',' || token === '/' || token === '.';
        insertAtCursor(attachTight ? `${token} ` : token, attachTight);
      });
    });
    document.querySelectorAll('.kp-btn[data-action="backspace"]').forEach((btn) => {
      btn.addEventListener('click', backspaceAtCursor);
    });

    els.btnAddSong.addEventListener('click', () => {
      const tpl = `# 新曲目 ${state.playlist.length + 1}\n1=C 4/4 BPM=88\n1 2 3 1 | 3 4 5 - |\n在 这 里 写 上 你 的 歌 词`;
      state.playlist.push(tpl);
      selectSong(state.playlist.length - 1);
      els.jianpuInput.focus();
      showToast('已新建空白曲目，可直接点上方数字键写谱');
    });

    els.btnClearEditor.addEventListener('click', () => {
      els.jianpuInput.value = '# 新曲目\n1=C 4/4 BPM=88\n';
      els.jianpuInput.focus();
      rebuildCurrentSong();
    });

    els.btnParseApply.addEventListener('click', () => {
      stopPlayback(false);
      const text = els.jianpuInput.value.trim();
      if (!text) {
        showToast('编辑区为空，请先点选或输入简谱');
        return;
      }
      const multi = window.JianpuParser.splitPlaylist(text);
      if (multi.length > 1) {
        state.playlist.splice(state.currentIndex, 1, ...multi);
        selectSong(state.currentIndex);
      } else {
        rebuildCurrentSong();
        renderPlaylistChips();
      }
      pet.completeTask('edit_score');
      switchTab('practice');
    });

    // 调号/拍号/BPM
    els.selectKey.addEventListener('change', () => {
      stopPlayback(false);
      rebuildCurrentSong();
      renderPlaylistChips();
    });
    els.selectTime.addEventListener('change', () => {
      stopPlayback(false);
      if (els.selectTime.value === '3/4') setStyle('waltz', false);
      rebuildCurrentSong();
    });
    els.rangeBpm.addEventListener('input', () => { els.bpmVal.textContent = els.rangeBpm.value; });
    els.rangeBpm.addEventListener('change', () => { stopPlayback(false); rebuildCurrentSong(); });

    // 五线谱标注与模式
    els.noteLabelChips.querySelectorAll('.label-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.noteLabelMode = btn.dataset.label;
        els.noteLabelChips.querySelectorAll('.label-chip').forEach((b) => b.classList.toggle('active', b === btn));
        renderStaff();
      });
    });

    els.modeGrand.addEventListener('click', () => {
      state.staffMode = 'grand';
      els.modeGrand.classList.add('active');
      els.modeMelody.classList.remove('active');
      renderStaff();
    });
    els.modeMelody.addEventListener('click', () => {
      state.staffMode = 'melody';
      els.modeMelody.classList.add('active');
      els.modeGrand.classList.remove('active');
      renderStaff();
    });

    // 跟练开关
    els.toggleBackingOnly.addEventListener('change', () => {
      state.backingOnly = els.toggleBackingOnly.checked;
      player.setBackingOnly(state.backingOnly);
      if (state.currentSong) {
        els.playerNowTitle.textContent = `${state.currentSong.title}（${state.backingOnly ? '纯伴奏' : '旋律+伴奏'}${state.playbackRate !== 1 ? ' · ' + state.playbackRate + 'x' : ''}）`;
      }
      showToast(state.backingOnly ? '已开启纯伴奏（静音主旋律，适合跟唱）' : '已恢复主旋律 + 钢琴伴奏');
    });
    els.toggleCountIn.addEventListener('change', () => {
      state.countIn = els.toggleCountIn.checked;
      showToast(state.countIn ? '已开启 1 小节预备拍（1-2-3-4）' : '已关闭预备拍');
    });
    els.toggleMetronome.addEventListener('change', () => {
      state.metronome = els.toggleMetronome.checked;
      if (player.isPlaying) { stopPlayback(false); startPlayback(); }
      showToast(state.metronome ? '已开启全程节拍器' : '已关闭节拍器');
    });
    els.speedGroup.querySelectorAll('.speed-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.playbackRate = Number(btn.dataset.rate) || 1;
        els.speedGroup.querySelectorAll('.speed-btn').forEach((b) => b.classList.toggle('active', b === btn));
        stopPlayback(false);
        rebuildCurrentSong();
        showToast(`跟练速度已设为 ${state.playbackRate}x`);
      });
    });
    els.styleGrid.querySelectorAll('.style-chip').forEach((btn) => {
      btn.addEventListener('click', () => setStyle(btn.dataset.style, true));
    });

    // 播放 / 停止
    els.btnPlayPause.addEventListener('click', () => {
      if (player.isPlaying) stopPlayback(true);
      else startPlayback();
    });
    els.btnStop.addEventListener('click', () => stopPlayback(true));

    // 生成高清五线谱长图
    els.btnSaveStaffPng.addEventListener('click', async () => {
      if (!state.currentSong || state.currentSong.measures.length === 0) {
        showToast('暂无可生成的五线谱');
        return;
      }
      showToast('正在生成高清五线谱长图…', 1500);
      try {
        const dataUrl = await window.StaffRenderer.exportSongToPngDataUrl(
          state.currentSong,
          state.staffMode,
          state.noteLabelMode
        );
        els.exportedStaffImg.src = dataUrl;
        els.btnDownloadPngDirect.href = dataUrl;
        els.btnDownloadPngDirect.download = `${state.currentSong.title}_五线谱.png`;
        openModal('modalImage');
        pet.completeTask('save_staff');
      } catch (e) {
        showToast('生成图片失败，请重试');
      }
    });
    els.btnPrintPdf.addEventListener('click', () => window.print());

    // 实验舱（待开发试体验）
    els.cameraInput.addEventListener('change', (e) => { handleImageSelected(e.target.files[0]); e.target.value = ''; });
    els.albumInput.addEventListener('change', (e) => { handleImageSelected(e.target.files[0]); e.target.value = ''; });

    els.btnExportWav.addEventListener('click', async () => {
      if (!state.currentSong || state.currentSong.measures.length === 0) return showToast('暂无可导出的曲目');
      const oldText = els.btnExportWav.textContent;
      els.btnExportWav.disabled = true;
      els.btnExportWav.textContent = '⏳ 正在渲染钢琴音频…';
      try {
        const blob = await window.PianoEngine.renderSongToWavBlob(state.currentSong, { backingOnly: state.backingOnly });
        triggerDownloadBlob(blob, `${state.currentSong.title}${state.backingOnly ? '_纯伴奏' : '_钢琴示范'}.wav`);
        showToast('WAV 已生成（若在微信内被拦截，请用系统浏览器打开）', 3400);
      } catch (e) {
        showToast('音频导出失败：' + (e.message || '浏览器不支持'), 3000);
      } finally {
        els.btnExportWav.disabled = false;
        els.btnExportWav.textContent = oldText;
      }
    });

    els.btnExportMidi.addEventListener('click', () => {
      if (!state.currentSong || state.currentSong.measures.length === 0) return showToast('暂无可导出的曲目');
      const blob = window.PianoEngine.exportSongToMidiBlob(state.currentSong, { backingOnly: state.backingOnly });
      triggerDownloadBlob(blob, `${state.currentSong.title}_钢琴伴奏.mid`);
      showToast('MIDI 已生成（微信内请用系统浏览器下载）', 2800);
    });

    els.btnAiConfig.addEventListener('click', () => {
      const cfg = window.OcrVision.loadConfig();
      els.aiBaseUrl.value = cfg.baseUrl || window.OcrVision.PRESETS.zhipu.baseUrl;
      els.aiModel.value = cfg.model || window.OcrVision.PRESETS.zhipu.model;
      els.aiApiKey.value = cfg.apiKey || '';
      openModal('modalAiConfig');
    });
    els.modalAiConfig.querySelectorAll('.preset-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = window.OcrVision.PRESETS[btn.dataset.preset];
        if (!p) return;
        els.aiBaseUrl.value = p.baseUrl;
        els.aiModel.value = p.model;
        showToast(`已填入 ${btn.textContent} 预设地址`);
      });
    });
    els.btnSaveAiConfig.addEventListener('click', () => {
      if (!els.aiApiKey.value.trim()) return showToast('请填入 API Key');
      window.OcrVision.saveConfig({ baseUrl: els.aiBaseUrl.value, model: els.aiModel.value, apiKey: els.aiApiKey.value });
      updateAiStatusDot();
      closeModal('modalAiConfig');
      showToast('AI 识谱配置已保存到本地');
    });
    els.btnClearAiConfig.addEventListener('click', () => {
      window.OcrVision.clearConfig();
      els.aiApiKey.value = '';
      updateAiStatusDot();
      showToast('已清除本地配置');
    });

    els.btnSyntaxHelp.addEventListener('click', () => openModal('modalSyntax'));
    document.querySelectorAll('[data-close]').forEach((node) => {
      node.addEventListener('click', () => closeModal(node.dataset.close));
    });

    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (state.activeTab === 'practice') renderStaff();
      }, 180);
    });
  }

  function init() {
    updateAiStatusDot();
    renderPianoKeyboard();
    bindEvents();

    // 监听小熊/小狗状态变化，自动刷新界面并弹出温和成长提示
    pet.onChange((_st, notice) => {
      renderPetHouse();
      if (notice) showToast(notice, 3000);
    });

    state.playlist = window.JianpuParser.splitPlaylist(window.DEMO_PLAYLIST_TEXT);
    if (state.playlist.length > 0) {
      selectSong(0);
    }
    renderPetHouse();
  }

  init();
})();
