// 朋友圈动态命令（1.6.0 一期）：时间线查询 / 手动发布 / 删除。
// 一期只有「用户手动发布」（以「我」或角色身份模拟发动态），AI 不自主发；点赞/评论留后续。
// 动态逻辑全在 moments_store。

use serde_json::Value;

use crate::store::moments_store;

/// 动态列表（最新在前）
#[tauri::command]
pub async fn moments_list() -> Result<Value, String> {
    let entries = tokio::task::spawn_blocking(moments_store::list)
        .await
        .map_err(|error| error.to_string())?;
    Ok(serde_json::to_value(&entries).map_err(|error| error.to_string())?)
}

/// 发布一条动态：authorName + authorAvatar + content + images（dataUrl，≤9 张）。
/// 返回更新后的列表。
#[tauri::command]
pub async fn moments_publish(params: Value) -> Result<Value, String> {
    let author_name = params
        .get("authorName")
        .and_then(Value::as_str)
        .ok_or_else(|| "缺少参数 authorName".to_string())?
        .to_string();
    let author_avatar = params
        .get("authorAvatar")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let content = params
        .get("content")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let images: Vec<String> = params
        .get("images")
        .and_then(Value::as_array)
        .map(|list| {
            list.iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    let entries = tokio::task::spawn_blocking(move || {
        moments_store::publish(&author_name, &author_avatar, &content, images)
    })
    .await
    .map_err(|error| error.to_string())??;
    Ok(serde_json::to_value(&entries).map_err(|error| error.to_string())?)
}

/// 按 id 删除一条动态，返回更新后的列表。
#[tauri::command]
pub async fn moments_delete(params: Value) -> Result<Value, String> {
    let id = params
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| "缺少参数 id".to_string())?
        .to_string();
    let entries = tokio::task::spawn_blocking(move || moments_store::delete(&id))
        .await
        .map_err(|error| error.to_string())??;
    Ok(serde_json::to_value(&entries).map_err(|error| error.to_string())?)
}
