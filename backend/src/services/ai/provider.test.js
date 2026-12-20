const assert = require('node:assert/strict');
const test = require('node:test');
const { complete, models, estimateVnd } = require('./provider');

const input = { key: 'test-secret', system: 'Trả lời bằng tiếng Việt.', prompt: 'Xin chào' };
const image = 'data:image/png;base64,YQ==';
test('HHTech uses only its gateway, documented model and blended credit rate', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({
    content:[{type:'thinking',thinking:'hidden'},{type:'text',text:'Chào bạn'}],
    usage:{input_tokens:10,cache_read_input_tokens:3,cache_creation_input_tokens:2,output_tokens:5},
  }));
  const result = await complete({ ...input, provider: 'hhtech', image });
  const [url, options] = mock.mock.calls[0].arguments;
  assert.equal(url, 'https://hhtechapi.net/v1/messages');
  assert.equal(options.headers['x-api-key'], input.key);
  assert.equal(options.headers['anthropic-version'],'2023-06-01');
  assert.equal(options.redirect, 'error');
  const body = JSON.parse(options.body);
  assert.equal(body.model, 'claude-opus-5-5');
  assert.equal(body.system,input.system);
  assert.deepEqual(body.messages[0].content,[{type:'image',source:{type:'base64',media_type:'image/png',data:'YQ=='}},{type:'text',text:input.prompt}]);
  assert.equal(result.inputTokens,15);
  assert.equal(result.outputTokens,5);
  assert.equal(body.max_tokens,4096);
  assert.equal(body.thinking, undefined);
  assert.equal(result.text,'Chào bạn');
  assert.equal(estimateVnd('hhtech',body.model,800000,200000),2000);
  assert.equal(estimateVnd('hhtech',body.model,null,1),null);
  assert.equal(estimateVnd('hhtech','deepseek-flash',10,20),null);
});
test('Mirai uses a fixed gateway and the Sonnet 5 trial ratio', async t => {
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json(chatResult));
  const result = await complete({ ...input, provider: 'mirai' });
  const [url, options] = mock.mock.calls[0].arguments;
  assert.equal(url, 'https://api.miraiapi.com/v1/chat/completions');
  assert.equal(options.headers.Authorization, 'Bearer test-secret');
  assert.equal(options.redirect, 'error');
  const body = JSON.parse(options.body);
  assert.equal(body.model, 'claude-sonnet-5');
  assert.equal(body.max_tokens,4096);
  assert.equal(body.store,undefined);
  assert.equal(body.messages[1].content,input.prompt);
  assert.equal(result.text,'Chào bạn');
  assert.equal(estimateVnd('mirai',body.model,10000,2000),35.2);
  assert.equal(estimateVnd('mirai',body.model,null,1),null);
});

test('Mirai rejects expired keys without revealing response content', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(input.key, { status:401 }));
  await assert.rejects(complete({ ...input, provider:'mirai' }), error =>
    error.statusCode === 502 && error.message.includes('MiraiAPI') && !error.message.includes(input.key));
});
const chatResult = {
  choices: [{ message: { content: ' Chào bạn ' } }],
  usage: { prompt_tokens: 100, completion_tokens: 20 },
};

