// 主题包解析与校验。
// 原则：只接受「数据值」——颜色串、数字+px、包内相对路径；绝不接受 CSS 文本、选择器、
// position/z-index/transform 这类能改变布局层级的声明。校验失败必须报可读错误。

use serde::Deserialize;
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;
use std::path::Path;

use super::{asset_to_data_url, validate_rel_asset_path};

/// 主题颜色白名单：与前端 pluginTheme.ts 的 THEME_COLOR_KEYS 必须一致。
pub const COLOR_KEYS: [&str; 16] = [
    "primary-color",
    "primary-hover",
    "bg-primary",
    "bg-secondary",
    "bg-hover",
    "bg-nav",
    "bg-nav-hover",
    "bg-nav-active",
    "text-primary",
    "text-secondary",
    "text-link",
    "border-color",
    "bubble-self",
    "bubble-other",
    "unread-badge",
    "typing-color",
];

/// 主题尺寸白名单：只允许这三个，值必须是「数字 + px」。
pub const METRIC_KEYS: [&str; 3] = ["message-gap", "bubble-radius", "bubble-padding"];

/// 主题动效白名单：键 → 允许的预设名。值只能是这些枚举字符串（数据值），
/// 绝不接受自由 CSS 文本；前端按预设名映射到内置 keyframes，向后兼容（无 motion 字段 = 无动效）。
pub const MOTION_PRESETS: [(&str, &[&str]); 4] = [
    ("bubble-enter", &["none", "fade-rise", "jelly", "glass-float", "pop"]),
    ("toggle", &["default", "apple", "jelly", "glass", "metal", "cyber"]),
    ("background-flow", &["none", "aurora", "sheen", "scan", "drift"]),
    ("speed", &["slow", "normal", "fast"]),
];

const MAX_IMAGE_BYTES: u64 = 2 * 1024 * 1024;
const MAX_FONT_BYTES: u64 = 3 * 1024 * 1024;

/// 任何一项命中都直接拒装：这些是「布局/脚本逃逸」的典型写法。
const FORBIDDEN_SNIPPETS: [&str; 6] = [
    "url(",
    "javascript:",
    "expression",
    "position",
    "z-index",
    "transform",
];

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct BubblePayload {
    pub image: String,
    pub slice: u32,
    pub width: u32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FontPayload {
    pub family: String,
    pub data_url: String,
}

#[derive(Debug, Clone, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ThemePayload {
    pub name: String,
    pub colors: BTreeMap<String, String>,
    pub metrics: BTreeMap<String, String>,
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub motion: BTreeMap<String, String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background_chat: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bubble_self: Option<BubblePayload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bubble_other: Option<BubblePayload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub font: Option<FontPayload>,
}

#[derive(Debug, Deserialize)]
struct ThemeFile {
    #[serde(default)]
    #[allow(dead_code)]
    name: Option<String>,
    #[serde(default)]
    #[allow(dead_code)]
    description: Option<String>,
    #[serde(default)]
    colors: BTreeMap<String, String>,
    #[serde(default)]
    metrics: BTreeMap<String, String>,
    #[serde(default)]
    motion: BTreeMap<String, String>,
    #[serde(default)]
    background: Option<BackgroundFile>,
    #[serde(default)]
    bubble: Option<Value>,
    #[serde(default)]
    font: Option<FontFile>,
}

#[derive(Debug, Deserialize)]
struct BackgroundFile {
    #[serde(default)]
    chat: Option<String>,
}

#[derive(Debug, Deserialize)]
struct BubbleFile {
    #[serde(default)]
    image: String,
    #[serde(default)]
    slice: Option<u32>,
    #[serde(default)]
    width: Option<u32>,
}

#[derive(Debug, Deserialize)]
struct FontFile {
    #[serde(default)]
    family: String,
    #[serde(default)]
    file: String,
}

fn is_hex(value: &str) -> bool {
    let Some(rest) = value.strip_prefix('#') else {
        return false;
    };
    matches!(rest.len(), 3 | 4 | 6 | 8) && rest.chars().all(|c| c.is_ascii_hexdigit())
}

