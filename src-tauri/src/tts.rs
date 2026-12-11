// TTS 语音服务（2.0）：默认 Windows SAPI 系统语音（PowerShell System.Speech，开箱即用），
// 可选云端 TTS（OpenAI 兼容 /audio/speech，服务商外置自填 Key）。
// 安全约定：朗读文本经 Base64 环境变量传给 PowerShell 子进程，杜绝命令注入；
// apiKey 只存在本机 settings.json，绝不进仓库、不进角色分享包。

use std::process::{Child, Command, Stdio};
use std::sync::Mutex;

use base64::Engine;
use serde::Deserialize;
use serde_json::{json, Value};

// ---------- 配置模型 ----------

#[derive(Debug, Clone, Default, Deserialize, PartialEq)]
pub struct CloudTtsConfig {
    #[serde(rename = "baseUrl", default)]
    pub base_url: String,
    #[serde(rename = "apiKey", default)]
    pub api_key: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub voice: String,
}

#[derive(Debug, Clone, Deserialize, PartialEq)]
pub struct TtsConfig {
    /// "sapi"（默认）或 "cloud"
    #[serde(default = "default_provider")]
    pub provider: String,
    /// 全局默认音色（SAPI 音色名或云端 voice id），空串 = 跟随系统默认
    #[serde(default)]
    pub voice: String,
    /// 语速，SAPI 刻度 -10..=10
    #[serde(default)]
    pub rate: i32,
    #[serde(rename = "autoRead", default)]
    pub auto_read: bool,
    #[serde(default)]
    pub cloud: CloudTtsConfig,
}

fn default_provider() -> String {
    "sapi".to_string()
}

impl Default for TtsConfig {
    fn default() -> Self {
        Self {
            provider: default_provider(),
            voice: String::new(),
            rate: 0,
            auto_read: false,
            cloud: CloudTtsConfig::default(),
        }
    }
}

impl TtsConfig {
    /// 从 settings.json 里取 tts 块解析；缺块或解析失败都回默认值（不阻断朗读）。
    pub fn from_settings(settings: &Value) -> TtsConfig {
        settings
            .get("tts")
            .cloned()
            .and_then(|block| serde_json::from_value(block).ok())
            .unwrap_or_default()
    }
}

/// 角色级配置（音色/语速/模型可覆盖全局），合并后的最终朗读参数。
#[derive(Debug, Clone, PartialEq)]
pub struct ResolvedVoice {
    pub provider: String,
    pub voice: String,
    pub rate: i32,
    pub model: String,
}

/// 合并优先级：角色配置 > 全局 tts 配置 > 系统默认。rate 统一夹到 -10..=10。
pub fn resolve(
    tts: &TtsConfig,
    character_voice: &str,
    character_rate: Option<i32>,
    character_model: Option<&str>,
) -> ResolvedVoice {
    let voice = if !character_voice.trim().is_empty() {
        character_voice.trim().to_string()
    } else {
        tts.voice.trim().to_string()
    };
    let rate = character_rate.unwrap_or(tts.rate).clamp(-10, 10);
    let model = character_model
        .map(str::trim)
        .filter(|m| !m.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| tts.cloud.model.trim().to_string());
    ResolvedVoice {
        provider: tts.provider.clone(),
        voice,
        rate,
        model,
    }
}

/// 云端语速换算：SAPI 刻度 -10..=10 → speed 0.5..=1.5（OpenAI 兼容接口 0.25..4.0 的子集）。
pub fn rate_to_speed(rate: i32) -> f64 {
    1.0 + (rate.clamp(-10, 10) as f64) * 0.05
}

/// 云端 /audio/speech 请求体（OpenAI 兼容：model / voice / input / speed / response_format）。
pub fn cloud_request_body(model: &str, voice: &str, text: &str, rate: i32) -> Value {
    json!({
        "model": model,
        "voice": voice,
        "input": text,
        "speed": rate_to_speed(rate),
        "response_format": "mp3",
    })
}

// ---------- SAPI（系统语音）----------

/// 固定脚本文本：所有输入走环境变量，脚本里不做任何字符串拼接。
const SAPI_SCRIPT: &str = r#"
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
if ($env:XUYU_TTS_VOICE) {
  try { $s.SelectVoice($env:XUYU_TTS_VOICE) } catch { }
}
$rate = 0
if ($env:XUYU_TTS_RATE) { [void][int]::TryParse($env:XUYU_TTS_RATE, [ref]$rate) }
if ($rate -lt -10) { $rate = -10 }
if ($rate -gt 10) { $rate = 10 }
$s.Rate = $rate
$text = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String($env:XUYU_TTS_TEXT))
$s.Speak($text)
"#;

const VOICES_SCRIPT: &str = r#"
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.GetInstalledVoices() | ForEach-Object {
  $v = $_.VoiceInfo
  Write-Output ($v.Name + '|' + $v.Culture.Name)
}
"#;

