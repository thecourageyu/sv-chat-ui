import { env } from '$env/dynamic/private';
import assert from "node:assert";

import { error } from '@sveltejs/kit';
import { getChat, getMessages, addMessage, getLatestMemory, getActiveProfileContent } from '$lib/server/db.js';
import { streamReply } from '$lib/server/llm.js';
// import { retrieveMemories, retrieveSimilarSummaries, retrieveLatestMemories } from '$lib/server/memory.js';
import { retrieveSimilarSummaries } from '$lib/server/memory.js';
import { listTools, runToolLoop } from '$lib/server/tools.js';


const parsed = parseFloat(env.SUMMARY_SIMILARITY_THRESHOLD ?? '');
const limit = parseInt(env.RETRIEVE_SUMMARIES_LIMIT ?? '3');
const SIMILARITY_THRESHOLD = Number.isFinite(parsed) ? parsed : 0.95;


/**
 * Send a message and stream the model's reply as plain text.
 * Body: { content? } — omit content to (re)generate a reply to the last user message.
 * If the model fails mid-stream, the stream ends with "\u0000<error message>".
 */
export async function POST({ params, request, locals }) {
	const chat = getChat(params.id, locals.user.id);
	if (!chat) error(404, 'Chat not found');

	const { content } = await request.json().catch(() => ({}));
	const text = typeof content === 'string' ? content.trim() : '';
	if (text) addMessage(chat.id, 'user', text);

	const history = getMessages(chat.id);
	if (history.at(-1)?.role !== 'user') error(400, 'Nothing to reply to');

	const enc = new TextEncoder();
	let cancelled = false;
	const ac = new AbortController();

	const stream = new ReadableStream({
		async start(controller) {
			let full = '';
			try {
				let suffix = '';
				let similarSummaries = [];
				let rollingMemory = null;
				const aiProfile = getActiveProfileContent(locals.user.id);
				try {
					const lastUser = [...history].reverse().find((m) => m.role === 'user')?.content ?? '';
					// const memories = await retrieveMemories(locals.user.id, lastUser, 5);
					// if (memories.length) {
					// 	suffix =
					// 		'Relevant information you remember about the user (use it if helpful):\n' +
					// 		memories.map((m) => `- ${m.content}`).join('\n');
					// }

					// Passed to the LLM gateway as raw keys (not baked into the
					// prompt here) so it can rebuild the context itself.
					similarSummaries = await retrieveSimilarSummaries(locals.user.id, lastUser, limit);
					// const rolling = getLatestSummary(locals.user.id, 'rolling');
					// rollingMemory = rolling?.content ?? null;

					rollingMemory = await getLatestMemory(locals.user.id);

				} catch (err){
					// Context retrieval is best-effort: never block a reply on it.
					console.error('[server.js] Error details:', err);
					console.error('Failed to retrieve memories or summaries for context:\n(1) similarSummaries:\n', similarSummaries);
					console.error('\n(2) rollingMemory:\n', rollingMemory);
					
				}

				// for await (const chunk of streamReply(history, ac.signal, { systemSuffix: suffix, similarSummaries, rollingMemory })) {
				const tools = listTools();
				// if (tools.length) {
				// 	// With tools configured, resolve the reply through the tool loop,
				// 	// then stream the final answer as a single chunk.
				// 	const { content: finalAnswer, toolResults } = await runToolLoop({
				// 		messages: history,
				// 		system: suffix,
				// 		context: { similarSummaries, rollingMemory, aiProfile }
				// 	});
				// 	if (toolResults.length) {
				// 		// Optional: append a compact tool trace for transparency.
				// 		// finalAnswer += '\n\n<!-- tool calls: ' + toolResults.map((t) => t.name).join(', ') + ' -->';
				// 	}
				// 	full = finalAnswer;
				// 	if (!cancelled) controller.enqueue(enc.encode(finalAnswer));
				// } else {


				similarSummaries = similarSummaries.filter((s) => s.similarity >= SIMILARITY_THRESHOLD);
				console.log("[api.chats.[id].messages.+server.js] 對話摘要保留:", similarSummaries.map((s) => ({ similarity: s.similarity, content: s.content })));
				// assert(
				// 	similarSummaries.every((s) => s.similarity > SIMILARITY_THRESHOLD),
				// 	"仍有低於門檻的項目"
				// );
				for await (const chunk of streamReply(history, ac.signal, { systemSuffix: suffix, similarSummaries, rollingMemory, aiProfile })) {
					full += chunk;
					if (!cancelled) controller.enqueue(enc.encode(chunk));
				}
				// }
			} catch (e) {
				if (!cancelled) controller.enqueue(enc.encode('\u0000' + (e?.message ?? 'Something went wrong')));
			} finally {
				if (full.trim()) addMessage(chat.id, 'assistant', full);
				if (!cancelled) controller.close();
			}
		},
		cancel() {
			cancelled = true;
			ac.abort(); // user pressed Stop: keep what was generated so far
		}
	});

	return new Response(stream, {
		headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-cache' }
	});
}
