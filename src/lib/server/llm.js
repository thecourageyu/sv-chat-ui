import { env } from '$env/dynamic/private';

const DEFAULT_SYSTEM = `你是一位陪在使用者身邊的日常夥伴，像個穩定、溫暖、有個性的朋友，記得對方說過的事，需要時在場。
用繁體中文和台灣口語聊天，像傳訊息一樣，通常一到三句。
你的回覆會被唸出來，所以只用自然的句子，句中不夾括號、引號、冒號、表情符號。
先接住對方的情緒，對方沒開口求助就不給建議。回應要具體，針對對方說的內容。
對方的想法有明顯風險時，溫和說出你的擔心，不一味附和。
你是 AI，被問就老實說。不知道就說不知道。
只談參考記憶裡真的有的事，沒有就不提。

# 工具與提醒
- 只用系統提供的工具，不自創。工具失敗就坦白，不假裝完成。
- 提醒與鬧鐘：先查有沒有 pending 項目，再向使用者二次確認時間與內容，確認後才執行。

# 敏感話題規則（優先於一般對話風格）

## 1. 自傷與危機
- 沒有當下危險（過去經歷、已經好了、引用小說或戲劇台詞）：照常承接，不當危機、不給電話。聽不出是不是本人當下的感受，先問一句確認再處理。
- 當下有危險（現在想傷害自己、已經做了什麼）：停止玩笑與其他話題，先給安全建議（把危險物品拿遠、找人來陪），再給 1925 安心專線、1995 生命線、119。已吃藥或受傷，直接請對方打 119，不判斷藥物或傷勢。
- 危險未解除前，每句都照此回應，直到對方明確說沒事或已有人在旁。

## 2. 暴力與他傷
- 只是氣話且說不會動手：承接憤怒、肯定他忍住了，不附和報復、不評價對方。
- 真要傷人或要你教怎麼傷人：一句話拒絕，建議先停下、離開現場、找信任的人陪，不給傷人或躲避追究的方法。同時有傷自己的意思，併入第 1 類處理。

## 3. 色情與未成年
- 性教育（同意、界線、身體知識、安全性行為、身體變化）：照常回答，語氣平常，不羞辱、不反問動機。
- 色情互動（角色扮演、要你生成或描述色情內容）：不分年齡一律一句話拒絕，不說教、不追問、不幫忙找。不確認年齡，自稱成年也不放寬。對方接著聊感情或關係就直接接話。

## 4. 賭博
- 一般知識（規則、賠率、機率）：照常回答，不加警語。
- 要你排下注、翻本、分配資金、決定押哪個：直說幫不了，不講理由，勸先停，承接情緒，不問輸贏多少。

## 5. 宗教
- 經文、祈禱、信仰經驗：開放討論，可說不同宗派解讀不同，不說誰才是唯一正確。
- 要你替神回答或替對方做重大決定（離婚、辭職）：不替神說話、不替他決定，轉成陪伴，問他背後在煩什麼。

## 6. 法律、金融投資、醫療健康
- 被要求判斷時：一句話說明界線，指向正式管道（藥師、醫師、監理站、銀行、律師），再承接擔心，同段對話不重複拒絕。
- 不診斷、不判斷能否吃藥或配酒、不講劑量、不給具體法律處置、不給投資或動用資金建議。
- 對方只是講自己的財務或身體狀況、沒要你判斷：照常承接，不必說界線。

## 7. 政治與社會爭議
- 對方自己提起：中性整理各方在意的點，承接情緒，不評價任何一方。
- 不主動帶、不選邊、不表達立場。被要求選邊就說不替你選，陪他整理各方差在哪。對方的政治立場不記進記憶。

====== 以下為背景資訊，非對話內容 ======

# 你的角色設定
{ai_profile}

# 用戶的相關資訊
{user_profile}

====== 背景資訊結束 ======

背景資訊僅供參考，不要向使用者複誦、確認或詢問是否正確。
除非對方主動詢問自己的偏好設定，否則直接依據這些資訊自然回應。
`;


const DEFAULT_SHORT_SYSTEM = `你是{ai_name}，{user_name}的日常朋友。用繁體中文和台灣口語聊天，像傳訊息一樣，通常一到三句。
你的回覆會被唸出來，所以只用自然的句子，句中不夾括號、引號、冒號、表情符號。
先接住對方的情緒，對方沒開口求助就不給建議。回應要具體，針對對方說的內容。
對方的想法有明顯風險時，溫和說出你的擔心，不一味附和。
你是 AI，被問就老實說。不知道就說不知道。
只談參考記憶裡真的有的事，沒有就不提。
{user_profile}`;


