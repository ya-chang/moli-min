// ModelRouter.ts → router.rs
// OpenAI 兼容 SSE 流式解析：reqwest 流式读取 → 按 data: 行切分 → [DONE] 结束。
// 保留 30 秒请求超时与失败降级（fallback）语义。

use futures_util::StreamExt;
use reqwest::Client;
use serde_json::{json, Value};
use tokio::sync::mpsc::UnboundedSender;
use tokio::time::Duration;

use crate::engine::sampling::SamplingParams;
use crate::store::models;

const FALLBACKS: &[&str] = &[
    "嗯嗯",
    "哈哈",
    "好的呀",
    "这样啊",
    "嗯...让我想想",
    "我明白了",
    "知道了~",
];

#[derive(Debug, Clone)]
pub struct ChatRequest {
    pub messages: Vec<Value>,
    pub provider: String,
    pub model: String,
    pub temperature: f64,
    pub max_tokens: u64,
    pub api_key: Option<String>,
    pub base_url: Option<String>,
    pub sampling: SamplingParams,
}

fn round2(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}

fn endpoint(request: &ChatRequest) -> Result<(String, String), String> {
    // 与 TS 版一致：调用方传入的 apiKey/baseUrl 优先。
    // 自定义中转站（custom）只填 baseUrl、不填 key 也必须可用（本地网关常免密），
    // 因此「只要显式给了 baseUrl」就走直连，不再查全局 provider 表。
    let explicit_base = request.base_url.clone().filter(|value| !value.is_empty());
    let explicit_key = request.api_key.clone().filter(|value| !value.is_empty());
    let (base_url, api_key) = match explicit_base {
        Some(base) => (base, explicit_key.unwrap_or_default()),
        None => {
            let provider = models::get_provider(&request.provider)?;
            (
                provider.base_url,
                explicit_key.unwrap_or(provider.api_key),
            )
        }
    };
    Ok((
        format!("{}/chat/completions", base_url.trim_end_matches('/')),
        api_key,
    ))
}

fn request_body(request: &ChatRequest, stream: bool) -> Value {
    json!({
        "model": request.model,
        "messages": request.messages,
        "temperature": request.sampling.temperature,
        "top_p": round2(request.sampling.top_p),
        "max_tokens": request.max_tokens,
        "frequency_penalty": request.sampling.frequency_penalty,
        "presence_penalty": request.sampling.presence_penalty,
        "stream": stream
    })
}

fn client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|error| error.to_string())
}

/// 解析一行 SSE 文本；返回 (增量内容, 是否收到 [DONE])。
/// 商家之间格式有差异：有的带 `data:` 前缀，有的在末尾补 `\r`，一律容忍。
fn parse_sse_line(line: &str) -> (Option<String>, bool) {
    let Some(data) = line.trim().strip_prefix("data:") else {
        return (None, false);
    };
    let data = data.trim();
    if data.is_empty() {
        return (None, false);
    }
    if data == "[DONE]" {
        return (None, true);
    }
    let Ok(parsed) = serde_json::from_str::<Value>(data) else {
        return (None, false);
    };
    let delta = parsed
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|choices| choices.first())
        .and_then(|choice| choice.get("delta"))
        .and_then(|delta| delta.get("content"))
        .and_then(Value::as_str)
        .filter(|delta| !delta.is_empty())
        .map(|delta| delta.to_string());
    (delta, false)
}

/// 流式调用：每解析出一个 delta 就通过 tx 推送，返回完整文本。
pub async fn chat_stream(
    request: &ChatRequest,
    tx: UnboundedSender<String>,
) -> Result<String, String> {
    let (url, api_key) = endpoint(request)?;
    let response = client()?
        .post(url)
        .header("Content-Type", "application/json")
        .header("Authorization", format!("Bearer {}", api_key))
        .json(&request_body(request, true))
        .send()
        .await
        .map_err(|error| format!("API 调用失败: {}", error))?;

    if !response.status().is_success() {
        let status = response.status();
        let text = response.text().await.unwrap_or_default();
        return Err(format!("API 调用失败: {} {}", status, text));
    }

    let mut stream = response.bytes_stream();
    let mut buffer = String::new();
    let mut full_content = String::new();
    let mut done = false;

    while !done {
        let item = match stream.next().await {
            Some(item) => item.map_err(|error| format!("流式读取失败: {}", error))?,
            None => break,
        };
        buffer.push_str(&String::from_utf8_lossy(&item));

        while let Some(index) = buffer.find('\n') {
            let line: String = buffer[..index].to_string();
            buffer.drain(..=index);
            let (delta, finished) = parse_sse_line(&line);
            if finished {
                done = true;
                break;
            }
            if let Some(delta) = delta {
                full_content.push_str(&delta);
                let _ = tx.send(delta);
            }
        }
    }

    // 审计修复：流的最后一行常常没有结尾换行（有的商家连 [DONE] 都不带 \n），
    // 原实现直接丢掉残留 buffer，最后一段正文会整段丢失。
    if !done && !buffer.trim().is_empty() {
        let (delta, _) = parse_sse_line(&buffer);
        if let Some(delta) = delta {
            full_content.push_str(&delta);
            let _ = tx.send(delta);
        }
    }

    if full_content.is_empty() {
        let fallback = fallback_response();
        let _ = tx.send(fallback.clone());
        return Ok(fallback);
    }
    Ok(full_content)
}

