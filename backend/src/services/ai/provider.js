const models = Object.freeze({
  openai: 'gpt-5.4-mini',
  gemini: 'gemini-3.1-flash-lite',
  deepseek: 'deepseek-flash',
  mirai: 'claude-sonnet-5',
  hhtech: 'claude-opus-5-5',
});

const chatEndpoints = {
  openai: 'https://api.openai.com/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
  mirai: 'https://api.miraiapi.com/v1/chat/completions',
};

const maxOutputTokens = 4096;
const providerTimeoutMs = 25_000;

class ProviderError extends Error {
  constructor(message, statusCode, providerStatus) {
    super(message);
    this.name = 'ProviderError';
    this.statusCode = statusCode;
    this.providerStatus = providerStatus;
  }
}

function upstreamError(status, provider) {
  const messages = {
    400: 'Nhà cung cấp từ chối yêu cầu. Hãy kiểm tra mô hình và loại dữ liệu đầu vào.',
    401: 'Nhà cung cấp từ chối API key. Hãy kiểm tra lại khóa.',
    402: 'Tài khoản API thiếu số dư. Hãy kiểm tra thanh toán.',
    403: 'API key chưa được cấp quyền sử dụng dịch vụ hoặc mô hình này.',
    404: 'Nhà cung cấp không tìm thấy mô hình đã chọn.',
    429: 'Đã đạt giới hạn hoặc hạn mức API. Hãy thử lại sau hoặc kiểm tra tài khoản.',
  };
  if (provider === 'mirai') {
    messages[401] = 'MiraiAPI từ chối khóa. Kiểm tra khóa sk- và hạn gói.';
    messages[402] = 'MiraiAPI báo thiếu hạn mức. Kiểm tra quota và hạn gói.';
    messages[403] = messages[404] = 'Hãy kiểm tra hạn dùng và quyền dùng claude-sonnet-5 trên MiraiAPI.';
  }
  if (provider === 'hhtech') {
    messages[401] = 'HHTech từ chối khóa. Kiểm tra khóa trong mục API Keys của HHTech.';
    messages[402] = 'HHTech báo thiếu credit. Vui lòng kiểm tra số dư trong Portal.';
    messages[403] = messages[404] = 'Kiểm tra quyền dùng ' + models.hhtech + ' trên HHTech.';
  }
  return new ProviderError(
    messages[status] || 'Dịch vụ AI đang gặp lỗi. Hãy thử lại sau.',
    status === 429 ? 429 : 502,
    status,
  );
}

function parseImage(image) {
  if (image == null) return null;
  const match = typeof image === 'string' && /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
  if (!match || match[2].length % 4 !== 0) {
    throw new ProviderError('Ảnh phải là tệp JPEG hoặc PNG dưới dạng base64.', 400);
  }
  return { mimeType: match[1], data: match[2] };
}

function tokenCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

function parseGeminiResponse(data) {
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts;
  const text = Array.isArray(parts)
    ? parts.filter(part => !part?.thought && typeof part?.text === 'string').map(part => part.text).join('')
    : '';
  const usage = data?.usageMetadata;
  const candidates = tokenCount(usage?.candidatesTokenCount);
  return {
    text,
    inputTokens: tokenCount(usage?.promptTokenCount),
    outputTokens: candidates === null ? null : candidates + (tokenCount(usage?.thoughtsTokenCount) ?? 0),
  };
}

function parseClaudeResponse(data) {
  const usage = data?.usage;
  const input = tokenCount(usage?.input_tokens);
  return {
    text: data?.content?.filter(block => block.type === 'text').map(block => block.text).join('\n'),
    inputTokens: input === null ? null : input + (tokenCount(usage.cache_read_input_tokens) ?? 0)
      + (tokenCount(usage.cache_creation_input_tokens) ?? 0),
    outputTokens: tokenCount(usage?.output_tokens),
  };
}

function parseChatResponse(data) {
  return {
    text: data?.choices?.[0]?.message?.content,
    inputTokens: tokenCount(data?.usage?.prompt_tokens),
    outputTokens: tokenCount(data?.usage?.completion_tokens),
  };
}