test('OpenAI and DeepSeek use their own fixed endpoints, token limits, and image format', async t => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json(chatResult));
  const expected = { text: 'Chào bạn', inputTokens: 100, outputTokens: 20 };
  assert.deepEqual(await complete({ ...input, provider: 'openai', image }), expected);
  assert.deepEqual(await complete({ ...input, provider: 'deepseek', image }), expected);

  const [openAiUrl, openAiOptions] = fetchMock.mock.calls[0].arguments;
  assert.equal(openAiUrl, 'https://api.openai.com/v1/chat/completions');
  assert.equal(openAiOptions.headers.Authorization, 'Bearer test-secret');
  assert.equal(openAiOptions.redirect, 'error');
  assert.equal(openAiOptions.signal.aborted, false);
  const openAiBody = JSON.parse(openAiOptions.body);
  assert.equal(openAiBody.model, models.openai);
  assert.equal(openAiBody.store, false);
  assert.equal(openAiBody.max_completion_tokens, 4096);
  assert.deepEqual(openAiBody.messages[1].content, [
    { type: 'text', text: input.prompt },
    { type: 'image_url', image_url: { url: image } },
  ]);

  const [deepSeekUrl, deepSeekOptions] = fetchMock.mock.calls[1].arguments;
  assert.equal(deepSeekUrl, 'https://api.deepseek.com/chat/completions');
  assert.equal(deepSeekOptions.headers.Authorization, 'Bearer test-secret');
  const deepSeekBody = JSON.parse(deepSeekOptions.body);
  assert.equal(deepSeekBody.model, models.deepseek);
  assert.equal(deepSeekBody.max_tokens, 4096);
  assert.deepEqual(deepSeekBody.thinking, { type: 'disabled' });
  assert.deepEqual(deepSeekBody.messages, openAiBody.messages);
});

test('Gemini sends image inline, omits thoughts from the answer, and includes their billable tokens', async t => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json({
    candidates: [{ content: { parts: [{ thought: true, text: 'private thought' }, { text: 'Chào ' }, { text: 'bạn' }] } }],
    usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20, thoughtsTokenCount: 10 },
  }));

  assert.deepEqual(await complete({ ...input, provider: 'gemini', image }), {
    text: 'Chào bạn', inputTokens: 100, outputTokens: 30,
  });
  const [url, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(url, `https://generativelanguage.googleapis.com/v1beta/models/${models.gemini}:generateContent`);
  assert.equal(options.headers['x-goog-api-key'], input.key);
  const body = JSON.parse(options.body);
  assert.deepEqual(body.systemInstruction.parts, [{ text: input.system }]);
  assert.deepEqual(body.contents[0].parts, [{ text: input.prompt }, { inlineData: { mimeType: 'image/png', data: 'YQ==' } }]);
});

test('invalid input is rejected before the outbound request', async t => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => Response.json(chatResult));
  for (const options of [
    { provider: '__proto__' },
    { provider: 'gemini', model: '../test' },
    { provider: 'openai', key: 'key\r\ninjected' },
    { provider: 'openai', image: 'https://example.test/image.png' },
    { provider: 'deepseek', model: 'deepseek-v4-pro', image },
  ]) {
    await assert.rejects(complete({ ...input, ...options }), { statusCode: 400 });
  }
  assert.equal(fetchMock.mock.calls.length, 0);
});

test('upstream errors never expose raw provider details or credentials', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ detail: input.key }, { status: 401 }));
  await assert.rejects(complete({ ...input, provider: 'openai' }), error => {
    assert.equal(error.statusCode, 502);
    assert.equal(error.providerStatus, 401);
    assert.doesNotMatch(error.message, /test-secret/);
    assert.equal(error.cause, undefined);
    return true;
  });
});

test('reports a timeout with a sanitized error', async t => {
  const controller = new AbortController();
  t.mock.method(AbortSignal, 'timeout', () => controller.signal);
  t.mock.method(globalThis, 'fetch', async () => {
    controller.abort();
    throw new Error(input.key);
  });
  await assert.rejects(complete({ ...input, provider: 'openai' }), { statusCode: 504 });
});

test('reports missing billing information instead of estimating zero', () => {
  assert.equal(estimateVnd('openai', models.openai, 1_000_000, 1_000_000), 136_500);
  assert.equal(estimateVnd('gemini', models.gemini, 1_000_000, 1_000_000), 45_500);
  assert.equal(estimateVnd('deepseek', models.deepseek, 1_000_000, 1_000_000), 39_000);
  assert.equal(estimateVnd('openai', models.openai, 500, null), null);
  assert.equal(estimateVnd('gemini', 'custom-model', 500, 20), null);
});