static SPEAKER: Mutex<Option<Child>> = Mutex::new(None);

fn encode_utf16le_base64(text: &str) -> String {
    let utf16: Vec<u16> = text.encode_utf16().collect();
    let bytes: Vec<u8> = utf16
        .iter()
        .flat_map(|u| u.to_le_bytes())
        .collect();
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

fn encode_utf8_base64(text: &str) -> String {
    base64::engine::general_purpose::STANDARD.encode(text.as_bytes())
}

fn powershell_encoded(script: &str) -> Command {
    let mut cmd = Command::new("powershell");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-WindowStyle",
        "Hidden",
        "-EncodedCommand",
        &encode_utf16le_base64(script),
    ]);
    cmd.stdout(Stdio::null()).stderr(Stdio::null());
    cmd
}

/// 用系统语音朗读（异步：起进程立即返回，新朗读会打断上一条）。
pub fn speak_sapi(text: &str, voice: &str, rate: i32) -> Result<(), String> {
    if text.trim().is_empty() {
        return Err("朗读文本不能为空".to_string());
    }
    stop_sapi();
    let mut cmd = powershell_encoded(SAPI_SCRIPT);
    cmd.env("XUYU_TTS_TEXT", encode_utf8_base64(text));
    cmd.env("XUYU_TTS_VOICE", voice);
    cmd.env("XUYU_TTS_RATE", rate.clamp(-10, 10).to_string());
    let child = cmd
        .spawn()
        .map_err(|error| format!("启动系统语音失败（PowerShell 不可用）: {}", error))?;
    *SPEAKER.lock().map_err(|_| "语音进程锁中毒".to_string())? = Some(child);
    Ok(())
}

