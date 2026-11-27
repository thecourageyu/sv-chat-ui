# Claude-style Chat (SvelteKit + SQLite)

Login, chat sessions, streaming model replies, all stored in SQLite. Includes
chat summarisation and long-term memory with vector search (via [sqlite-vec](https://github.com/asg017/sqlite-vec)).

## Run
```bash
npm install
cp .env.example .env     # add ANTHROPIC_API_KEY (and embedding settings)
npm run dev              # http://localhost:5173
```
Production: `npm run build && node --env-file=.env build`.

## Layout
- `src/lib/server/db.js` – SQLite schema + queries (users, sessions, chats, messages, summaries, memories)
- `src/lib/server/auth.js` – bcrypt passwords, hashed session tokens in an httpOnly cookie
- `src/lib/server/llm.js` – streams from the Anthropic Messages API (or OpenAI)
- `src/lib/server/embeddings.js` – calls your embedding API (spec below)
- `src/lib/server/memory.js` – summarisation + memory extraction + retrieval
- `src/lib/server/tools.js` – external tool registry + the model tool-calling loop
- `src/hooks.server.js` – guards every route; `/api/*` returns 401 when signed out
- `src/routes/login` – sign in / create account (set `ALLOW_REGISTRATION=false` to close sign-ups)
- `src/routes/(app)` – sidebar, home composer, `chat/[id]` session page, `memory` page, `profile` page
- `src/lib/Chat.svelte` – streaming UI, Stop, Retry, markdown rendering

## AI profile (persona)
The **✦ AI profile** page (`/profile`) lets you create, edit, and delete assistant personas,
stored in the `ai_profiles` SQLite table (one per account). Mark one profile as **使用中**
(active); its content is injected into the system prompt's `{ai_profile}` placeholder (sent to
the LLM gateway as the `ai_profile` body key, alongside `similar_summaries` and `rolling_memory`).

## Summaries & long-term memory
Two buttons on the **☘ Memory & summaries** page (`/memory`): **Summarise** and **Extract memories**.

- **Summarise** → sends today's conversation for the selected chat to the LLM, embeds the reply, and stores it in `chat_summaries` + `summary_vec`.
- **Extract memories** → sends the user's last-7-days summaries to the LLM, embeds the extracted facts, and stores them in `memories` + `memory_vec`.

Both LLM calls also receive the 10 summaries most similar to the current question plus the latest
memory as prompt context, so the gateway can rebuild its own prompt from them. On every subsequent
reply the same context is injected (best-effort — a failure never blocks the reply).

## External tools (model tool calling)
The model can call external tools and receive their results back. Tool schemas live in
`data/tools.json` (override the path with `TOOLS_FILE`) and are editable via the API below —
each tool's `parameters` is a JSON Schema object, so you can adjust the schema freely.

```json
{
  "name": "get_weather",
  "description": "Get current weather for a city",
  "endpoint": "GET https://api.example.com/weather?city={city}",
  "headers": { "Authorization": "Bearer ..." },
  "parameters": {
    "type": "object",
    "properties": { "city": { "type": "string", "description": "City name" } },
    "required": ["city"]
  }
}
```

- `endpoint` is `"METHOD URL"`; `{arg}` placeholders are substituted from the arguments the model
  supplies (unused `parameters` need not appear in the URL).
- When a chat reply runs, `src/lib/server/tools.js` sends the tool schemas to the LLM and enters a
  loop (bounded by `TOOL_MAX_ROUNDS`, default 4): model → tool call → execute → feed `role: tool`
  results back → model answers or calls again. The final answer is streamed to the client as usual.
- Tool arguments are sent as JSON to the endpoint; the endpoint's response body is returned verbatim
  to the model. A non-2xx status or HTTP error throws and is surfaced in the reply.

## Embedding API spec
Your embedding server must expose one endpoint:

```
POST {EMBEDDING_BASE_URL}/v1/embeddings
content-type: application/json
authorization: Bearer {EMBEDDING_API_KEY}   # header omitted when no key is set

Request:  { "input": string | string[], "model": string }
Response: { "data": [ { "index": number, "embedding": number[] }, ... ] }
```

- `input` may be a single string or an array; `data` must have one entry per input.
- `EMBEDDING_DIM` in `.env` must match your model's output dimension (it fixes the vec0 vector column at first creation).

## API (cookie auth)
| Method | Path | Purpose |
|---|---|---|
| GET | `/api/chats` | list chats |
| POST | `/api/chats` | create `{content?}` |
| GET / PATCH / DELETE | `/api/chats/:id` | read / rename `{title}` / delete |
| POST | `/api/chats/:id/messages` | send `{content?}`, streams the reply as text |
| POST | `/api/chats/:id/summarize` | summarise the chat + store summary embedding |
| POST | `/api/chats/:id/memories` | extract + store long-term memories |
| GET | `/api/memories` | list stored memories |
| DELETE | `/api/memories/:id` | delete one memory |
| GET | `/api/tools` | list registered tools |
| POST | `/api/tools` | create/update a tool (schema below) |
| GET / DELETE | `/api/tools/:name` | read / delete one tool |
| POST | `/api/tools/run` | execute one tool: `{name, args}` → its HTTP response |
| GET | `/api/profiles` | list AI profiles |
| POST | `/api/profiles` | create `{name?, content?, isActive?}` |
| GET / PATCH / DELETE | `/api/profiles/:id` | read / update `{name?, content?, isActive?}` / delete a profile |
| POST | `/api/profiles/activate` | set active profile: `{id}` (`id` null clears) |


<a href="https://nodejs.org/en/download"><h2>NodeJS download</h2></a>

``` 
# Download and install nvm:
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.41.0/install.sh | bash

# in lieu of restarting the shell
\. "$HOME/.nvm/nvm.sh"

# Download and install Node.js:
nvm install 24

# Verify the Node.js version:
node -v # Should print "v24.22.2".

# Verify npm version:
npm -v # Should print "11.19.1".
```


## Nginx (Ubuntu / Debian)

- Install nginx
```
sudo apt update
sudo apt install -y nginx
```

- 啟動並設為開機自動執行，看到 active (running) 就表示成功，按 q 離開。
```
sudo systemctl enable --now nginx
sudo systemctl status nginx
```

- 若在 k8s 環境 (或無 systemctl)
``` 
# 檢查設定
nginx -t

# 啟動（背景模式）
nginx

# 重載設定（取代 systemctl reload nginx）
nginx -s reload

# 停止
nginx -s stop
```

- 本機測試 (應該會看到 HTTP/1.1 200 OK)
```
curl -I http://localhost
```

- 防火牆（如果有用 ufw）
先放行 SSH，避免把自己鎖在外面：
```
sudo ufw allow 22/tcp
sudo ufw allow 80,443/tcp
sudo ufw enable
sudo ufw status
```

- 外部測試
利用其他裝置開啟 http://公網IP，應該會看到 Welcome to nginx 頁面。
看不到的話，通常是路由器或雲端安全群組沒有開放 80 port。

- 建立網站資料夾與測試頁
```
sudo mkdir -p /var/www/myapp
echo "<h1>Hello from myapp</h1>" | sudo tee /var/www/myapp/index.html
sudo chown -R www-data:www-data /var/www/myapp
```

## Build web service

- 設置 base path 及打包網頁
```
sudo nano /etc/nginx/sites-available/yzk
```

- 建立網站設定檔（先只做 HTTP，HTTPS 之後再加）

nginx /etc/nginx/sites-available/slm-llm-testing

```nginx
server {
    listen 80;
    server_name service.com;

    # root /var/www/build;
    # index index.html;  # svelteKit 用 node 啟動 非靜態頁面

    location /website/slm-llm-testing/ {
        # try_files $uri $uri/ /index.html;

        proxy_pass http://127.0.0.1:3000;   # 不加結尾斜線，完整路徑原樣傳給 node
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_connect_timeout 10s;
        proxy_send_timeout    300s;
        proxy_read_timeout    300s;   # 依 LLM 最長回應時間調整

        proxy_buffering off;          # 串流 (SSE) 回應需要,否則會被 nginx 暫存
    }

    
}
```

- 若是 Ingress (k8s) 拿掉前綴, 把前綴補在 proxy_pass, base path 仍然要加

```nginx
server {
    listen 80;
    server_name service.com _;

    location / {
        # try_files $uri $uri/ /index.html;

        proxy_pass http://127.0.0.1:3000/website/slm-llm-testing/;  # 加結尾斜線 
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        proxy_connect_timeout 10s;
        proxy_send_timeout    300s;
        proxy_read_timeout    300s;   # 依 LLM 最長回應時間調整

        proxy_buffering off;          # 串流 (SSE) 回應需要,否則會被 nginx 暫存
    }

}
```

可以打開 /etc/nginx/nginx.conf 查找 include 的位置如 

``` nginx
http {
        include /etc/nginx/conf.d/*.conf;
        include /etc/nginx/sites-enabled/*;
}
```

將 nginx.conf (只有 server {...} 區塊) 放置 include 的位置即可

- 啟用並重載：

```
sudo ln -s /etc/nginx/sites-available/slm-llm-testing /etc/nginx/sites-enabled/
sudo rm /etc/nginx/sites-enabled/default
sudo nginx -s reload  # 若無 systemctl
sudo systemctl reload nginx
sudo nginx -t
grep -n "sites-enabled\|conf.d" /etc/nginx/nginx.conf
```

nginx -t 必須顯示 syntax is ok 和 test is successful，再重載。



- 前端框架，若非僅有 domain name 還需要加上 base path 

vite.config.js
``` 
export default defineConfig({
  plugins: [
    sveltekit(),
  ],
  base: '/website/slm-llm-testing/', 
  server: { host: true, allowedHosts: true }
});
```

但 svelteKit 使用 svelte.config.js 設定，vite.config.js 的 base 可以刪除
```
export default {
	preprocess: vitePreprocess(),
	kit: { 
		adapter: adapter(),
		paths: {
			base: '/website/slm-llm-testing',   // 開頭有 /，結尾沒有 /
		},
	}
};
```

- build 並進行本機驗證
```
npm run build
```


再將 build 目錄搬到 /var/www/slm-llm-testing, /opt/slm-llm-testing, ... (不限制, node 能編譯, nginx location 設定好即可), 

```
/var/www/slm-llm-testing/
├── build/              ← npm run build 的輸出
├── node_modules/       ← 只裝 production 依賴即可
├── package.json
└── package-lock.json
```

svelte 還必須將 package.json, package-lock.json 一同打包並重新在該目錄下載依賴的套件

```
sudo mkdir -p /var/www/slm-llm-testing
sudo cp -r build package.json package-lock.json /var/www/slm-llm-testing/
sudo cp .env /var/www/slm-llm-testing/
cd /var/www/slm-llm-testing
sudo npm ci --omit=dev
```

## Start the web service
node 實際上只收到 nginx 轉過來的請求 (反向代理)，如 http://127.0.0.1:3000，不知道外面用戶是用 ORIGIN 連進來的。

瀏覽器訪問 http://localhost:3000 測試 (HOST=127.0.0.1 只監聽本機迴路 loopback)
```
ORIGIN=http://localhost:3000 HOST=127.0.0.1 PORT=3000 node --env-file=.env build
```
瀏覽器訪問 http://service.com 測試 (HOST=0.0.0.0 監聽所有所有網路介面)
```
ORIGIN=http://service.com HOST=0.0.0.0 PORT=3000 node --env-file=.env build
```
不寫死 ORIGIN
```
PROTOCOL_HEADER=x-forwarded-proto HOST_HEADER=x-forwarded-host node build
```

- 驗證

重新整理 http://你的公網IP 或 http://你的網域，應該會看到 Hello from myapp。

- 若要調整 paths.base, 找出哪些檔案內的路徑需要更新
grep -rn 'href="/' src/
grep -rn "goto(" src/
grep -rn "fetch(" src/
grep -rn "redirect(" src/

-
curl -I http://127.0.0.1/website/slm-llm-testing/login

tail -f /var/log/nginx/access.log

nginx -T 2>/dev/null | grep -nE "server_name|listen|location|proxy_pass"


檢驗 node fetch 能否呼叫到 API
node -e "fetch('http://service-test.ai-infra.aicoe.efoxconn.com/companion-models/chat-model/v1/models').then(async r=>console.log(r.status, await r.text())).catch(e=>console.error(e.message, e.cause))"


- WebUI 部屬 (nohup)

ORIGIN=http://service.ai-infra.aicoe.efoxconn.com HOST=0.0.0.0 PORT=3000 nohup node --env-file=.env build >> web.log &
ORIGIN=http://localhost:9876 HOST=127.0.0.1 PORT=9876 nohup node --env-file=.env build >> web_local.log &