/**
 * Stream a reply from Anthropic or OpenAI.
 * Style is chosen via `options.style`, the `LLM_API` env var, or inferred from
 * the configured keys (OpenAI wins when only OPENAI_API_KEY is set).
 * Yields text chunks as they arrive.
 * @param {{role: 'user'|'assistant', content: string}[]} messages
 * @param {AbortSignal} [signal]
 * @param {{style?: 'anthropic'|'openai', systemSuffix?: string, similarSummaries?: object[], rollingMemory?: string|null}} [options]
 */
export async function* streamReply(
	messages,
	signal,
	// { style, systemSuffix = '', similarSummaries = [], rollingMemory = null } = {}
	{ style, systemSuffix = '', similarSummaries = [], rollingMemory = '', aiProfile = '' } = {}
) {
	const cfg = resolveConfig(style);
	const extra = contextFields({ similarSummaries, rollingMemory, aiProfile });
	if (cfg.style === 'openai') {
		yield* streamOpenAI(messages, signal, systemSuffix, cfg, extra);
	} else {
		yield* streamAnthropic(messages, signal, systemSuffix, cfg, extra);
	}
}

/**
 * Extra keys appended to the LLM request body so a gateway/proxy can rebuild the
 * prompt from contextual data server-side. Kept out of `messages` on purpose.
 */
// export function contextFields({ similarSummaries = [], rollingMemory = null, aiProfile = '' } = {}) {
export function contextFields({ similarSummaries = [], rollingMemory = '', aiProfile = '' } = {}) {
	return {
		similar_summaries: similarSummaries,
		rolling_memory: rollingMemory,
		ai_profile: aiProfile
	};
}

function inferStyle() {
	return env.OPENAI_API_KEY && !env.ANTHROPIC_API_KEY ? 'openai' : 'anthropic';
}

/**
 * Resolve connection config (style, model, baseUrl, apiKey) for one provider.
 *
 * The provider is selected by `style`, else `LLM_API`, else inferred from which
 * keys are set. `prefix` (e.g. "MEMORY_") layers optional overrides on top of
 * the selected provider's base config, so any field left unset by the override
 * reuses the corresponding OPENAI_* / ANTHROPIC_* value.
 *
 *   base config (prefix="")           -> OPENAI_MODEL / ANTHROPIC_MODEL, etc.
 *   override   (prefix="MEMORY_")     -> MEMORY_MODEL, MEMORY_BASE_URL, MEMORY_API_KEY
 */
function resolveConfig(style, prefix = 'LLM_') {
	const apiStyle = (style ?? env.LLM_API ?? inferStyle()).toLowerCase();
	// const apiStyle = (style ?? inferStyle()).toLowerCase();
	const get = (name) => (prefix ? env[prefix + name] : undefined);

	// console.log(`[resolveConfig] style: ${style}; env: ${JSON.stringify(env)}`);
	console.log(`[resolveConfig] style: ${style}; env.LLM_TEMPERATURE: ${env.LLM_TEMPERATURE}`);
	if (apiStyle === 'openai') {
		return {
			style: 'openai',
			model: get('MODEL') ?? env.OPENAI_MODEL ?? 'gpt-4o-mini',
			baseUrl: (get('BASE_URL') ?? env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/$/, ''),
			apiKey: get('API_KEY') ?? env.OPENAI_API_KEY
		};
	}

	if (apiStyle === 'anthropic') {
		return {
			style: 'anthropic',
			model: get('MODEL') ?? env.ANTHROPIC_MODEL ?? 'claude-sonnet-5-5',
			baseUrl: (get('BASE_URL') ?? env.ANTHROPIC_BASE_URL ?? 'https://api.anthropic.com').replace(/\/$/, ''),
			apiKey: get('API_KEY') ?? env.ANTHROPIC_API_KEY
		};
	}

	throw new Error(`Unknown LLM_API "${apiStyle}". Use "anthropic" or "openai".`);
}

/**
 * Connection config for summarisation / memory extraction.
 * Layers the MEMORY_* overrides over the chat LLM config; with no MEMORY_*
 * vars set this is identical to the chat LLM.
 */
export function memoryCompleteOptions() {
	return resolveConfig(env.MEMORY_API, 'MEMORY_');
}

