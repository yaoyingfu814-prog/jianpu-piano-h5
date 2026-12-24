/**
 * 拍照 / 上传简谱图片 AI 视觉识别模块
 * 支持任意 OpenAI 兼容多模态视觉 API（智谱 GLM-4V / 通义千问 Qwen-VL / 硅基流动 / GPT-4o）
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'jianpu_piano_ai_config_v1';

  const PRESETS = {
    zhipu: {
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      model: 'glm-4v-flash'
    },
    qwen: {
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      model: 'qwen-vl-max'
    },
    silicon: {
      baseUrl: 'https://api.siliconflow.cn/v1',
      model: 'Qwen/Qwen2.5-VL-72B-Instruct'
    },
    openai: {
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-4o'
    }
  };

  const SYSTEM_PROMPT = `你是一位专业的中国简谱（数字乐谱）与歌词识别助手。
请仔细识别用户上传图片中的曲名、调号、拍号、速度、简谱音符以及对应歌词，并严格按照以下纯文本格式输出（不要输出多余解释或 markdown 代码块标记）：

格式规范：
# 歌名
1=C 4/4 BPM=88
5 (35) 1' - | 6 1' 5 - |
长 亭 外 古 道 边

语法规则：
1. 音符用 1-7 表示，休止符用 0 表示。
2. 高八度在数字后加 '（如 1'），低八度加 ,（如 5,）。
3. 升号前置 #，降号前置 b（如 #4、b7）。
4. 延长线用 -（占一拍），附点用 .（紧跟音符后），八分音符（半拍，单下划线）用括号括起来如 (35) 或单音加斜杠 3/，十六分音符（双下划线）用双括号如 ((1234))。
5. 小节线用 | 分隔。如果图中有和弦标记，写在对应音符前如 [C] [Am] [F] [G]。
6. 每一行简谱紧跟下一行写对应的中文/英文歌词，用空格分隔字词以便对齐。
7. 如果图片包含多首歌曲，在歌曲之间单独一行写 --- 。`;

  function loadConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { baseUrl: '', model: '', apiKey: '' };
      return Object.assign({ baseUrl: '', model: '', apiKey: '' }, JSON.parse(raw));
    } catch (_) {
      return { baseUrl: '', model: '', apiKey: '' };
    }
  }

  function saveConfig(cfg) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      baseUrl: (cfg.baseUrl || '').trim().replace(/\/+$/, ''),
      model: (cfg.model || '').trim(),
      apiKey: (cfg.apiKey || '').trim()
    }));
  }

  function clearConfig() {
    localStorage.removeItem(STORAGE_KEY);
  }

  function hasValidConfig() {
    const c = loadConfig();
    return Boolean(c.baseUrl && c.model && c.apiKey);
  }

  /**
   * 前端压缩手机拍摄的高清大图，提升微信 4G/5G 上传速度
   */
  function compressImageToDataUrl(file, maxEdge, quality) {
    const limit = maxEdge || 1400;
    const q = quality || 0.84;
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = function (e) {
        const img = new Image();
        img.onload = function () {
          let w = img.width;
          let h = img.height;
          if (w > limit || h > limit) {
            if (w >= h) {
              h = Math.round((h * limit) / w);
              w = limit;
            } else {
              w = Math.round((w * limit) / h);
              h = limit;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', q));
        };
        img.onerror = reject;
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  /**
   * 调用视觉大模型识别简谱图片
   */
  async function recognizeJianpuImage(file, onProgress) {
    const cfg = loadConfig();
    if (!cfg.baseUrl || !cfg.model || !cfg.apiKey) {
      const err = new Error('NO_CONFIG');
      err.code = 'NO_CONFIG';
      throw err;
    }

    if (onProgress) onProgress(25, '正在压缩图片以加快识别…');
    const dataUrl = await compressImageToDataUrl(file, 1400, 0.84);

    if (onProgress) onProgress(55, 'AI 正在识别简谱音符、节奏与歌词…');
    const endpoint = cfg.baseUrl.endsWith('/chat/completions')
      ? cfg.baseUrl
      : `${cfg.baseUrl}/chat/completions`;

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.1,
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: '请准确识别这张简谱图片中的歌名、调号、拍号、所有简谱音符及对应歌词。' },
              { type: 'image_url', image_url: { url: dataUrl } }
            ]
          }
        ]
      })
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`识谱接口返回 ${resp.status}：${errText.slice(0, 120) || resp.statusText}`);
    }

    if (onProgress) onProgress(90, '正在整理简谱与对齐歌词…');
    const json = await resp.json();
    let content = json && json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
    if (!content) {
      throw new Error('模型未返回有效文本，请重试或换一张更清晰的简谱图');
    }

    // 去除可能误带的 markdown 代码块包裹
    content = content.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '').trim();
    return { text: content, previewUrl: dataUrl };
  }

  global.OcrVision = {
    PRESETS,
    loadConfig,
    saveConfig,
    clearConfig,
    hasValidConfig,
    compressImageToDataUrl,
    recognizeJianpuImage
  };
})(window);
