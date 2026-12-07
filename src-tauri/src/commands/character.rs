// character:list / active / create / switch / update / delete
// 删除真实移除 config.yaml，不存在时返回 Err，绝不静默失败。

use serde_json::{json, Value};

use crate::store::character_store;

fn to_value(config: &character_store::CharacterConfig) -> Result<Value, String> {
    serde_json::to_value(config).map_err(|error| error.to_string())
}

fn required_id(params: &Value) -> Result<String, String> {
    params
        .get("id")
        .or_else(|| params.get("characterId"))
        .and_then(Value::as_str)
        .map(|value| value.to_string())
        .ok_or_else(|| "缺少角色 id".to_string())
}

#[tauri::command]
pub async fn character_list() -> Result<Vec<Value>, String> {
    character_store::manager()
        .list()?
        .iter()
        .map(to_value)
        .collect()
}

#[tauri::command]
pub async fn character_active() -> Result<Value, String> {
    match character_store::manager().active()? {
        Some(config) => to_value(&config),
        None => Ok(Value::Null),
    }
}

#[tauri::command]
pub async fn character_create(params: Value) -> Result<Value, String> {
    let config = character_store::manager().create(&params)?;
    to_value(&config)
}

#[tauri::command]
pub async fn character_switch(params: Value) -> Result<bool, String> {
    character_store::manager().switch(&required_id(&params)?)
}

#[tauri::command]
pub async fn character_update(params: Value) -> Result<Value, String> {
    let id = required_id(&params)?;
    let updates = params.get("updates").cloned().unwrap_or(json!({}));
    let config = character_store::manager().update(&id, &updates)?;
    to_value(&config)
}

#[tauri::command]
pub async fn character_delete(params: Value) -> Result<bool, String> {
    character_store::manager().delete(&required_id(&params)?)
}
