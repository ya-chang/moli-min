// 2.0 TTS 语音线：朗读 / 停止 / 系统语音列表。
// 薄命令层：参数解析与配置合并走 tts.rs 纯函数（可单测），IO 在 service 层。

use serde_json::{json, Value};

use crate::store::{character_store, json_store};
use crate::tts;

pub const MAX_TTS_TEXT: usize = 20_000;

/// 解析朗读参数：{ text, characterId? }。文本去首尾空白、非空、长度封顶。
pub fn parse_speak_params(params: &Value) -> Result<(String, Option<String>), String> {
    let text = params
        .get("text")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim()
        .to_string();
    if text.is_empty() {
        return Err("朗读文本不能为空".to_string());
    }
    if text.chars().count() > MAX_TTS_TEXT {
        return Err(format!("朗读文本过长（上限 {} 字）", MAX_TTS_TEXT));
    }
    let character_id = params
        .get("characterId")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|id| !id.is_empty())
        .map(str::to_string);
    Ok((text, character_id))
}

/// 角色级音色 / 语速 / 模型覆盖；角色不存在时回落全局（不报错，朗读不该被角色数据卡死）。
fn character_tts_params(character_id: Option<&str>) -> (String, Option<i32>, Option<String>) {
    let Some(id) = character_id else {
        return (String::new(), None, None);
    };
    match character_store::manager().get(id) {
        Ok(Some(config)) => (config.tts_voice.clone(), config.tts_rate, config.tts_model.clone()),
        _ => (String::new(), None, None),
    }
}

#[tauri::command]
pub async fn tts_voices() -> Result<Value, String> {
    let voices = tokio::task::spawn_blocking(tts::list_voices)
        .await
        .map_err(|error| format!("读取系统语音列表失败: {}", error))??;
    Ok(Value::Array(
        voices
            .into_iter()
            .map(|(name, lang)| json!({ "name": name, "lang": lang }))
            .collect(),
    ))
}

#[tauri::command]
pub async fn tts_speak(params: Value) -> Result<Value, String> {
    let (text, character_id) = parse_speak_params(&params)?;
    let config = tts::TtsConfig::from_settings(&json_store::get_settings());
    let (char_voice, char_rate, char_model) = character_tts_params(character_id.as_deref());
    let resolved = tts::resolve(&config, &char_voice, char_rate, char_model.as_deref());

    if resolved.provider == "cloud" {
        let bytes =
            tts::synthesize_cloud(&config.cloud, &resolved.model, &resolved.voice, &text, resolved.rate)
                .await?;
        let audio = base64::Engine::encode(
            &base64::engine::general_purpose::STANDARD,
            &bytes,
        );
        return Ok(json!({ "provider": "cloud", "audioBase64": audio, "mime": "audio/mpeg" }));
    }

    tts::speak_sapi(&text, &resolved.voice, resolved.rate)?;
    Ok(json!({ "provider": "sapi" }))
}

#[tauri::command]
pub async fn tts_stop() -> Result<Value, String> {
    tts::stop_sapi();
    Ok(json!(true))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn parse_speak_params_正常解析() {
        let (text, id) =
            parse_speak_params(&json!({ "text": " 你好 ", "characterId": "c-1" })).unwrap();
        assert_eq!(text, "你好");
        assert_eq!(id.as_deref(), Some("c-1"));
    }

    #[test]
    fn parse_speak_params_characterId_可缺省且空串视为无() {
        let (_, id) = parse_speak_params(&json!({ "text": "hi" })).unwrap();
        assert_eq!(id, None);
        let (_, id) = parse_speak_params(&json!({ "text": "hi", "characterId": "  " })).unwrap();
        assert_eq!(id, None);
    }

    #[test]
    fn parse_speak_params_拒绝空文本() {
        assert!(parse_speak_params(&json!({ "text": "   " })).is_err());
        assert!(parse_speak_params(&json!({})).is_err());
    }

    #[test]
    fn parse_speak_params_超长文本被拒() {
        let long = "啊".repeat(MAX_TTS_TEXT + 1);
        assert!(parse_speak_params(&json!({ "text": long })).is_err());
    }
}