fn is_function_color(value: &str) -> bool {
    let lower = value.to_ascii_lowercase();
    let Some(open) = lower.find('(') else {
        return false;
    };
    if !lower.ends_with(')') {
        return false;
    }
    let name = &lower[..open];
    if !matches!(name, "rgb" | "rgba" | "hsl" | "hsla") {
        return false;
    }
    let args = &lower[open + 1..lower.len() - 1];
    !args.is_empty()
        && args
            .chars()
            .all(|c| c.is_ascii_digit() || matches!(c, '.' | ',' | '%' | ' '))
}

/// 颜色只接受 #hex / rgb() / rgba() / hsl() / hsla()，且只含数字与分隔符。
pub fn is_valid_color(value: &str) -> bool {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.len() > 64 {
        return false;
    }
    let lowered = trimmed.to_ascii_lowercase();
    if FORBIDDEN_SNIPPETS.iter().any(|snippet| lowered.contains(snippet)) {
        return false;
    }
    is_hex(trimmed) || is_function_color(trimmed)
}

/// 尺寸只接受「数字 + px」，整数或一两位小数，绝对值不超过 999。
pub fn is_valid_metric(value: &str) -> bool {
    let trimmed = value.trim();
    let Some(number) = trimmed.strip_suffix("px") else {
        return false;
    };
    if number.is_empty() {
        return false;
    }
    let mut dots = 0usize;
    for (index, ch) in number.chars().enumerate() {
        if ch == '.' {
            dots += 1;
            if dots > 1 || index == 0 {
                return false;
            }
        } else if !ch.is_ascii_digit() {
            return false;
        }
    }
    number
        .parse::<f64>()
        .map(|value| (0.0..=999.0).contains(&value))
        .unwrap_or(false)
}

fn ensure_no_unknown(value: &Value, allowed: &[&str], label: &str) -> Result<(), String> {
    let Some(map) = value.as_object() else {
        return Err(format!("{} 必须是 JSON 对象", label));
    };
    for key in map.keys() {
        if !allowed.contains(&key.as_str()) {
            return Err(format!("{} 不支持字段「{}」", label, key));
        }
    }
    Ok(())
}

/// 解析 theme.json 并读取包内资源，返回可直接下发给前端的 payload。
pub fn parse_and_validate(text: &str, dir: &Path) -> Result<ThemePayload, String> {
    let value: Value =
        serde_json::from_str(text).map_err(|error| format!("theme.json 不是合法 JSON：{}", error))?;
    ensure_no_unknown(
        &value,
        &[
            "name",
            "description",
            "colors",
            "metrics",
            "motion",
            "background",
            "bubble",
            "font",
        ],
        "theme.json",
    )?;
    let theme: ThemeFile =
        serde_json::from_value(value).map_err(|error| format!("theme.json 结构不正确：{}", error))?;

    let mut payload = ThemePayload::default();
    payload.name = theme.name.unwrap_or_default().trim().to_string();

    for (key, raw) in &theme.colors {
        if !COLOR_KEYS.contains(&key.as_str()) {
            return Err(format!(
                "主题颜色「{}」不在白名单内（只允许 {} 个固定键）",
                key,
                COLOR_KEYS.len()
            ));
        }
        if !is_valid_color(raw) {
            return Err(format!("主题颜色「{}」的值不合法：{}", key, raw));
        }
        payload.colors.insert(key.clone(), raw.trim().to_string());
    }

    for (key, raw) in &theme.metrics {
        if !METRIC_KEYS.contains(&key.as_str()) {
            return Err(format!(
                "主题尺寸「{}」不在白名单内（只允许 message-gap / bubble-radius / bubble-padding）",
                key
            ));
        }
        if !is_valid_metric(raw) {
            return Err(format!("主题尺寸「{}」必须是数字 + px，实际为：{}", key, raw));
        }
        payload.metrics.insert(key.clone(), raw.trim().to_string());
    }

    for (key, raw) in &theme.motion {
        let allowed = MOTION_PRESETS
            .iter()
            .find(|(name, _)| name == key)
            .map(|(_, presets)| *presets)
            .ok_or_else(|| {
                format!(
                    "主题动效「{}」不支持（只允许 bubble-enter / toggle / background-flow / speed）",
                    key
                )
            })?;
        let value = raw.trim();
        if !allowed.contains(&value) {
            return Err(format!(
                "主题动效「{}」的值「{}」不在预设内，可选：{}",
                key,
                value,
                allowed.join(" / ")
            ));
        }
        payload.motion.insert(key.clone(), value.to_string());
    }

    if let Some(background) = theme.background {
        if let Some(chat) = background.chat.as_deref() {
            if !chat.trim().is_empty() {
                payload.background_chat = Some(asset_to_data_url(
                    dir,
                    chat,
                    &["png", "jpg", "jpeg", "webp"],
                    MAX_IMAGE_BYTES,
                    "聊天背景图",
                )?);
            }
        }
    }

    if let Some(bubble_value) = &theme.bubble {
        ensure_no_unknown(bubble_value, &["self", "other"], "theme.json 的 bubble")?;
        payload.bubble_self = parse_bubble(bubble_value.get("self"), "self", dir)?;
        payload.bubble_other = parse_bubble(bubble_value.get("other"), "other", dir)?;
    }

    if let Some(font) = theme.font {
        let family = font.family.trim();
        if family.is_empty() || family.len() > 40 {
            return Err("字体 family 必须为 1~40 个字符".to_string());
        }
        if !family
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, ' ' | '_' | '-'))
        {
            return Err("字体 family 只能包含字母、数字、空格、下划线和短横线".to_string());
        }
        if font.file.trim().is_empty() {
            return Err("主题声明了 font 但缺少 file".to_string());
        }
        payload.font = Some(FontPayload {
            family: family.to_string(),
            data_url: asset_to_data_url(dir, &font.file, &["woff2"], MAX_FONT_BYTES, "字体文件")?,
        });
    }

    Ok(payload)
}

