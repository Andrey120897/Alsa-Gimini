module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(200).send('OK');
  }if (!req.body) {
    return res.status(400).send('Bad Request');
}

  const body = req.body || {};
  const session = body.session || {};
  const request = body.request || {};
  const command = (request.command || '').trim();
  const prevHistory = (body.state && body.state.session && body.state.session.h) || [];

  const reply = (text, endSession = false, history = []) => {
    const cleanText = text.replace(/[*#_`]/g, '').slice(0, 1000);
    let trimmedHistory = history.slice(-4);
    while (JSON.stringify({ h: trimmedHistory }).length > 850 && trimmedHistory.length > 0) {
      trimmedHistory.shift();
    }
    return res.status(200).json({
      version: body.version || '1.0',
      response: {
        text: cleanText,
        end_session: endSession,
      },
      session_state: { h: trimmedHistory },
    });
  };

  if (session.new || !command) {
    return reply('Привет! Gemini на связи. Спрашивай что угодно.');
  }

  if (/^(хватит|выход|выйти|стоп|пока)$/i.test(command)) {
    return reply('До связи!', true);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return reply('Не задан ключ GEMINI_API_KEY в настройках Vercel.');
  }

  const contents = [
    ...prevHistory,
    { role: 'user', parts: [{ text: command }] },
  ];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2600);

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: 'Ты голосовой ассистент в умной колонке. Отвечай по-русски, кратко (2-3 предложения), живым разговорным языком без списков, звёздочек и разметки.'
            }]
          },
          contents,
          generationConfig: {
            maxOutputTokens: 180,
            temperature: 0.7,
          },
        }),
      }
    );

    clearTimeout(timeout);
    const data = await response.json();
    const answer = data?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!answer) {
      return reply('Не получил ответ от нейросети, попробуй спросить иначе.', false, prevHistory);
    }

    const updatedHistory = [
      ...contents,
      { role: 'model', parts: [{ text: answer.slice(0, 220) }] },
    ];

    return reply(answer, false, updatedHistory);
  } catch (err) {
    clearTimeout(timeout);
    return reply('Не успел подумать за три секунды. Сформулируй вопрос покороче.', false, prevHistory);
  }
};
