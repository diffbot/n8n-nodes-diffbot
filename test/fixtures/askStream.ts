const chunk = (content: string) => `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}`;

export const ASK_STREAM = [
	chunk('<think>reasoning</think>'),
	chunk('Diffbot '),
	chunk('is a Knowledge Graph company.'),
	'data: not-json',
	'data: [DONE]',
	'',
].join('\n\n');