async function complete({ provider, model = models[provider], key, system, prompt, image, conversation, tools, thinking, onDelta, deadline, maxTokens = maxOutputTokens, json }) {
  if (!Object.hasOwn(models, provider) || typeof model !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(model)) {
    throw new ProviderError('Nhà cung cấp hoặc tên mô hình AI không hợp lệ.', 400);
  }
  if (typeof key !== 'string' || !/^[\x21-\x7e]+$/.test(key)) {
    throw new ProviderError('API key chưa được cấu hình hoặc không hợp lệ.', 400);
  }
  const inlineData = parseImage(image);
  if (inlineData && provider === 'deepseek' && model !== models.deepseek) {
    throw new ProviderError('Hãy chọn mô hình deepseek-flash để phân tích ảnh.', 400);
  }

  const signal = AbortSignal.timeout(deadline ? Math.max(1, deadline - Date.now()) : providerTimeoutMs);
  const headers = { 'Content-Type': 'application/json' };
  let endpoint;
  let body;
  if (provider === 'hhtech') {
    endpoint = 'https://hhtechapi.net/v1/messages';
    headers['x-api-key'] = key;
    headers['anthropic-version'] = '2023-06-01';
    const content = inlineData ? [
      { type:'image', source:{type:'base64',media_type:inlineData.mimeType,data:inlineData.data} },
      { type:'text', text:prompt },
    ] : prompt;
    body = { model, system, max_tokens:maxOutputTokens, messages:[{role:'user',content}] };
  } else if (provider === 'gemini') {
    endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    headers['x-goog-api-key'] = key;
    body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }, ...(inlineData ? [{ inlineData }] : [])] }],
      generationConfig: { maxOutputTokens },
    };
  } else {
    endpoint = chatEndpoints[provider];
    headers.Authorization = `Bearer ${key}`;
    const content = inlineData ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: image } }] : prompt;
    body = {
      model,
      messages: [{ role: 'system', content: system }, { role: 'user', content }],
      ...(provider === 'openai'
        ? { max_completion_tokens: maxOutputTokens, store: false }
        : { max_tokens: maxOutputTokens }),
    };
    if (provider === 'deepseek') {
      body.thinking = { type: thinking ? 'enabled' : 'disabled' };
      if (conversation) {
        body.messages = conversation;
        body.max_tokens = maxTokens;
        if (json) body.response_format = { type:'json_object' };
        if (tools?.length) body.tools = tools;
        if (onDelta) Object.assign(body, {stream:true,stream_options:{include_usage:true}});
      }
    }
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      redirect: 'error',
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw upstreamError(response.status, provider);
    }
    const data = body.stream ? await readStream(response, onDelta) : await response.json();
    if (conversation && data.choices?.[0]?.finish_reason === 'length') {
      throw new ProviderError('Câu trả lời vượt giới hạn. Hãy thu hẹp phạm vi hoặc chia nhỏ yêu cầu.',502);
    }
    const turn = data.choices?.[0]?.message;
    if (conversation && turn?.tool_calls?.length) return {...parseChatResponse(data),turn};
    const result = provider === 'hhtech' ? parseClaudeResponse(data)
      : provider === 'gemini' ? parseGeminiResponse(data) : parseChatResponse(data);
    if (typeof result.text !== 'string' || !result.text.trim()) {
      throw new ProviderError('Mô hình AI không trả về nội dung.', 502);
    }
    return { ...result, text: result.text.trim() };
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (signal.aborted) throw new ProviderError('Dịch vụ AI phản hồi quá thời gian chờ.', 504);
    throw new ProviderError('Không thể nhận phản hồi hợp lệ từ dịch vụ AI.', 502);
  }
}

// USD per million tokens, standard uncached paid tier, checked 2026-12-15.
// Uses DeepSeek peak pricing and a fixed planning rate of 26,000 VND/USD.
// Excludes taxes, credits, caching discounts, and any account-specific pricing.
const defaultRates = {
  openai: [0.75, 4.5],
  gemini: [0.25, 1.5],
  deepseek: [0.3, 1.2],
};

function estimateVnd(provider, model, inputTokens, outputTokens) {
  if (provider === 'deepseek' && model === 'deepseek-v4-pro') {
    if (tokenCount(inputTokens) === null || tokenCount(outputTokens) === null) return null;
    return (inputTokens * 1.32 + outputTokens * 3.96) * 26000 / 1_000_000;
  }
  if (models[provider] !== model) return null;
  if (tokenCount(inputTokens) === null || tokenCount(outputTokens) === null) return null;
  // User's prepaid Claude + GPT offer. This is a planning estimate, not a balance API.
  if (provider === 'mirai') return (inputTokens + outputTokens * 5) * 0.8 * 22000 / 10000000;
  // https://hhtechapi.net/portal/api/public/models — blended credits per million tokens.
  if (provider === 'hhtech') return (inputTokens + outputTokens) * 2000 / 1_000_000;
  if (!Object.hasOwn(defaultRates, provider)) return null;
  const [inputRate, outputRate] = defaultRates[provider];
  return (inputTokens * inputRate + outputTokens * outputRate) * 26_000 / 1_000_000;
}

// DeepSeek may split a UTF-8 character or tool arguments across SSE frames.
async function readStream(response, onDelta) {
  const message = {role:'assistant',content:'',reasoning_content:'',tool_calls:[]};
  let usage, finish, pending = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk;
    const lines = pending.split('\n');
    pending = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const raw = line.slice(5).trim();
      if (!raw || raw === '[DONE]') continue;
      const frame = JSON.parse(raw);
      if (frame.usage) usage = frame.usage;
      const choice = frame.choices?.[0];
      if (!choice) continue;
      finish = choice.finish_reason || finish;
      const delta = choice.delta || {};
      if (delta.content) {
        message.content += delta.content;
        onDelta(delta.content);
      }
      message.reasoning_content += delta.reasoning_content || '';
      for (const part of delta.tool_calls || []) {
        const call = message.tool_calls[part.index] ??= {id:part.id,type:'function',function:{name:'',arguments:''}};
        call.function.name += part.function?.name || '';
        call.function.arguments += part.function?.arguments || '';
      }
    }
  }
  if (!finish) throw new ProviderError('Luồng trả lời bị gián đoạn. Vui lòng thử lại.',502);
  return {choices:[{message,finish_reason:finish}],usage};
}

module.exports = { complete, models, estimateVnd };