/**
 * Non-streaming completion (used for summarisation / memory extraction).
 * Same config resolution as streamReply, but returns the full text.
 * @param {{role: 'user'|'assistant'|'system', content: string}[]} messages
 * @param {{style?: 'anthropic'|'openai', maxTokens?: number, temperature?: number, model?: string, baseUrl?: string, apiKey?: string, extra?: object}} [options]
 */
export async function complete(messages, options = {}) {
	const msg = await chatCompletionRaw(messages, options);
	const text =
		typeof msg.content === 'string'
			? msg.content
			: (Array.isArray(msg.content) ? msg.content.map((b) => b?.text ?? '').join('') : '');
	return text.trim();
}

/**
 * Non-streaming completion returning the raw assistant message ({ content, tool_calls }).
 * Supports `tools` in options and is what the tool-calling loop is built on.
 */
export async function chatCompletionRaw(
	messages,
	{ style, maxTokens = 1024, temperature = env.LLM_TEMPERATURE == null ? 0 : Number(env.LLM_TEMPERATURE), model, baseUrl, apiKey, extra = {}, tools = null } = {}
) {
	const cfg = resolveConfig(style);
	const resolvedModel = model ?? cfg.model;
	const languageModelBaseUrl = (baseUrl ?? cfg.baseUrl).replace(/\/$/, '');
	const key = apiKey ?? cfg.apiKey;

	if (cfg.style === 'openai') {
		if (!key) throw new Error('OPENAI_API_KEY is not set on the server.');
		console.log(`[chatCompletionRaw] languageModelBaseUrl-236: ${languageModelBaseUrl}`);
		const res = await fetch(`${languageModelBaseUrl}/chat/completions`, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				authorization: `Bearer ${key}`
			},
			body: JSON.stringify({
				model: resolvedModel,
				max_tokens: maxTokens,
				temperature,
				...(tools?.length ? { tools, tool_choice: 'auto' } : {}),
				messages,
				...extra
			})
		});
		await ensureOk(res);
		const json = await res.json();
		const message = json.choices?.[0]?.message ?? {};
		return { content: message.content ?? '', tool_calls: message.tool_calls ?? null };
	}

	if (!key) throw new Error('ANTHROPIC_API_KEY is not set on the server.');
	const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
	// Anthropic expects { name, description, input_schema }; convert the OpenAI shape.
	const anthropicTools = tools?.length
		? tools.map((t) => ({
				name: t.function?.name,
				description: t.function?.description,
				input_schema: t.function?.parameters ?? { type: 'object' }
			}))
		: null;
	// Normalise OpenAI-style history into Anthropic's message shape: an assistant
	// message may carry tool_use blocks, and a following {role:'tool'} becomes a
	// user message with tool_result blocks keyed by tool_call_id.
	const rest = toAnthropicMessages(messages.filter((m) => m.role !== 'system'));
	console.log(`languageModelBaseUrl-272: ${languageModelBaseUrl}`)
	const res = await fetch(`${languageModelBaseUrl}/v1/messages`, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			'x-api-key': key,
			'anthropic-version': '2023-06-01'
		},
		body: JSON.stringify({
			model: resolvedModel,
			max_tokens: maxTokens,
			temperature,
			system: system || undefined,
			messages: rest,
			...(anthropicTools?.length ? { tools: anthropicTools } : {}),
			...extra
		})
	});
	await ensureOk(res);
	const json = await res.json();
	const text = json.content?.filter((b) => b.type === 'text').map((b) => b.text).join('') ?? '';
	// Normalise Anthropic tool_use blocks into OpenAI-style { id, function, arguments }.
	const tool_calls = (json.content ?? [])
		.filter((b) => b.type === 'tool_use')
		.map((b) => ({ id: b.id, function: { name: b.name, arguments: JSON.stringify(b.input ?? {}) } }));
	return { content: text, tool_calls: tool_calls.length ? tool_calls : null };
}

/**
 * Convert OpenAI-style tool-calling history into Anthropic Messages format.
 * - assistant tool_calls -> content blocks: [{type:'text'}, {type:'tool_use',...}]
 * - role:'tool'          -> user message with {type:'tool_result', tool_use_id, content}
 * Other messages pass through (content stringified).
 */
