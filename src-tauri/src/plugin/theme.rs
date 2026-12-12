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
/// 2026-12-12 契约扩展（只增不改）：bubble-enter 增 `settle`、toggle 增 `soft`、background-flow 增 `mist`。
pub const MOTION_PRESETS: [(&str, &[&str]); 4] = [
    ("bubble-enter", &["none", "fade-rise", "jelly", "glass-float", "pop", "settle"]),
    ("toggle", &["default", "apple", "jelly", "glass", "metal", "cyber", "soft"]),
    ("background-flow", &["none", "aurora", "sheen", "scan", "drift", "mist"]),
    ("speed", &["slow", "normal", "fast"]),
];

/// 布局白名单（2026-12-12 契约扩展）：间距 / 圆角 / 密度 / 侧栏与列表规则。
/// px 键值必须是「数字 + px」且落在各自区间；density 是三档枚举。与前端
/// pluginTheme.ts 的 THEME_LAYOUT_KEYS / LAYOUT_PX_RANGES 一致（改动需多处同步）。
pub const LAYOUT_KEYS: [&str; 5] = [
    "sidebar-width",
    "sidebar-gap",
    "list-gap",
    "list-item-radius",
    "density",
];
pub const LAYOUT_PX_RANGES: [(&str, f64, f64); 4] = [
    ("sidebar-width", 160.0, 480.0),
    ("sidebar-gap", 0.0, 32.0),
    ("list-gap", 0.0, 32.0),
    ("list-item-radius", 0.0, 32.0),
];
pub const DENSITY_PRESETS: [&str; 3] = ["compact", "cozy", "relaxed"];

/// 组件白名单（2026-12-12 契约扩展）：工具栏 / 操作行按钮只能在固定槽位宇宙内
/// 增删改与调样式，槽位 id 之外一律拒收（组件不执行任何代码）。
/// 分组按视觉行划分：toolbar = 输入框上方工具栏，actionRow = 发送操作行。
pub const COMPONENT_GROUPS: [(&str, &[&str]); 2] = [
    ("toolbar", &["emoji", "sticker", "red-packet", "file", "history"]),
    ("actionRow", &["send"]),
];
pub const COMPONENT_SLOT_KEYS: [&str; 6] = ["id", "visible", "order", "size", "color", "radius"];

/// 可调参数声明（2026-12-12 契约扩展）：包内声明 key/label/说明/类型/默认值/范围，
/// 用户在插件中心可视化调参；取值必须落回上面各段白名单（target 指向唯一）。
pub const PARAM_DECL_KEYS: [&str; 10] = [
    "key",
    "label",
    "desc",
    "type",
    "target",
    "default",
    "min",
    "max",
    "step",
    "options",
];
pub const MAX_PARAMS: usize = 16;
pub const MAX_PARAM_KEY_CHARS: usize = 32;
pub const MAX_PARAM_LABEL_CHARS: usize = 40;
pub const MAX_PARAM_DESC_CHARS: usize = 120;
pub const MAX_PARAM_OPTIONS: usize = 8;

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
    /// 布局规则（2026-12-12 契约扩展）：间距 / 圆角 / 密度 / 侧栏宽度，值均为数据
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub layout: BTreeMap<String, String>,
    /// 组件槽位（2026-12-12 契约扩展）：工具栏 / 操作行按钮的增删改与样式
    #[serde(skip_serializing_if = "ComponentsPayload::is_empty")]
    pub components: ComponentsPayload,
    /// 可调参数声明（2026-12-12 契约扩展）：默认值 / 范围 / 说明，供可视化调参
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub params: Vec<ParamPayload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background_chat: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bubble_self: Option<BubblePayload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bubble_other: Option<BubblePayload>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub font: Option<FontPayload>,
}

/// 组件槽位样式：全部是数据值（布尔 / 整数 / 颜色 / 数字+px），不承载任何 CSS 文本。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComponentsPayload {
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub toolbar: Vec<SlotPayload>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub action_row: Vec<SlotPayload>,
}

