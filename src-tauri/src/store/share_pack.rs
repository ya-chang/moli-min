// 角色分享包 .xuyu-share（zip）：share.json 一份，内含人设 + 头像 + 提示词包内容。
// 导出 build_share_zip / 导入 parse_share_zip，所有校验集中在这里，命令层只做对话框与落盘。
// 安全红线：分享包只带人设数据，provider / model / apiKey / baseUrl 一律不进包。

use serde_json::{json, Value};
use std::io::{Cursor, Read, Write};

use crate::plugin::prompt_pack::{self, PromptPackPayload};

pub const SHARE_FORMAT: &str = "xuyu-share";
pub const SHARE_VERSION: u32 = 1;

const MAX_SHARE_BYTES: u64 = 20 * 1024 * 1024;
const MAX_JSON_BYTES: u64 = 256 * 1024;
const MAX_AVATAR_BYTES: u64 = 2 * 1024 * 1024;
const MAX_ENTRIES: usize = 8;
const MAX_NAME_CHARS: usize = 60;
const MAX_PERSONA_CHARS: usize = 20_000;
const MAX_TRAITS: usize = 20;
const MAX_TRAIT_CHARS: usize = 60;
const MAX_CATCHPHRASE_CHARS: usize = 200;
const MAX_PACKS: usize = 20;

const SHARE_KEYS: &[&str] = &[
    "format",
    "version",
    "name",
    "avatar",
    "persona",
    "traits",
    "catchphrase",
    "promptPacks",
];

/// 分享包里允许出现的全部内容。刻意不含 provider/model/apiKey/baseUrl：
/// 导出方的服务商配置与密钥绝不随分享包外泄。
#[derive(Debug, Clone, Default, PartialEq)]
pub struct ShareCharacter {
    pub name: String,
    /// dataUrl（图片头像）或 emoji；无头像时为 None
    pub avatar: Option<String>,
    pub persona: String,
    pub traits: Vec<String>,
    pub catchphrase: Option<String>,
    pub prompt_packs: Vec<PromptPackPayload>,
}

fn char_count(text: &str) -> usize {
    text.chars().count()
}

pub fn build_share_json(data: &ShareCharacter) -> Result<String, String> {
    validate(data)?;
    let packs: Vec<Value> = data.prompt_packs.iter().map(prompt_pack::to_json).collect();
    let value = json!({
        "format": SHARE_FORMAT,
        "version": SHARE_VERSION,
        "name": data.name,
        "avatar": data.avatar,
        "persona": data.persona,
        "traits": data.traits,
        "catchphrase": data.catchphrase,
        "promptPacks": packs,
    });
    serde_json::to_string(&value).map_err(|error| format!("序列化分享包失败：{}", error))
}

pub fn build_share_zip(data: &ShareCharacter) -> Result<Vec<u8>, String> {
    let text = build_share_json(data)?;
    if text.len() as u64 > MAX_JSON_BYTES {
        return Err("分享包内容过大（超过 256 KB）".to_string());
    }
    let mut buffer = Cursor::new(Vec::new());
    {
        let mut writer = zip::ZipWriter::new(&mut buffer);
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);
        writer
            .start_file("share.json", options)
            .map_err(|error| format!("写入分享包失败：{}", error))?;
        writer
            .write_all(text.as_bytes())
            .map_err(|error| format!("写入分享包失败：{}", error))?;
        writer
            .finish()
            .map_err(|error| format!("收尾分享包失败：{}", error))?;
    }
    Ok(buffer.into_inner())
}