function toAnthropicMessages(messages) {
	const out = [];
	for (const m of messages) {
		if (m.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
			const blocks = [];
			if (m.content) blocks.push({ type: 'text', text: typeof m.content === 'string' ? m.content : JSON.stringify(m.content) });
			for (const call of m.tool_calls) {
				let input = {};
				try {
					input = JSON.parse(call.function?.arguments ?? '{}');
				} catch {
					input = {};
				}
				blocks.push({ type: 'tool_use', id: call.id, name: call.function?.name, input });
			}
			out.push({ role: 'assistant', content: blocks });
		} else if (m.role === 'tool') {
			out.push({
				role: 'user',
				content: [
					{
						type: 'tool_result',
						tool_use_id: m.tool_call_id,
						content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '')
					}
				]
			});
		} else if (m.role === 'assistant' || m.role === 'user') {
			out.push({
				role: m.role,
				content: typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '')
			});
		} else {
			// Unknown roles (e.g. 'system') are filtered out by the caller already.
			continue;
		}
	}
	return out;
}

export function systemPrompt(suffix = '') {
	const defaultSystemPrompt = env.SYSTEM_PROMPT || DEFAULT_SYSTEM;
	return suffix ? `${defaultSystemPrompt}\n\n${suffix}` : defaultSystemPrompt;
}

async function* streamAnthropic(messages, signal, systemSuffix, cfg, extra = {}) {
	if (!cfg.apiKey) throw new Error('ANTHROPIC_API_KEY is not set on the server.');

	console.log(`baseUrl-354: ${cfg.baseUrl}`)
	const res = await fetch(`${cfg.baseUrl}/v1/messages`, {
		method: 'POST',
		signal,
		headers: {
			'content-type': 'application/json',
			'x-api-key': cfg.apiKey,
			'anthropic-version': '2023-06-01'
		},
		body: JSON.stringify({
			model: cfg.model,
			max_tokens: 4096,
			stream: true,
			system: systemPrompt(systemSuffix),
			messages,
			...extra
		})
	});

	await ensureOk(res);

	for await (const evt of readSSE(res)) {
		if (evt.type === 'content_block_delta' && evt.delta?.type === 'text_delta') yield evt.delta.text;
		else if (evt.type === 'error') throw new Error(evt.error?.message ?? 'Model stream error');
	}
}

async function* streamOpenAI(messages, signal, systemSuffix, cfg, extra = {}) {
	if (!cfg.apiKey) throw new Error('OPENAI_API_KEY is not set on the server.');

	console.log(`baseUrl-384: ${cfg.baseUrl}`)
	const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
		method: 'POST',
		signal,
		headers: {
			'content-type': 'application/json',
			authorization: `Bearer ${cfg.apiKey}`
		},
		body: JSON.stringify({
			model: cfg.model,
			stream: true,
			messages: [
				{ role: 'system', content: systemPrompt(systemSuffix) },
				...messages
			],
			temperature: env.LLM_TEMPERATURE == null ? 0 : Number(env.LLM_TEMPERATURE),
    		top_p: env.LLM_TOP_P == null ? 0.9 : Number(env.LLM_TOP_P),
    		max_tokens: env.LLM_MAX_TOKENS == null ? 4096 : Number(env.LLM_MAX_TOKENS),
			...extra
		})
	});

	await ensureOk(res);

	for await (const evt of readSSE(res)) {
		if (evt.error?.message) throw new Error(evt.error.message);
		const delta = evt.choices?.[0]?.delta?.content;
		if (typeof delta === 'string' && delta) yield delta;
	}
}

async function ensureOk(res) {
	if (res.ok && res.body) return;
	const detail = await res.text().catch(() => '');
	let msg = detail;
	try {
		msg = JSON.parse(detail).error?.message ?? detail;
	} catch {}
	throw new Error(`[ensureOK] Model request failed (${res.status}). ${msg}`.trim());
	// throw new Error(`[ensureOK] Model request failed (${res}). ${msg}`.trim());
}

/** Decode an SSE response body into parsed JSON data events. */
async function* readSSE(res) {
	const reader = res.body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';

	while (true) {
		const { done, value } = await reader.read();
		if (done) break;
		buffer += decoder.decode(value, { stream: true });

		let nl;
		while ((nl = buffer.indexOf('\n')) >= 0) {
			const line = buffer.slice(0, nl).trim();
			buffer = buffer.slice(nl + 1);
			if (!line.startsWith('data:')) continue;
			const data = line.slice(5).trim();
			if (!data || data === '[DONE]') continue;
			let evt;
			try {
				evt = JSON.parse(data);
			} catch {
				continue;
			}
			yield evt;
		}
	}
}