impl ComponentsPayload {
    fn is_empty(&self) -> bool {
        self.toolbar.is_empty() && self.action_row.is_empty()
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SlotPayload {
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub visible: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub order: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub radius: Option<String>,
}

/// 可调参数声明：type ∈ number / enum / color，target 指向 colors/metrics/layout/motion 白名单键。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ParamPayload {
    pub key: String,
    pub label: String,
    #[serde(default)]
    #[serde(skip_serializing_if = "String::is_empty")]
    pub desc: String,
    #[serde(rename = "type")]
    pub param_type: String,
    pub target: String,
    pub default: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub min: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub step: Option<String>,
    #[serde(default)]
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub options: Vec<String>,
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
    layout: BTreeMap<String, String>,
    #[serde(default)]
    components: Option<Value>,
    #[serde(default)]
    params: Option<Value>,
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

/// 布局校验（2026-12-12 契约扩展）：键限定 5 个白名单键；px 键按各自区间；
/// density 只接受 compact / cozy / relaxed。值只做数据校验，不解释为 CSS。
fn validate_layout(layout: &BTreeMap<String, String>) -> Result<BTreeMap<String, String>, String> {
    let mut clean = BTreeMap::new();
    for (key, raw) in layout {
        let value = raw.trim();
        if !LAYOUT_KEYS.contains(&key.as_str()) {
            return Err(format!(
                "主题布局「{}」不在白名单内（只允许 sidebar-width / sidebar-gap / list-gap / list-item-radius / density）",
                key
            ));
        }
        if FORBIDDEN_SNIPPETS.iter().any(|s| value.contains(s)) {
            return Err(format!("主题布局「{}」含禁止片段：{}", key, value));
        }
        if key == "density" {
            if !DENSITY_PRESETS.contains(&value) {
                return Err(format!(
                    "主题布局 density 的值「{}」不在预设内，可选：compact / cozy / relaxed",
                    value
                ));
            }
        } else {
            if !is_valid_metric(value) {
                return Err(format!("主题布局「{}」必须是数字 + px，实际为：{}", key, value));
            }
            let number = parse_px(value);
            let (min, max) = LAYOUT_PX_RANGES
                .iter()
                .find(|(name, _, _)| name == key)
                .map(|(_, min, max)| (*min, *max))
                .unwrap_or((0.0, 999.0));
            if number < min || number > max {
                return Err(format!(
                    "主题布局「{}」必须在 {}px ~ {}px 之间，实际为：{}",
                    key, min, max, value
                ));
            }
        }
        clean.insert(key.clone(), value.to_string());
    }
    Ok(clean)
}

/// 组件校验（2026-12-12 契约扩展）：只允许 toolbar / actionRow 两组，槽位 id 必须落在
/// 各组固定按钮宇宙内（未知槽位一律拒收），样式值按颜色 / 尺寸 / 整数白名单校验。
fn validate_components(value: &Value) -> Result<ComponentsPayload, String> {
    ensure_no_unknown(value, &["toolbar", "actionRow"], "theme.json 的 components")?;
    let mut payload = ComponentsPayload::default();
    for (group, slots, target) in [
        ("toolbar", value.get("toolbar"), &mut payload.toolbar),
        ("actionRow", value.get("actionRow"), &mut payload.action_row),
    ] {
        let Some(slots) = slots else {
            continue;
        };
        let list = slots
            .as_array()
            .ok_or_else(|| format!("components.{} 必须是数组", group))?;
        let allowed_ids = COMPONENT_GROUPS
            .iter()
            .find(|(name, _)| *name == group)
            .map(|(_, ids)| *ids)
            .ok_or_else(|| format!("components 不支持分组「{}」", group))?;
        if list.len() > allowed_ids.len() {
            return Err(format!(
                "components.{} 的槽位数量超过上限（{}）",
                group,
                allowed_ids.len()
            ));
        }
        let mut seen: Vec<String> = Vec::new();
        for item in list {
            ensure_no_unknown(item, &COMPONENT_SLOT_KEYS, "components 槽位")?;
            let slot: SlotPayload = serde_json::from_value(item.clone())
                .map_err(|error| format!("components.{} 槽位结构不正确：{}", group, error))?;
            let id = slot.id.trim();
            if !allowed_ids.contains(&id) {
                return Err(format!(
                    "components.{} 的槽位「{}」不在白名单内，可选：{}",
                    group,
                    id,
                    allowed_ids.join(" / ")
                ));
            }
            if seen.iter().any(|s| s == id) {
                return Err(format!("components.{} 的槽位「{}」重复", group, id));
            }
            seen.push(id.to_string());
            if let Some(order) = slot.order {
                if order > 99 {
                    return Err(format!("components.{} 的槽位「{}」order 必须在 0~99", group, id));
                }
            }
            if let Some(size) = slot.size.as_deref() {
                let number = metric_in_range(size, 12.0, 48.0).ok_or_else(|| {
                    format!("components.{} 的槽位「{}」size 必须是 12px~48px", group, id)
                })?;
                let _ = number;
            }
            if let Some(radius) = slot.radius.as_deref() {
                metric_in_range(radius, 0.0, 24.0).ok_or_else(|| {
                    format!("components.{} 的槽位「{}」radius 必须是 0px~24px", group, id)
                })?;
            }
            if let Some(color) = slot.color.as_deref() {
                if !is_valid_color(color) {
                    return Err(format!(
                        "components.{} 的槽位「{}」color 不合法：{}",
                        group, id, color
                    ));
                }
            }
            target.push(SlotPayload {
                id: id.to_string(),
                visible: slot.visible,
                order: slot.order,
                size: slot.size.map(|s| s.trim().to_string()),
                color: slot.color.map(|s| s.trim().to_string()),
                radius: slot.radius.map(|s| s.trim().to_string()),
            });
        }
    }
    Ok(payload)
}

fn metric_in_range(value: &str, min: f64, max: f64) -> Option<f64> {
    if !is_valid_metric(value) {
        return None;
    }
    let number = parse_px(value);
    (number >= min && number <= max).then_some(number)
}

/// 校验「数字 + px」值落在 [min, max]；不合法或越界返回 None。
fn parse_px(value: &str) -> f64 {
    value
        .trim()
        .trim_end_matches("px")
        .parse::<f64>()
        .unwrap_or(f64::NAN)
}

/// 参数校验（2026-12-12 契约扩展）：key 唯一且为小写短横线格式；label/desc 限长且
/// 过违禁片段；target 必须指向 colors/metrics/layout/motion 白名单键，取值按目标
/// 所在段的规则校验（颜色 / 数字+px / 预设枚举），default 必须落在 min~max 与 options 内。
fn validate_params(value: &Value) -> Result<Vec<ParamPayload>, String> {
    let list = value
        .as_array()
        .ok_or_else(|| "theme.json 的 params 必须是数组".to_string())?;
    if list.len() > MAX_PARAMS {
        return Err(format!("params 数量超过上限（{}）", MAX_PARAMS));
    }
    let mut clean: Vec<ParamPayload> = Vec::new();
    for item in list {
        ensure_no_unknown(item, &PARAM_DECL_KEYS, "params 条目")?;
        let param: ParamPayload = serde_json::from_value(item.clone())
            .map_err(|error| format!("params 条目结构不正确：{}", error))?;

        let key = param.key.trim();
        if key.is_empty() || key.chars().count() > MAX_PARAM_KEY_CHARS {
            return Err("params.key 必须为 1~32 个字符".to_string());
        }
        if !key.chars().all(|c| c.is_ascii_lowercase() || c == '-' || c.is_ascii_digit())
            || key.starts_with('-')
        {
            return Err(format!("params.key 只能是小写字母/数字/短横线：{}", key));
        }
        if clean.iter().any(|p| p.key == key) {
            return Err(format!("params.key 重复：{}", key));
        }

        let label = param.label.trim();
        if label.is_empty() || label.chars().count() > MAX_PARAM_LABEL_CHARS {
            return Err(format!("params.{} 的 label 必须为 1~{} 个字符", key, MAX_PARAM_LABEL_CHARS));
        }
        let desc = param.desc.trim();
        if desc.chars().count() > MAX_PARAM_DESC_CHARS {
            return Err(format!("params.{} 的 desc 超长（≤{} 字符）", key, MAX_PARAM_DESC_CHARS));
        }
        for text in [label, desc] {
            if FORBIDDEN_SNIPPETS.iter().any(|s| text.contains(s)) {
                return Err(format!("params.{} 的文案含禁止片段", key));
            }
        }

        // target 必须是 <段>.<键>，且键落在该段白名单
        let (section, target_key) = param
            .target
            .trim()
            .split_once('.')
            .ok_or_else(|| format!("params.{} 的 target 格式应为「段.键」：{}", key, param.target))?;
        let target_ok = match section {
            "colors" => COLOR_KEYS.contains(&target_key),
            "metrics" => METRIC_KEYS.contains(&target_key),
            "layout" => LAYOUT_KEYS.contains(&target_key),
            "motion" => MOTION_PRESETS.iter().any(|(name, _)| *name == target_key),
            _ => false,
        };
        if !target_ok {
            return Err(format!(
                "params.{} 的 target「{}」不在白名单内",
                key, param.target
            ));
        }

        let param_type = param.param_type.trim();
        if !matches!(param_type, "number" | "enum" | "color") {
            return Err(format!("params.{} 的 type 只能是 number / enum / color", key));
        }

        // 按 target 段校验取值（也校验 default/min/max/step/options）
        match section {
            "colors" => {
                if param_type != "color" {
                    return Err(format!("params.{} 指向 colors 时 type 必须是 color", key));
                }
                if !is_valid_color(&param.default) {
                    return Err(format!("params.{} 的 default 不是合法颜色：{}", key, param.default));
                }
                if param.min.is_some() || param.max.is_some() || param.step.is_some() || !param.options.is_empty()
                {
                    return Err(format!("params.{}（color）不应携带 min/max/step/options", key));
                }
            }
            "metrics" => {
                if param_type != "number" {
                    return Err(format!("params.{} 指向 metrics 时 type 必须是 number", key));
                }
                validate_number_param(&param, key, 0.0, 999.0)?;
            }
            "layout" => {
                match target_key {
                    "density" => {
                        if param_type != "enum" {
                            return Err(format!("params.{} 指向 layout.density 时 type 必须是 enum", key));
                        }
                        validate_enum_param(&param, key, &DENSITY_PRESETS)?;
                    }
                    _ => {
                        if param_type != "number" {
                            return Err(format!("params.{} 指向 layout 尺寸键时 type 必须是 number", key));
                        }
                        let (min, max) = LAYOUT_PX_RANGES
                            .iter()
                            .find(|(name, _, _)| *name == target_key)
                            .map(|(_, min, max)| (*min, *max))
                            .unwrap_or((0.0, 999.0));
                        validate_number_param(&param, key, min, max)?;
                    }
                }
            }
            "motion" => {
                if param_type != "enum" {
                    return Err(format!("params.{} 指向 motion 时 type 必须是 enum", key));
                }
                let presets = MOTION_PRESETS
                    .iter()
                    .find(|(name, _)| *name == target_key)
                    .map(|(_, presets)| *presets)
                    .unwrap_or(&[]);
                validate_enum_param(&param, key, presets)?;
            }
            _ => unreachable!(),
        }

        clean.push(ParamPayload {
            key: key.to_string(),
            label: label.to_string(),
            desc: desc.to_string(),
            param_type: param_type.to_string(),
            target: format!("{}.{}", section, target_key),
            default: param.default.trim().to_string(),
            min: param.min.map(|s| s.trim().to_string()),
            max: param.max.map(|s| s.trim().to_string()),
            step: param.step.map(|s| s.trim().to_string()),
            options: param.options.iter().map(|s| s.trim().to_string()).collect(),
        });
    }
    Ok(clean)
}

fn validate_number_param(
    param: &ParamPayload,
    key: &str,
    min: f64,
    max: f64,
) -> Result<(), String> {
    let default = metric_in_range(&param.default, min, max)
        .ok_or_else(|| format!("params.{} 的 default 必须是 {}px~{}px 的「数字+px」", key, min, max))?;
    let low = match &param.min {
        Some(raw) => metric_in_range(raw, min, max)
            .ok_or_else(|| format!("params.{} 的 min 不合法：{}", key, raw))?,
        None => min,
    };
    let high = match &param.max {
        Some(raw) => metric_in_range(raw, min, max)
            .ok_or_else(|| format!("params.{} 的 max 不合法：{}", key, raw))?,
        None => max,
    };
    if low >= high {
        return Err(format!("params.{} 的 min 必须小于 max", key));
    }
    if default < low || default > high {
        return Err(format!("params.{} 的 default 必须落在 min~max 之间", key));
    }
    if let Some(step) = &param.step {
        let step_value = metric_in_range(step, 0.0, max)
            .ok_or_else(|| format!("params.{} 的 step 不合法：{}", key, step))?;
        if step_value <= 0.0 {
            return Err(format!("params.{} 的 step 必须大于 0", key));
        }
    }
    if !param.options.is_empty() {
        return Err(format!("params.{}（number）不应携带 options", key));
    }
    Ok(())
}

fn validate_enum_param(
    param: &ParamPayload,
    key: &str,
    presets: &[&str],
) -> Result<(), String> {
    if param.options.is_empty() || param.options.len() > MAX_PARAM_OPTIONS {
        return Err(format!(
            "params.{} 的 options 必须为 2~{} 项",
            key, MAX_PARAM_OPTIONS
        ));
    }
    for option in &param.options {
        if !presets.contains(&option.as_str()) {
            return Err(format!(
                "params.{} 的选项「{}」不在预设内，可选：{}",
                key,
                option,
                presets.join(" / ")
            ));
        }
        if FORBIDDEN_SNIPPETS.iter().any(|s| option.contains(s)) {
            return Err(format!("params.{} 的选项含禁止片段", key));
        }
    }
    if !param.options.iter().any(|o| o.trim() == param.default.trim()) {
        return Err(format!("params.{} 的 default 必须在 options 之内", key));
    }
    if param.min.is_some() || param.max.is_some() || param.step.is_some() {
        return Err(format!("params.{}（enum）不应携带 min/max/step", key));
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
            "layout",
            "components",
            "params",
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

    payload.layout = validate_layout(&theme.layout)?;
    if let Some(components) = &theme.components {
        payload.components = validate_components(components)?;
    }
    if let Some(params) = &theme.params {
        payload.params = validate_params(params)?;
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