pub fn parse_share_zip(bytes: &[u8]) -> Result<ShareCharacter, String> {
    if bytes.len() as u64 > MAX_SHARE_BYTES {
        return Err("分享包超过 20 MB，已拒绝导入".to_string());
    }
    let mut archive = zip::ZipArchive::new(Cursor::new(bytes))
        .map_err(|error| format!("不是合法的 .xuyu-share 分享包：{}", error))?;
    if archive.len() > MAX_ENTRIES {
        return Err(format!("分享包文件数超过上限（{}）", MAX_ENTRIES));
    }
    let mut text: Option<String> = None;
    for index in 0..archive.len() {
        let mut entry = archive
            .by_index(index)
            .map_err(|error| format!("读取分享包条目失败：{}", error))?;
        // zip-slip：非法路径一律拒收；分享包只认 share.json 一个文件
        let enclosed = entry
            .enclosed_name()
            .ok_or_else(|| "分享包含非法路径（zip-slip）".to_string())?;
        let name = enclosed.to_string_lossy().replace('\\', "/");
        if entry.is_dir() {
            continue;
        }
        if name != "share.json" {
            return Err(format!("分享包包含不支持的文件：{}", name));
        }
        if text.is_some() {
            return Err("分享包包含重复的 share.json".to_string());
        }
        let mut buffer = Vec::new();
        entry
            .by_ref()
            .take(MAX_JSON_BYTES + 1)
            .read_to_end(&mut buffer)
            .map_err(|error| format!("读取 share.json 失败：{}", error))?;
        if buffer.len() as u64 > MAX_JSON_BYTES {
            return Err("share.json 超过大小上限（256 KB）".to_string());
        }
        text = Some(String::from_utf8(buffer).map_err(|_| "share.json 不是 UTF-8 文本".to_string())?);
    }
    let text = text.ok_or_else(|| "分享包缺少 share.json".to_string())?;
    parse_share_json(&text)
}

pub fn parse_share_json(text: &str) -> Result<ShareCharacter, String> {
    let value: Value = serde_json::from_str(text)
        .map_err(|error| format!("share.json 不是合法 JSON：{}", error))?;
    let Some(map) = value.as_object() else {
        return Err("share.json 必须是 JSON 对象".to_string());
    };
    for key in map.keys() {
        if !SHARE_KEYS.contains(&key.as_str()) {
            return Err(format!("share.json 不支持字段「{}」", key));
        }
    }
    if value.get("format").and_then(Value::as_str) != Some(SHARE_FORMAT) {
        return Err("不是絮语角色分享包（format 不匹配）".to_string());
    }
    let version = value.get("version").and_then(Value::as_u64).unwrap_or(0);
    if version == 0 || version > SHARE_VERSION as u64 {
        return Err(format!("分享包版本不支持：{}", version));
    }

    let string = |key: &str| -> Option<String> {
        value
            .get(key)
            .and_then(Value::as_str)
            .map(|item| item.trim().to_string())
            .filter(|item| !item.is_empty())
    };

    let avatar = match value.get("avatar") {
        None | Some(Value::Null) => None,
        Some(Value::String(raw)) => {
            let raw = raw.trim();
            if raw.is_empty() {
                None
            } else {
                Some(validate_avatar(raw)?)
            }
        }
        _ => return Err("share.json 的 avatar 必须是字符串".to_string()),
    };

    let traits = match value.get("traits") {
        None | Some(Value::Null) => Vec::new(),
        Some(Value::Array(items)) => {
            if items.len() > MAX_TRAITS {
                return Err(format!("特质最多 {} 条", MAX_TRAITS));
            }
            let mut traits = Vec::new();
            for item in items {
                let text = item
                    .as_str()
                    .map(str::trim)
                    .filter(|text| !text.is_empty())
                    .ok_or_else(|| "share.json 的 traits 只能放字符串".to_string())?;
                if char_count(text) > MAX_TRAIT_CHARS {
                    return Err(format!("单条特质最多 {} 字", MAX_TRAIT_CHARS));
                }
                traits.push(text.to_string());
            }
            traits
        }
        _ => return Err("share.json 的 traits 必须是数组".to_string()),
    };

    let packs = match value.get("promptPacks") {
        None | Some(Value::Null) => Vec::new(),
        Some(Value::Array(items)) => {
            if items.len() > MAX_PACKS {
                return Err(format!("提示词包最多 {} 个", MAX_PACKS));
            }
            let mut packs = Vec::new();
            for item in items {
                let text = serde_json::to_string(item)
                    .map_err(|error| format!("提示词包解析失败：{}", error))?;
                // 复用提示词包的字段/长度校验，两处规则不漂移
                packs.push(prompt_pack::parse_and_validate(&text)?);
            }
            packs
        }
        _ => return Err("share.json 的 promptPacks 必须是数组".to_string()),
    };

    let data = ShareCharacter {
        name: string("name").unwrap_or_default(),
        avatar,
        persona: string("persona").unwrap_or_default(),
        traits,
        catchphrase: string("catchphrase"),
        prompt_packs: packs,
    };
    validate(&data)?;
    Ok(data)
}

