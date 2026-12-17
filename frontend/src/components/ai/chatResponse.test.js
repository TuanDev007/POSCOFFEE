import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readChatError, readChatResponse } from './chatResponse.js';

function bytes(input, size = 8) {
  const encoded = new TextEncoder().encode(input);
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < encoded.length; i += size) controller.enqueue(encoded.slice(i, i + size));
      controller.close();
    },
  });
}

test('delivers progress and Unicode deltas before the final result', async () => {
  const frames = [{ status: 'Đang tra cứu…' }, { delta: 'Cà phê' }, { result: { text: 'Cà phê', chart: [{ label: 'Hôm nay', value: 2 }] } }];
  const progress = [];
  const result = await readChatResponse(bytes(frames.map(item => JSON.stringify(item)).join('\n'), 1), event => progress.push(event));
  assert.deepEqual(progress, frames.slice(0, 2));
  assert.deepEqual(result, frames[2].result);
});

test('accepts existing JSON responses and reports a stopped or failed stream', async () => {
  assert.deepEqual(await readChatResponse(bytes('{"text":"Xin chào"}'), () => {}), { text: 'Xin chào' });
  await assert.rejects(readChatResponse(bytes('{"delta":"dở dang"}\n'), () => {}), { error: 'Kết nối bị gián đoạn. Hãy thử lại.' });
  await assert.rejects(readChatResponse(bytes('{"error":"Hết ngân sách"}\n'), () => {}), { error: 'Hết ngân sách' });
  assert.equal(await readChatError(bytes('{"error":"Không có quyền"}')), 'Không có quyền');
});