/// 非流式调用；失败后返回降级回复，与 TS 版 getFallbackResponse 对齐。
pub async fn chat(request: &ChatRequest) -> Result<String, String> {
    let (url, api_key) = match endpoint(request) {
        Ok(value) => value,
        Err(_) => return Ok(fallback_response()),
    };
    let response = client()?
        .post(url)
        .header("Content-Type", "application/json")
        .header("Authorization", format!("Bearer {}", api_key))
        .json(&request_body(request, false))
        .send()
        .await;

    match response {
        Ok(response) if response.status().is_success() => {
            let body: Value = response
                .json()
                .await
                .map_err(|error| format!("响应解析失败: {}", error))?;
            let content = body
                .get("choices")
                .and_then(Value::as_array)
                .and_then(|choices| choices.first())
                .and_then(|choice| choice.get("message"))
                .and_then(|message| message.get("content"))
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            if content.is_empty() {
                Ok(fallback_response())
            } else {
                Ok(content)
            }
        }
        Ok(response) => {
            let status = response.status();
            let text = response.text().await.unwrap_or_default();
            eprintln!("[ModelRouter] API 调用最终失败 {} {}", status, text);
            Ok(fallback_response())
        }
        Err(error) => {
            eprintln!("[ModelRouter] API 调用最终失败 {}", error);
            Ok(fallback_response())
        }
    }
}

fn fallback_response() -> String {
    let index = (std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .subsec_nanos() as usize)
        % FALLBACKS.len();
    FALLBACKS[index].to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::engine::sampling::SamplingParams;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    #[tokio::test]
    async fn sse_stream_parses_deltas_and_done() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut request = vec![0u8; 8192];
            let _ = socket.read(&mut request).await.unwrap();
            let body = "data: {\"choices\":[{\"delta\":{\"content\":\"你\"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"好\"}}]}\n\ndata: [DONE]\n\n";
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            socket.write_all(response.as_bytes()).await.unwrap();
        });

        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<String>();
        let request = ChatRequest {
            messages: vec![json!({ "role": "user", "content": "hi" })],
            provider: "custom".to_string(),
            model: "mock".to_string(),
            temperature: 0.7,
            max_tokens: 64,
            api_key: Some("test".to_string()),
            base_url: Some(format!("http://{}", address)),
            sampling: SamplingParams {
                temperature: 0.7,
                top_p: 0.9,
                frequency_penalty: 0.0,
                presence_penalty: 0.0,
            },
        };
        let full = chat_stream(&request, tx).await.unwrap();
        let mut deltas = Vec::new();
        while let Ok(delta) = rx.try_recv() {
            deltas.push(delta);
        }
        assert_eq!(deltas, vec!["你", "好"]);
        assert_eq!(full, "你好");
    }

    #[test]
    fn sse_line_parser_tolerates_crlf_and_plain_text() {
        let (delta, done) = parse_sse_line("data: {\"choices\":[{\"delta\":{\"content\":\"末\"}}]}\r");
        assert_eq!(delta.as_deref(), Some("末"));
        assert!(!done);

        let (delta, done) = parse_sse_line("data: [DONE]\r");
        assert!(delta.is_none());
        assert!(done);

        assert_eq!(parse_sse_line(": keep-alive"), (None, false));
        assert_eq!(parse_sse_line("data: not-json"), (None, false));
    }

    /// 审计回归：最后一行没有结尾换行时，残留 buffer 必须补解析，
    /// 否则末段正文（有时整条回复）会丢。
    #[tokio::test]
    async fn sse_stream_flushes_trailing_line_without_newline() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut request = vec![0u8; 8192];
            let _ = socket.read(&mut request).await.unwrap();
            // 结尾故意不带 \n，也没有 [DONE]
            let body = "data: {\"choices\":[{\"delta\":{\"content\":\"前半\"}}]}\n\ndata: {\"choices\":[{\"delta\":{\"content\":\"后半\"}}]}";
            let response = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{}",
                body.len(),
                body
            );
            socket.write_all(response.as_bytes()).await.unwrap();
        });

        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<String>();
        let request = ChatRequest {
            messages: vec![json!({ "role": "user", "content": "hi" })],
            provider: "custom".to_string(),
            model: "mock".to_string(),
            temperature: 0.7,
            max_tokens: 64,
            api_key: Some("test".to_string()),
            base_url: Some(format!("http://{}", address)),
            sampling: SamplingParams {
                temperature: 0.7,
                top_p: 0.9,
                frequency_penalty: 0.0,
                presence_penalty: 0.0,
            },
        };
        let full = chat_stream(&request, tx).await.unwrap();
        let mut deltas = Vec::new();
        while let Ok(delta) = rx.try_recv() {
            deltas.push(delta);
        }
        assert_eq!(deltas, vec!["前半", "后半"]);
        assert_eq!(full, "前半后半");
    }
}