fn validate(data: &ShareCharacter) -> Result<(), String> {
    let name = data.name.trim();
    if name.is_empty() || char_count(name) > MAX_NAME_CHARS {
        return Err(format!("角色名称必须为 1~{} 个字符", MAX_NAME_CHARS));
    }
    if char_count(&data.persona) > MAX_PERSONA_CHARS {
        return Err(format!(
            "人设过长（{} 字符），上限 {}",
            char_count(&data.persona),
            MAX_PERSONA_CHARS
        ));
    }
    if data.traits.len() > MAX_TRAITS {
        return Err(format!("特质最多 {} 条", MAX_TRAITS));
    }
    for trait_text in &data.traits {
        if trait_text.trim().is_empty() || char_count(trait_text) > MAX_TRAIT_CHARS {
            return Err(format!("单条特质必须为 1~{} 字", MAX_TRAIT_CHARS));
        }
    }
    if let Some(catchphrase) = &data.catchphrase {
        if char_count(catchphrase) > MAX_CATCHPHRASE_CHARS {
            return Err(format!("口头禅最多 {} 字", MAX_CATCHPHRASE_CHARS));
        }
    }
    if data.prompt_packs.len() > MAX_PACKS {
        return Err(format!("提示词包最多 {} 个", MAX_PACKS));
    }
    // 提示词包内容按 prompt.json 同款规则校验（名称/内容长度、非空）
    for pack in &data.prompt_packs {
        prompt_pack::parse_and_validate(&prompt_pack::to_json(pack).to_string())?;
    }
    if let Some(avatar) = &data.avatar {
        validate_avatar(avatar)?;
    }
    Ok(())
}

