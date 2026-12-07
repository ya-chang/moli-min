// 前端 5 个硬编码通道：
// emoji:get-config / emoji:update-config → KV 键 emoji.<id>.config
// notification:settings-updated → KV 键 notification.settings（真持久化）
// test-notification → tauri plugin-notification 真发系统通知

use serde_json::{json, Value};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tauri_plugin_notification::NotificationExt;

use crate::engine::stubs;
use crate::store::json_store;

#[tauri::command]
pub async fn emoji_get_config(id: String) -> Result<Value, String> {
    let key = stubs::emoji_config_storage_key(&id);
    let stored = json_store::get_kv(&key);
    if stored.is_object() {
        Ok(stored)
    } else {
        Ok(json!({ "frequencyMode": "follow_user" }))
    }
}

#[tauri::command]
pub async fn emoji_update_config(id: String, config: Value) -> Result<Value, String> {
    let key = stubs::emoji_config_storage_key(&id);
    json_store::set_kv(&key, &config)?;
    Ok(config)
}

#[tauri::command]
pub async fn notification_settings_updated(settings: Value) -> Result<bool, String> {
    json_store::set_kv("notification.settings", &settings)
}

#[tauri::command]
pub async fn test_notification(app: AppHandle, params: Value) -> Result<bool, String> {
    let character_name = params
        .get("characterName")
        .and_then(Value::as_str)
        .unwrap_or("Moli");
    let content = params
        .get("content")
        .and_then(Value::as_str)
        .unwrap_or("测试消息");
    app.notification()
        .builder()
        .title(format!("{} 的消息", character_name))
        .body(content)
        .show()
        .map_err(|error| format!("通知发送失败: {}", error))?;
    let _ = app.emit("notification:show", &params);
    let hide_app = app.clone();
    tokio::spawn(async move {
        tokio::time::sleep(Duration::from_secs(5)).await;
        let _ = hide_app.emit("notification:hide", json!({}));
    });
    Ok(true)
}

#[tauri::command]
pub async fn notification_clicked(payload: Value) -> Result<bool, String> {
    let _ = payload;
    Ok(true)
}

#[tauri::command]
pub async fn notification_hidden(payload: Value) -> Result<bool, String> {
    let _ = payload;
    Ok(true)
}
