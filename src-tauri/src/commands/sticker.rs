// 表情图库命令（1.5.0）：列表 / 上传（手动打标）/ 改标签 / 删除 / 检索 / 设置 / 使用留痕。
// 校验与落盘全在 sticker_store，这里只做参数解析与错误包装。
// 硬规则：禁止任何自动/视觉打标 —— 标签只能由用户或插件包显式给出。

use serde_json::{json, Value};

use crate::engine::humanizer::Rng;
use crate::store::sticker_store;

fn strings(params: &Value, key: &str) -> Vec<String> {
    params
        .get(key)
        .and_then(Value::as_array)
        .map(|list| {
            list.iter()
                .filter_map(Value::as_str)
                .map(|value| value.to_string())
                .collect()
        })
        .unwrap_or_default()
}

/// 全量列表（含 dataUrl 与设置），表情面板一次拿完。
#[tauri::command]
pub async fn sticker_list() -> Result<Value, String> {
    sticker_store::seed_builtin();
    Ok(sticker_store::full_listing())
}

/// 用户上传（手动打标；标签可为空——能存但检索不到）。
#[tauri::command]
pub async fn sticker_add(params: Value) -> Result<Value, String> {
    let name = params.get("name").and_then(Value::as_str).unwrap_or("");
    let data_url = params
        .get("dataUrl")
        .and_then(Value::as_str)
        .ok_or_else(|| "缺少参数 dataUrl".to_string())?;
    let group = params.get("group").and_then(Value::as_str).unwrap_or("");
    let entry = tokio::task::spawn_blocking({
        let data_url = data_url.to_string();
        let name = name.to_string();
        let emotion = strings(&params, "emotion");
        let scene = strings(&params, "scene");
        let keywords = strings(&params, "keywords");
        let group = group.to_string();
        move || sticker_store::add_user(&name, &data_url, &emotion, &scene, &keywords, &group)
    })
    .await
    .map_err(|error| format!("保存任务失败：{}", error))??;
    serde_json::to_value(entry).map_err(|error| error.to_string())
}

/// 改标签 / 改名 / 改分组（含插件包导入的贴纸，导入即用、可改）。
#[tauri::command]
pub async fn sticker_update(params: Value) -> Result<Value, String> {
    let id = params
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| "缺少参数 id".to_string())?;
    let patch = sticker_store::StickerPatch {
        name: params.get("name").and_then(Value::as_str).map(String::from),
        emotion: params.get("emotion").and_then(Value::as_array).map(|_| strings(&params, "emotion")),
        scene: params.get("scene").and_then(Value::as_array).map(|_| strings(&params, "scene")),
        keywords: params.get("keywords").and_then(Value::as_array).map(|_| strings(&params, "keywords")),
        group: params.get("group").and_then(Value::as_str).map(String::from),
    };
    let entry = tokio::task::spawn_blocking({
        let id = id.to_string();
        move || sticker_store::update(&id, &patch)
    })
    .await
    .map_err(|error| format!("保存任务失败：{}", error))??;
    serde_json::to_value(entry).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn sticker_delete(params: Value) -> Result<Value, String> {
    let id = params
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| "缺少参数 id".to_string())?;
    let removed = tokio::task::spawn_blocking({
        let id = id.to_string();
        move || sticker_store::delete(&id)
    })
    .await
    .map_err(|error| format!("删除任务失败：{}", error))??;
    Ok(json!({ "ok": removed }))
}

/// 纯文本检索：情绪/场景/关键词打分 + 随机去重（dsh 思路，不看图）。
#[tauri::command]
pub async fn sticker_search(params: Value) -> Result<Value, String> {
    let query = params
        .get("query")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let query_for_task = query.clone();
    let mut rng = Rng::new();
    let ranked = tokio::task::spawn_blocking(move || sticker_store::search(&query_for_task, &mut rng))
        .await
        .map_err(|error| format!("检索任务失败：{}", error))?;
    let hits: Vec<Value> = ranked
        .iter()
        .filter(|entry| sticker_store::score_entry(&query, entry) > 0)
        .map(|entry| json!({ "id": entry.id, "name": entry.name, "score": sticker_store::score_entry(&query, entry) }))
        .collect();
    Ok(json!({ "results": hits }))
}

/// 设置：总开关 + 发送频率三档（少/正常/多）+ 显示大小（默认 100%）。
#[tauri::command]
pub async fn sticker_settings(params: Value) -> Result<Value, String> {
    match params.as_object() {
        Some(map) if !map.is_empty() => {
            let mut settings = sticker_store::settings();
            if let Some(enabled) = params.get("enabled").and_then(Value::as_bool) {
                settings.enabled = enabled;
            }
            if let Some(mode) = params.get("frequencyMode").and_then(Value::as_str) {
                match mode {
                    "rare" | "normal" | "often" => settings.frequency_mode = mode.to_string(),
                    _ => return Err("frequencyMode 只支持 rare / normal / often".to_string()),
                }
            }
            if let Some(size) = params.get("sizePercent").and_then(Value::as_u64) {
                if !(50..=200).contains(&size) {
                    return Err("显示大小只能在 50~200% 之间".to_string());
                }
                settings.size_percent = size as u32;
            }
            tokio::task::spawn_blocking(move || sticker_store::save_settings(&settings))
                .await
                .map_err(|error| format!("保存任务失败：{}", error))??;
            serde_json::to_value(sticker_store::settings()).map_err(|error| error.to_string())
        }
        _ => serde_json::to_value(sticker_store::settings()).map_err(|error| error.to_string()),
    }
}

/// 使用留痕（最近使用置顶 / 随机去重依据）。
#[tauri::command]
pub async fn sticker_touch(params: Value) -> Result<Value, String> {
    let id = params
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| "缺少参数 id".to_string())?;
    tokio::task::spawn_blocking({
        let id = id.to_string();
        move || sticker_store::touch_usage(&id)
    })
    .await
    .map_err(|error| format!("留痕任务失败：{}", error))?;
    Ok(json!(true))
}