/// 停止当前朗读；没有在朗读时静默返回（幂等）。
pub fn stop_sapi() {
    if let Ok(mut guard) = SPEAKER.lock() {
        if let Some(mut child) = guard.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

/// 列出系统已装语音（SAPI），输出行格式 Name|Culture，空行/坏行跳过。
pub fn parse_voices_output(output: &str) -> Vec<(String, String)> {
    output
        .lines()
        .filter_map(|line| {
            let (name, culture) = line.trim().split_once('|')?;
            let (name, culture) = (name.trim(), culture.trim());
            if name.is_empty() {
                None
            } else {
                Some((name.to_string(), culture.to_string()))
            }
        })
        .collect()
}

pub fn list_voices() -> Result<Vec<(String, String)>, String> {
    let output = powershell_encoded(VOICES_SCRIPT)
        .stdout(Stdio::piped())
        .spawn()
        .and_then(|child| child.wait_with_output())
        .map_err(|error| format!("读取系统语音列表失败: {}", error))?;
    Ok(parse_voices_output(&String::from_utf8_lossy(&output.stdout)))
}

// ---------- 云端 TTS ----------

/// 请求云端 /audio/speech，返回音频字节（mp3）。baseUrl / apiKey / model 均来自本机配置。
pub async fn synthesize_cloud(
    cloud: &CloudTtsConfig,
    model: &str,
    voice: &str,
    text: &str,
    rate: i32,
) -> Result<Vec<u8>, String> {
    let base = cloud.base_url.trim().trim_end_matches('/');
    if base.is_empty() {
        return Err("云端 TTS 未配置 baseUrl".to_string());
    }
    if cloud.api_key.trim().is_empty() {
        return Err("云端 TTS 未配置 apiKey".to_string());
    }
    let model = if model.trim().is_empty() {
        cloud.model.trim()
    } else {
        model.trim()
    };
    if model.is_empty() {
        return Err("云端 TTS 未配置 model".to_string());
    }
    let voice = if voice.trim().is_empty() {
        cloud.voice.trim()
    } else {
        voice.trim()
    };
    if voice.is_empty() {
        return Err("云端 TTS 未配置 voice".to_string());
    }

    let client = reqwest::Client::builder()
        .build()
        .map_err(|error| format!("创建 HTTP 客户端失败: {}", error))?;
    let response = client
        .post(format!("{}/audio/speech", base))
        .bearer_auth(cloud.api_key.trim())
        .json(&cloud_request_body(model, voice, text, rate))
        .send()
        .await
        .map_err(|error| format!("云端 TTS 请求失败: {}", error))?;
    let status = response.status();
    if !status.is_success() {
        let detail = response.text().await.unwrap_or_default();
        return Err(format!(
            "云端 TTS 返回 {}：{}",
            status.as_u16(),
            detail.chars().take(200).collect::<String>()
        ));
    }
    response
        .bytes()
        .await
        .map(|bytes| bytes.to_vec())
        .map_err(|error| format!("读取云端 TTS 音频失败: {}", error))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolve_角色配置优先于全局() {
        let tts = TtsConfig {
            provider: "cloud".to_string(),
            voice: "global-voice".to_string(),
            rate: 3,
            auto_read: true,
            cloud: CloudTtsConfig {
                model: "global-model".to_string(),
                voice: "cloud-voice".to_string(),
                ..Default::default()
            },
        };
        let resolved = resolve(&tts, "char-voice", Some(6), Some("char-model"));
        assert_eq!(resolved.provider, "cloud");
        assert_eq!(resolved.voice, "char-voice");
        assert_eq!(resolved.rate, 6);
        assert_eq!(resolved.model, "char-model");
    }

    #[test]
    fn resolve_角色缺省时回落全局() {
        let tts = TtsConfig {
            voice: "global-voice".to_string(),
            rate: -2,
            cloud: CloudTtsConfig {
                model: "global-model".to_string(),
                ..Default::default()
            },
            ..Default::default()
        };
        let resolved = resolve(&tts, "  ", None, Some(" "));
        assert_eq!(resolved.voice, "global-voice");
        assert_eq!(resolved.rate, -2);
        assert_eq!(resolved.model, "global-model");
        assert_eq!(resolved.provider, "sapi");
    }

    #[test]
    fn resolve_语速越界自动夹紧() {
        let tts = TtsConfig::default();
        assert_eq!(resolve(&tts, "", Some(99), None).rate, 10);
        assert_eq!(resolve(&tts, "", Some(-99), None).rate, -10);
    }

    #[test]
    fn rate_to_speed_换算区间正确() {
        assert!((rate_to_speed(0) - 1.0).abs() < f64::EPSILON);
        assert!((rate_to_speed(10) - 1.5).abs() < f64::EPSILON);
        assert!((rate_to_speed(-10) - 0.5).abs() < f64::EPSILON);
        assert!((rate_to_speed(99) - 1.5).abs() < f64::EPSILON);
    }

    #[test]
    fn cloud_request_body_字段完整() {
        let body = cloud_request_body("model-x", "voice-y", "你好", 4);
        assert_eq!(body["model"], "model-x");
        assert_eq!(body["voice"], "voice-y");
        assert_eq!(body["input"], "你好");
        assert_eq!(body["response_format"], "mp3");
        assert!((body["speed"].as_f64().unwrap() - 1.2).abs() < f64::EPSILON);
    }

    #[test]
    fn from_settings_缺块与坏块都回默认() {
        let default = TtsConfig::default();
        assert_eq!(TtsConfig::from_settings(&json!({})), default);
        assert_eq!(TtsConfig::from_settings(&json!({"tts": 42})), default);
    }

    #[test]
    fn from_settings_解析完整配置() {
        let settings = json!({
            "tts": {
                "provider": "cloud",
                "voice": "zh-CN-XiaoxiaoNeural",
                "rate": -3,
                "autoRead": true,
                "cloud": {
                    "baseUrl": "https://tts.example.com/v1",
                    "apiKey": "sk-test",
                    "model": "tts-1",
                    "voice": "alloy"
                }
            }
        });
        let tts = TtsConfig::from_settings(&settings);
        assert_eq!(tts.provider, "cloud");
        assert_eq!(tts.voice, "zh-CN-XiaoxiaoNeural");
        assert_eq!(tts.rate, -3);
        assert!(tts.auto_read);
        assert_eq!(tts.cloud.base_url, "https://tts.example.com/v1");
        assert_eq!(tts.cloud.model, "tts-1");
    }

    #[test]
    fn parse_voices_output_跳过空行与坏行() {
        let output = "Microsoft Huihui Desktop|zh-CN\n\n坏行没有分隔符\n|只有语言\nMicrosoft Yaoyao Desktop|zh-CN\n";
        let voices = parse_voices_output(output);
        assert_eq!(voices.len(), 2);
        assert_eq!(voices[0], ("Microsoft Huihui Desktop".to_string(), "zh-CN".to_string()));
        assert_eq!(voices[1].1, "zh-CN");
    }

    #[test]
    fn encode_utf16le_base64_可被标准解码还原() {
        // -EncodedCommand 要求 UTF-16LE + Base64，验证编码链路无损
        let script = "Write-Output '中文测试'";
        let encoded = encode_utf16le_base64(script);
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(encoded)
            .unwrap();
        let decoded = String::from_utf16(
            &bytes
                .chunks(2)
                .map(|pair| u16::from_le_bytes([pair[0], pair[1]]))
                .collect::<Vec<u16>>(),
        )
        .unwrap();
        assert_eq!(decoded, script);
    }

    #[test]
    fn encode_utf8_base64_中文无损() {
        let text = "未若柳絮因风起";
        let decoded = String::from_utf8(
            base64::engine::general_purpose::STANDARD
                .decode(encode_utf8_base64(text))
                .unwrap(),
        )
        .unwrap();
        assert_eq!(decoded, text);
    }

    #[test]
    fn stop_sapi_无朗读时幂等() {
        stop_sapi();
        stop_sapi();
    }

    #[test]
    fn speak_sapi_拒绝空文本() {
        assert!(speak_sapi("   ", "", 0).is_err());
    }
}
