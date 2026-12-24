/**
 * 琴语伴奏 · 小熊 & 捣蛋小狗成长体系状态机
 * - 完成练琴任务获得蜂蜜与音符经验，小熊逐步升级解锁装扮
 * - 连续不练琴触发概率性离家出走，自动换成「捣蛋小狗」代班
 * - 小熊出走后不定时寄来明信片信件，能否回归取决于后续学习积极性
 * - 小狗搞破坏仅做视觉与趣味互动提示，绝不修改用户曲谱速度和设置
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'jianpu_piano_pet_state_v1';

  const LEVELS = [
    { level: 1, name: '见习小熊', minExp: 0,   badge: '🧸', accessory: '无装扮（刚搬进琴房）' },
    { level: 2, name: '节拍小熊', minExp: 60,  badge: '🎀', accessory: '已解锁：金色小领结' },
    { level: 3, name: '琴房小熊', minExp: 150, badge: '🧣', accessory: '已解锁：暖棕围巾' },
    { level: 4, name: '演奏家小熊', minExp: 280, badge: '🎩', accessory: '已解锁：演奏家礼帽' },
    { level: 5, name: '钢琴大师熊', minExp: 450, badge: '👑', accessory: '已解锁：金色小皇冠' }
  ];

  const DAILY_TASKS = [
    { id: 'play_song',     title: '在练琴房跟练 / 试听 1 首曲子', exp: 30, honey: 2, returnGain: 35 },
    { id: 'slow_practice', title: '用慢速（0.5x 或 0.75x）认真练 1 次', exp: 20, honey: 1, returnGain: 25 },
    { id: 'tap_keys',      title: '在钢琴键盘上弹响 12 个音符', exp: 15, honey: 1, returnGain: 20 },
    { id: 'edit_score',    title: '在录谱本点选或编辑 1 次简谱', exp: 20, honey: 1, returnGain: 20 },
    { id: 'save_staff',    title: '生成 1 张高清五线谱长图', exp: 15, honey: 1, returnGain: 15 }
  ];

  const BEAR_LETTERS_POOL = [
    {
      place: '蜂蜜小镇街角',
      title: '听说你今天路过钢琴了？',
      body: '我背着小背包走到了蜂蜜小镇，这里有家甜品店正在放《小星星》。虽然外面的蜂蜜很甜，但我还是更想听你弹琴。隔壁的小狗很皮，你记得看着点它呀！',
      sticker: '🍯'
    },
    {
      place: '海边白键灯塔',
      title: '海浪的声音像 3/4 拍华尔兹',
      body: '今天的风吹过来，一二三、一二三，好像你在开着预备拍练《生日快乐》。如果你多练几次琴，说不定我下一班火车就买票回家啦！',
      sticker: '🌊'
    },
    {
      place: '云端音乐厅门口',
      title: '我给你寄了一张金色音符贴纸',
      body: '我在音乐厅门口听了一下午钢琴，偷偷记了好几个漂亮的和弦。听说小狗把琴房弄得乱糟糟的？等你攒够诚意值，我就回来帮你把它请回隔壁！',
      sticker: '🎵'
    },
    {
      place: '森林木屋邮局',
      title: '有点想念你的琴声了',
      body: '其实我也没有走特别远啦……每天都在数你有没有打开练琴房。哪怕只用 0.75x 慢速弹完一首《送别》，我在这边也能感受到你的进步哦！',
      sticker: '🌲'
    },
    {
      place: '落日钟楼车站',
      title: '我已经买好回程车票（待出发）',
      body: '车站的钟敲了四下，像极了 4/4 拍。只要你继续保持练琴的好习惯，我就立刻拎着行李箱冲回琴房给你打拍子！',
      sticker: '🚂'
    }
  ];

  const DOG_PRANKS = [
    {
      id: 'pawprints',
      title: '🐾 琴键被踩满梅花脚印！',
      desc: '捣蛋小狗趁你没注意，跳上练琴房的钢琴键盘跑了一个来回，留下了满排可爱狗脚印（不影响正常弹奏哦）。',
      actionText: '🧹 擦干净并摸摸狗头'
    },
    {
      id: 'honey_spill',
      title: '🍯 小狗打翻了小熊的蜂蜜罐！',
      desc: '小狗以为蜂蜜罐是肉骨头，一爪子拍翻在地，现在正吐着舌头装无辜看着你。',
      actionText: '🧽 收拾蜂蜜罐'
    },
    {
      id: 'chew_score',
      title: '📄 纸质乐谱被叼得皱巴巴！',
      desc: '小狗把桌上的练习谱叼去当飞盘玩了一圈（放心，你手机里的简谱和速度设置一点都没动！）。',
      actionText: '📑 抚平乐谱并哄好它'
    },
    {
      id: 'sofa_mess',
      title: '🛋️ 琴凳抱枕被抓成蒲公英！',
      desc: '小狗太无聊了，把琴凳上的小抱枕扯得满地都是，还叼着一只拖鞋向你摇尾巴。',
      actionText: '🦴 丢根小骨头安抚它'
    }
  ];

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function createDefaultState() {
    return {
      petType: 'bear',       // 'bear' | 'dog'
      exp: 0,
      honey: 2,
      streakDays: 0,
      missedDays: 0,
      returnProgress: 0,     // 小熊出走后，0~100 召回进度
      lastActiveDate: todayStr(),
      todayDate: todayStr(),
      completedToday: [],    // 今日已完成任务 ID 列表
      keyTapCountToday: 0,
      letters: [],           // { id, date, place, title, body, sticker, read }
      activePrank: null,     // null | prank object
      eventLog: ['🐻 见习小熊刚搬进你的琴房，快去完成一次练琴任务认识一下吧！']
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = Object.assign(createDefaultState(), JSON.parse(raw));
      // 跨天处理
      const today = todayStr();
      if (parsed.todayDate !== today) {
        const diffDays = computeDayDiff(parsed.lastActiveDate, today);
        parsed.todayDate = today;
        parsed.completedToday = [];
        parsed.keyTapCountToday = 0;
        if (diffDays >= 2) {
          // 超过 1 天没打开，累积怠惰天数并判定概率出走
          for (let i = 0; i < Math.min(diffDays - 1, 4); i++) {
            applyMissedDayInternal(parsed);
          }
        }
        saveState(parsed);
      }
      return parsed;
    } catch (_) {
      return createDefaultState();
    }
  }

  function computeDayDiff(fromStr, toStr) {
    if (!fromStr || !toStr) return 0;
    const t1 = new Date(fromStr + 'T00:00:00').getTime();
    const t2 = new Date(toStr + 'T00:00:00').getTime();
    if (isNaN(t1) || isNaN(t2)) return 0;
    return Math.max(0, Math.round((t2 - t1) / 86400000));
  }

  function saveState(st) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(st));
    } catch (_) {}
  }

  function getLevelInfo(exp) {
    let cur = LEVELS[0];
    let next = LEVELS[1];
    for (let i = 0; i < LEVELS.length; i++) {
      if (exp >= LEVELS[i].minExp) {
        cur = LEVELS[i];
        next = LEVELS[i + 1] || null;
      }
    }
    const pct = next
      ? Math.min(100, Math.round(((exp - cur.minExp) / (next.minExp - cur.minExp)) * 100))
      : 100;
    return { cur, next, pct };
  }

  function pushLog(st, text) {
    st.eventLog.unshift(text);
    if (st.eventLog.length > 8) st.eventLog.length = 8;
  }

  function sendBearLetterInternal(st, customLetter) {
    const pick = customLetter || BEAR_LETTERS_POOL[st.letters.length % BEAR_LETTERS_POOL.length];
    const letter = {
      id: 'ltr_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      date: todayStr(),
      place: pick.place,
      title: pick.title,
      body: pick.body,
      sticker: pick.sticker || '✉️',
      read: false
    };
    st.letters.unshift(letter);
    if (st.letters.length > 20) st.letters.length = 20;
    pushLog(st, `📮 收到小熊从「${letter.place}」寄来的新信件！`);
    return letter;
  }

  function triggerDogPrankInternal(st) {
    const prank = DOG_PRANKS[Math.floor(Math.random() * DOG_PRANKS.length)];
    st.activePrank = Object.assign({}, prank);
    pushLog(st, `🐶 捣蛋播报：${prank.title}`);
    return st.activePrank;
  }

  /**
   * 内部：处理未练琴 1 天的状态变化与概率离家出走
   */
  function applyMissedDayInternal(st) {
    st.missedDays += 1;
    st.streakDays = 0;

    if (st.petType === 'bear') {
      // 概率性离家出走：第1天 20%，第2天 45%，第3天 75%，4天+ 95%
      const leaveChance = st.missedDays === 1 ? 0.2 : (st.missedDays === 2 ? 0.45 : (st.missedDays === 3 ? 0.75 : 0.95));
      if (Math.random() < leaveChance) {
        st.petType = 'dog';
        st.returnProgress = 0;
        sendBearLetterInternal(st, {
          place: '琴房门口的告别纸条',
          title: '我先背着背包去散散心啦…',
          body: `你已经连续 ${st.missedDays} 天没来陪我练琴了，我有点小委屈，决定出门旅行一阵子。我请了隔壁的捣蛋小狗暂时帮我看家——它很皮！如果你以后积极练琴，我会时不时给你寄信，说不定哪天就回来啦。`,
          sticker: '🎒'
        });
        triggerDogPrankInternal(st);
        pushLog(st, `🎒 连续 ${st.missedDays} 天未练琴，小熊背着包离家出走了！捣蛋小狗上岗看家。`);
        return { event: 'bear_left', message: '小熊离家出走了！留下了告别信，并换成了捣蛋小狗看家🐶' };
      }
      pushLog(st, `🥺 已 ${st.missedDays} 天未练琴，小熊开始打包行李了（出走概率 ${Math.round(leaveChance * 100)}%）`);
      return { event: 'bear_sad', message: `小熊有点委屈了（已 ${st.missedDays} 天未练琴），快练首曲子哄哄它！` };
    } else {
      // 小狗看家期间继续偷懒：小狗捣蛋 + 45% 概率收到小熊寄信
      triggerDogPrankInternal(st);
      if (Math.random() < 0.55) {
        sendBearLetterInternal(st);
      }
      return { event: 'dog_prank', message: '小狗趁你没练琴又在琴房搞破坏啦！快去小熊屋看看🐾' };
    }
  }

  class PetManager {
    constructor() {
      this.state = loadState();
      this.listeners = [];
    }

    onChange(fn) {
      this.listeners.push(fn);
    }

    emit(notice) {
      saveState(this.state);
      this.listeners.forEach((fn) => fn(this.state, notice));
    }

    getState() {
      return this.state;
    }

    getLevelInfo() {
      return getLevelInfo(this.state.exp);
    }

    getUnreadLetterCount() {
      return this.state.letters.filter((l) => !l.read).length;
    }

    /**
     * 记录用户在钢琴键盘上的单次按键（满 12 次自动完成任务）
     */
    recordKeyTap() {
      this.state.keyTapCountToday = (this.state.keyTapCountToday || 0) + 1;
      if (this.state.keyTapCountToday >= 12 && !this.state.completedToday.includes('tap_keys')) {
        return this.completeTask('tap_keys');
      }
      saveState(this.state);
      return null;
    }

    /**
     * 完成一项学习任务（与练琴房/录谱本真实联动）
     */
    completeTask(taskId) {
      const task = DAILY_TASKS.find((t) => t.id === taskId);
      if (!task) return null;

      const st = this.state;
      const alreadyDone = st.completedToday.includes(taskId);
      st.lastActiveDate = todayStr();
      st.missedDays = 0;

      if (!alreadyDone) {
        st.completedToday.push(taskId);
        if (st.completedToday.length === 1) {
          st.streakDays += 1;
        }
      }

      // 重复练琴也给少量鼓励经验与回归诚意值
      const gainExp = alreadyDone ? Math.round(task.exp * 0.35) : task.exp;
      const gainHoney = alreadyDone ? 0 : task.honey;
      const gainReturn = alreadyDone ? Math.round(task.returnGain * 0.5) : task.returnGain;

      const oldLv = getLevelInfo(st.exp).cur.level;
      st.exp += gainExp;
      st.honey += gainHoney;
      const newLv = getLevelInfo(st.exp).cur.level;

      let notice = '';

      if (st.petType === 'bear') {
        notice = alreadyDone
          ? `🎵 坚持练习！小熊获得 +${gainExp} 经验`
          : `🐻 完成任务！小熊获得 +${gainExp} 经验、+${gainHoney} 蜂蜜`;
        pushLog(st, notice);
        if (newLv > oldLv) {
          const lvInfo = getLevelInfo(st.exp).cur;
          notice = `🎉 恭喜升级！小熊成长为「${lvInfo.name}」并解锁新装扮！`;
          pushLog(st, notice);
        }
      } else {
        // 小狗看家期间：认真练琴安抚小狗 + 积攒小熊回归诚意值
        if (st.activePrank) {
          st.activePrank = null;
          pushLog(st, '🐶 听到你认真练琴，捣蛋小狗乖乖趴下不搞破坏了！');
        }
        st.returnProgress = Math.min(100, st.returnProgress + gainReturn);

        // 根据积极性判断是否召回小熊（>= 100% 必回，>= 70% 有 40% 概率提前回）
        const shouldReturn = st.returnProgress >= 100 || (st.returnProgress >= 70 && Math.random() < 0.4);
        if (shouldReturn) {
          st.petType = 'bear';
          st.returnProgress = 0;
          st.activePrank = null;
          st.honey += 3;
          notice = '🎉 你的练琴诚意感动了小熊！小熊背着琴谱开心回家啦（附赠 +3 蜂蜜）！';
          pushLog(st, notice);
        } else {
          // 50% 概率触发小熊寄来鼓励明信片
          let extra = '';
          if (Math.random() < 0.5) {
            sendBearLetterInternal(st);
            extra = '，还收到了小熊寄来的新信件📮！';
          }
          notice = `🐶 积极练琴！小熊回归诚意值 +${gainReturn}%（当前 ${st.returnProgress}%）${extra}`;
          pushLog(st, notice);
        }
      }

      this.emit(notice);
      return notice;
    }

    /**
     * 喂小熊蜂蜜（正向互动）
     */
    feedBear() {
      const st = this.state;
      if (st.petType !== 'bear') return '小熊出门旅行了，快练琴把它唤回来再喂蜂蜜吧！';
      if (st.honey <= 0) return '蜂蜜罐空啦，去练琴房完成任务就能赚蜂蜜哦！';
      st.honey -= 1;
      st.exp += 12;
      const msg = '🍯 小熊开心地吃了一口蜂蜜，经验 +12！';
      pushLog(st, msg);
      this.emit(msg);
      return msg;
    }

    /**
     * 收拾小狗搞的破坏并顺毛安抚
     */
    cleanUpPrank() {
      const st = this.state;
      if (!st.activePrank) return '琴房现在很整洁哦～';
      const title = st.activePrank.title;
      st.activePrank = null;
      st.returnProgress = Math.min(100, st.returnProgress + 10);
      const msg = `✨ 已收拾好「${title}」，小狗乖乖摇尾巴，小熊回归值 +10%！`;
      pushLog(st, msg);
      this.emit(msg);
      return msg;
    }

    /**
     * 标记某封信件已读
     */
    markLetterRead(letterId) {
      const ltr = this.state.letters.find((l) => l.id === letterId);
      if (ltr && !ltr.read) {
        ltr.read = true;
        this.emit();
      }
      return ltr;
    }

    /**
     * === 体验模拟工具（方便随时亲自测试完整剧情）===
     */
    simulateSkipDay() {
      const res = applyMissedDayInternal(this.state);
      this.emit(res.message);
      return res;
    }

    simulateBearLetter() {
      if (this.state.petType === 'bear') {
        const msg = '小熊现在正乖乖待在琴房陪你呢，不用寄信～（可先点“模拟跳过1天”体验出走剧情）';
        this.emit(msg);
        return msg;
      }
      const ltr = sendBearLetterInternal(this.state);
      const msg = `📮 叮咚！收到小熊从「${ltr.place}」寄来的明信片！`;
      this.emit(msg);
      return msg;
    }

    simulateDogPrank() {
      if (this.state.petType !== 'dog') {
        const msg = '现在是乖巧小熊在看家，不会搞破坏哦～';
        this.emit(msg);
        return msg;
      }
      const p = triggerDogPrankInternal(this.state);
      const msg = `🐶 ${p.title}`;
      this.emit(msg);
      return msg;
    }
  }

  global.PetSystem = {
    LEVELS,
    DAILY_TASKS,
    PetManager
  };
})(window);
