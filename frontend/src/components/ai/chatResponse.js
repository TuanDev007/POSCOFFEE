async function readBody(body) {
  if (body?.getReader) return new Response(body).json();
  return body;
}

export async function readChatError(error) {
  try {
    return (await readBody(error))?.error || 'Chưa nhận được câu trả lời.';
  } catch {
    return 'Chưa nhận được câu trả lời.';
  }
}

export async function readChatResponse(body, onProgress) {
  if (!body?.getReader) return body;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let result;
  let interrupted = true;

  function consume(line) {
    if (!line.trim()) return;
    const event = JSON.parse(line);
    if (event.error) throw event;
    if (event.result) result = event.result;
    else if (typeof event.delta === 'string' || typeof event.status === 'string') onProgress(event);
    else if (typeof event.text === 'string') result = event;
  }

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      const lastBreak = buffer.lastIndexOf('\n');
      if (lastBreak < 0) continue;
      for (const line of buffer.slice(0, lastBreak).split('\n')) consume(line);
      buffer = buffer.slice(lastBreak + 1);
    }
    if (buffer.trim()) {
      // Older backends can send ordinary JSON instead of NDJSON.
      if (!result) consume(buffer);
    }
    interrupted = false;
  } finally {
    if (interrupted) await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  if (!result) throw { error: 'Kết nối bị gián đoạn. Hãy thử lại.' };
  return result;
}