/// 头像只接受 emoji 短文本或 png/jpeg/gif/webp 的 dataUrl，杜绝 svg/script 注入。
fn validate_avatar(raw: &str) -> Result<String, String> {
    if let Some(rest) = raw.strip_prefix("data:image/") {
        let (mime, payload) = rest
            .split_once(";base64,")
            .ok_or_else(|| "头像 dataUrl 格式不正确".to_string())?;
        let ok = matches!(
            mime.trim().to_ascii_lowercase().as_str(),
            "png" | "jpeg" | "jpg" | "gif" | "webp"
        );
        if !ok {
            return Err(format!("不支持的头像格式：{}", mime));
        }
        if payload.len() > (MAX_AVATAR_BYTES * 4 / 3 + 4) as usize {
            return Err("头像超过 2 MB，已拒绝".to_string());
        }
        return Ok(raw.to_string());
    }
    if char_count(raw) <= 16 {
        return Ok(raw.to_string());
    }
    Err("头像只能是 emoji 或图片 dataUrl".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample() -> ShareCharacter {
        ShareCharacter {
            name: "小薇".to_string(),
            avatar: Some("🌸".to_string()),
            persona: "温柔体贴".to_string(),
            traits: vec!["温柔".to_string(), "体贴".to_string()],
            catchphrase: Some("嗯嗯~".to_string()),
            prompt_packs: vec![PromptPackPayload {
                name: "傲娇补丁".to_string(),
                rules: "不许直接说喜欢".to_string(),
                order: 10,
            }],
        }
    }

    #[test]
    fn zip_roundtrip_preserves_character() {
        let data = sample();
        let bytes = build_share_zip(&data).unwrap();
        let parsed = parse_share_zip(&bytes).unwrap();
        assert_eq!(parsed, data);
    }

    #[test]
    fn export_never_leaks_provider_secrets() {
        // 字段白名单保证：就算调用方拼错了也不会把 apiKey 带进分享包
        let text = build_share_json(&sample()).unwrap();
        assert!(!text.contains("apiKey"));
        assert!(!text.contains("baseUrl"));
        assert!(!text.contains("provider"));
        assert!(!text.contains("sk-"));
        let keys: Vec<String> = serde_json::from_str::<Value>(&text)
            .unwrap()
            .as_object()
            .unwrap()
            .keys()
            .cloned()
            .collect();
        for key in keys {
            assert!(SHARE_KEYS.contains(&key.as_str()), "多出字段：{}", key);
        }
    }

    /// 2.0 TTS：每角色音色 / 语速只存本机角色配置，绝不进分享包。
    #[test]
    fn export_never_leaks_tts_settings() {
        let text = build_share_json(&sample()).unwrap();
        assert!(!text.contains("ttsVoice"));
        assert!(!text.contains("ttsRate"));
        assert!(!text.contains("ttsModel"));
        assert!(!text.contains("ttsVoiceName"));
        let mut value: Value = serde_json::from_str(&text).unwrap();
        value["ttsVoice"] = json!("Microsoft Huihui Desktop");
        assert!(parse_share_json(&value.to_string())
            .unwrap_err()
            .contains("不支持字段"));
    }

    #[test]
    fn rejects_unknown_fields_and_bad_format() {
        let mut value: Value = serde_json::from_str(&build_share_json(&sample()).unwrap()).unwrap();
        value["apiKey"] = json!("sk-secret");
        assert!(parse_share_json(&value.to_string())
            .unwrap_err()
            .contains("不支持字段"));
        let mut value: Value = serde_json::from_str(&build_share_json(&sample()).unwrap()).unwrap();
        value["format"] = json!("xuyu-plugin");
        assert!(parse_share_json(&value.to_string()).is_err());
        let mut value: Value = serde_json::from_str(&build_share_json(&sample()).unwrap()).unwrap();
        value["version"] = json!(99);
        assert!(parse_share_json(&value.to_string()).is_err());
    }

    #[test]
    fn rejects_bad_avatar_and_oversized_fields() {
        let mut data = sample();
        data.avatar = Some("data:image/svg+xml;base64,PHN2Zz4=".to_string());
        assert!(build_share_json(&data).is_err());

        let mut data = sample();
        data.name = " ".to_string();
        assert!(build_share_json(&data).is_err());

        let mut data = sample();
        data.persona = "很长".repeat(MAX_PERSONA_CHARS);
        assert!(build_share_json(&data).is_err());
    }

    #[test]
    fn zip_slip_and_stray_entries_are_rejected() {
        let mut buffer = Cursor::new(Vec::new());
        {
            let mut writer = zip::ZipWriter::new(&mut buffer);
            let options = zip::write::SimpleFileOptions::default();
            writer.start_file("../evil.json", options).unwrap();
            writer.write_all(b"{}").unwrap();
            writer.finish().unwrap();
        }
        assert!(parse_share_zip(&buffer.into_inner()).is_err());

        let empty = {
            let mut buffer = Cursor::new(Vec::new());
            {
                let mut writer = zip::ZipWriter::new(&mut buffer);
                writer
                    .start_file("other.json", zip::write::SimpleFileOptions::default())
                    .unwrap();
                writer.write_all(b"{}").unwrap();
                writer.finish().unwrap();
            }
            buffer.into_inner()
        };
        let error = parse_share_zip(&empty).unwrap_err();
        assert!(error.contains("不支持的文件") || error.contains("缺少"), "实际：{}", error);
    }
}
