// avatar:load / avatar:save：base64 dataUrl ↔ app_data_dir/avatars/<id>.<ext>

use base64::Engine;
use serde_json::{json, Value};
use std::fs;
use std::path::Path;

use crate::store::paths;

fn parse_data_url(data_url: &str) -> Option<(String, String)> {
    let rest = data_url.strip_prefix("data:image/")?;
    let separator = rest.find(";base64,")?;
    let mime = &rest[..separator];
    let payload = &rest[separator + ";base64,".len()..];
    if mime.is_empty() || payload.is_empty() {
        return None;
    }
    Some((mime.to_string(), payload.to_string()))
}

fn find_avatar(id: &str) -> Option<(String, String)> {
    for ext in ["png", "jpg", "jpeg", "gif", "webp"] {
        let path = paths::avatars_dir().join(format!("{}.{}", id, ext));
        if path.is_file() {
            return Some((ext.to_string(), path.to_string_lossy().to_string()));
        }
    }
    None
}

#[tauri::command]
pub async fn avatar_save(params: Value) -> Result<Value, String> {
    let id = params
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| "缺少头像 id".to_string())?;
    let data_url = params
        .get("dataUrl")
        .and_then(Value::as_str)
        .ok_or_else(|| "缺少头像数据".to_string())?;
    let (mime, payload) = parse_data_url(data_url).ok_or_else(|| "无效的图片格式".to_string())?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(payload.as_bytes())
        .map_err(|error| format!("头像解码失败: {}", error))?;
    let ext = if mime == "jpeg" { "jpg" } else { mime.as_str() };
    let dir = paths::avatars_dir();
    let path = dir.join(format!("{}.{}", id, ext));
    fs::write(&path, bytes).map_err(|error| error.to_string())?;
    Ok(json!({ "success": true, "path": path.to_string_lossy() }))
}

#[tauri::command]
pub async fn avatar_load(params: Value) -> Result<Value, String> {
    let id = params
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| "缺少头像 id".to_string())?;
    let (ext, path) = find_avatar(id).ok_or_else(|| "头像文件不存在".to_string())?;
    let bytes = fs::read(Path::new(&path)).map_err(|error| error.to_string())?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    let mime = if ext == "jpg" {
        "image/jpeg"
    } else {
        "image/png"
    };
    let data_url = format!("data:{};base64,{}", mime, encoded);
    Ok(json!({ "success": true, "dataUrl": data_url }))
}
