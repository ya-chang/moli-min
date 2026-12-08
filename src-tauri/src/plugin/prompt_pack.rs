// 提示词包解析与校验。
// prompt.json = { name, rules, order }；rules 允许字符串或字符串数组，统一拼成一段文本。
// 规则文本只当数据用，不参与任何代码执行。

use serde::Deserialize;
use serde::Serialize;
use serde_json::Value;

const MAX_RULES_CHARS: usize = 20_000;
const MAX_NAME_CHARS: usize = 60;

#[derive(Debug, Clone, Serialize, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PromptPackPayload {
    pub name: String,
    pub rules: String,
    pub order: i32,
}

#[derive(Debug, Deserialize)]
struct PromptFile {
    #[serde(default)]
    name: String,
    #[serde(default)]
    rules: Option<Value>,
    #[serde(default)]
    order: Option<i32>,
    #[serde(default)]
    #[allow(dead_code)]
    description: Option<String>,
}

fn join_rules(value: &Value) -> Result<String, String> {
    match value {
        Value::String(text) => Ok(text.trim().to_string()),
        Value::Array(items) => {
            let mut lines: Vec<String> = Vec::new();
            for item in items {
                let Some(text) = item.as_str() else {
                    return Err("prompt.json 的 rules 数组里只能放字符串".to_string());
                };
                let trimmed = text.trim();
                if !trimmed.is_empty() {
                    lines.push(trimmed.to_string());
                }
            }
            Ok(lines.join("\n"))
        }
        _ => Err("prompt.json 的 rules 必须是字符串或字符串数组".to_string()),
    }
}

pub fn parse_and_validate(text: &str) -> Result<PromptPackPayload, String> {
    let value: Value = serde_json::from_str(text)
        .map_err(|error| format!("prompt.json 不是合法 JSON：{}", error))?;
    let Some(map) = value.as_object() else {
        return Err("prompt.json 必须是 JSON 对象".to_string());
    };
    for key in map.keys() {
        if !["name", "rules", "order", "description"].contains(&key.as_str()) {
            return Err(format!("prompt.json 不支持字段「{}」", key));
        }
    }
    let file: PromptFile =
        serde_json::from_value(value).map_err(|error| format!("prompt.json 结构不正确：{}", error))?;
    let name = file.name.trim().to_string();
    if name.is_empty() || name.chars().count() > MAX_NAME_CHARS {
        return Err(format!("提示词包名称必须为 1~{} 个字符", MAX_NAME_CHARS));
    }
    let rules = join_rules(file.rules.as_ref().unwrap_or(&Value::Null))?;
    if rules.is_empty() {
        return Err("提示词包内容不能为空".to_string());
    }
    if rules.chars().count() > MAX_RULES_CHARS {
        return Err(format!(
            "提示词包内容过长（{} 字符），上限 {}",
            rules.chars().count(),
            MAX_RULES_CHARS
        ));
    }
    Ok(PromptPackPayload {
        name,
        rules,
        order: file.order.unwrap_or(0),
    })
}

pub fn to_json(payload: &PromptPackPayload) -> Value {
    serde_json::json!({
        "name": payload.name,
        "rules": payload.rules,
        "order": payload.order
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_rules_as_array_and_joins_with_newlines() {
        let payload = parse_and_validate(
            r#"{ "name": "傲娇补丁", "rules": ["不许直接说喜欢", "但可以嘴硬"], "order": 10 }"#,
        )
        .unwrap();
        assert_eq!(payload.rules, "不许直接说喜欢\n但可以嘴硬");
        assert_eq!(payload.order, 10);
    }

    #[test]
    fn rejects_empty_rules_and_unknown_fields() {
        assert!(parse_and_validate(r#"{ "name": "空", "rules": [] }"#).is_err());
        assert!(parse_and_validate(r#"{ "name": "x", "rules": "y", "css": "z" }"#).is_err());
        assert!(parse_and_validate("not json").is_err());
    }
}