fn parse_bubble(
    value: Option<&Value>,
    side: &str,
    dir: &Path,
) -> Result<Option<BubblePayload>, String> {
    let Some(value) = value else {
        return Ok(None);
    };
    ensure_no_unknown(
        value,
        &["image", "slice", "width"],
        &format!("theme.json 的 bubble.{}", side),
    )?;
    let file: BubbleFile = serde_json::from_value(value.clone())
        .map_err(|error| format!("bubble.{} 结构不正确：{}", side, error))?;
    if file.image.trim().is_empty() {
        return Ok(None);
    }
    let slice = file.slice.unwrap_or(8);
    // width 是气泡图的 border-image-width（像素宽），默认 24（与 MessageBubble.css 一致），
    // 校验范围按该语义放宽到 1~600（2026-12-12 修 Bug：原 40~600 与默认值 24 自相矛盾，导致全部主题包必装失败）
    let width = file.width.unwrap_or(24);
    if !(1..=64).contains(&slice) {
        return Err(format!("bubble.{}.slice 必须在 1~64 之间", side));
    }
    if !(1..=600).contains(&width) {
        return Err(format!("bubble.{}.width 必须在 1~600 之间", side));
    }
    Ok(Some(BubblePayload {
        image: asset_to_data_url(
            dir,
            &file.image,
            &["png", "jpg", "jpeg", "webp"],
            MAX_IMAGE_BYTES,
            &format!("气泡图（{}）", side),
        )?,
        slice,
        width,
    }))
}

/// 校验主题里声明的相对资源路径存在且是文件（安装阶段快速失败）。
pub fn validate_asset_paths(text: &str, dir: &Path) -> Result<(), String> {
    let value: Value =
        serde_json::from_str(text).map_err(|error| format!("theme.json 不是合法 JSON：{}", error))?;
    let mut paths: Vec<String> = Vec::new();
    if let Some(chat) = value.pointer("/background/chat").and_then(Value::as_str) {
        paths.push(chat.to_string());
    }
    for side in ["self", "other"] {
        if let Some(image) = value
            .pointer(&format!("/bubble/{}/image", side))
            .and_then(Value::as_str)
        {
            paths.push(image.to_string());
        }
    }
    if let Some(file) = value.pointer("/font/file").and_then(Value::as_str) {
        paths.push(file.to_string());
    }
    for path in paths {
        let rel = validate_rel_asset_path(&path)?;
        if !dir.join(&rel).is_file() {
            return Err(format!("主题资源不存在：{}", path));
        }
    }
    Ok(())
}
