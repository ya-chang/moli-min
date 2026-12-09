// avatar:load / avatar:save：base64 dataUrl ↔ app_data_dir/avatars/<id>.<ext>

use base64::Engine;
use serde_json::{json, Value};
use std::fs;
use std::path::Path;

use crate::store::paths;

pub(crate) fn parse_data_url(data_url: &str) -> Option<(String, String)> {
    let rest = data_url.strip_prefix("data:image/")?;
    let separator = rest.find(";base64,")?;
    let mime = &rest[..separator];
    let payload = &rest[separator + ";base64,".len()..];
    if mime.is_empty() || payload.is_empty() {
        return None;
    }
    Some((mime.to_string(), payload.to_string()))
}

/// 只接受能落成 image/* 的四种格式。
/// 审计修复：原先直接把 dataUrl 里的 mime 当扩展名拼路径，
/// `data:image/../../evil;base64,...` 会越出 avatars 目录；未知格式也会写出永不加载的文件。
fn extension_for_mime(mime: &str) -> Option<&'static str> {
    match mime.to_ascii_lowercase().as_str() {
        "png" => Some("png"),
        "jpeg" | "jpg" => Some("jpg"),
        "gif" => Some("gif"),
        "webp" => Some("webp"),
        _ => None,
    }
}

/// 把 dataUrl 落成 avatars/<safe_id>.<ext>，返回写入路径。
/// `avatar_save` 与角色配置迁移共用这一条路径，避免两套 mime/扩展名规则漂移。
pub(crate) fn write_data_url(id: &str, data_url: &str) -> Result<std::path::PathBuf, String> {
    let (mime, payload) = parse_data_url(data_url).ok_or_else(|| "无效的图片格式".to_string())?;
    let ext = extension_for_mime(&mime)
        .ok_or_else(|| format!("不支持的图片格式: {}（仅支持 png/jpeg/gif/webp）", mime))?;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(payload.as_bytes())
        .map_err(|error| format!("头像解码失败: {}", error))?;
    let path = paths::avatars_dir().join(format!("{}.{}", paths::safe_id(id), ext));
    fs::write(&path, bytes).map_err(|error| error.to_string())?;
    Ok(path)
}

/// 文件扩展名 → 回读时的 mime。审计修复：原先除 jpg 外一律标成 image/png，
/// webp/gif 头像读回来是坏图（页面空白）。
fn mime_for_ext(ext: &str) -> &'static str {
    match ext.to_ascii_lowercase().as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        _ => "image/png",
    }
}

fn find_avatar(id: &str) -> Option<(String, String)> {
    // 审计修复：id 必须经 safe_id 过滤，避免含路径分隔符时越出 avatars 目录
    let safe = paths::safe_id(id);
    for ext in ["png", "jpg", "jpeg", "gif", "webp"] {
        let path = paths::avatars_dir().join(format!("{}.{}", safe, ext));
        if path.is_file() {
            return Some((ext.to_string(), path.to_string_lossy().to_string()));
        }
    }
    None
}

/// 角色分享包导出用：把头像文件读回 dataUrl；没有头像文件时返回 None。
pub(crate) fn avatar_data_url(id: &str) -> Option<String> {
    let (ext, path) = find_avatar(id)?;
    let bytes = fs::read(Path::new(&path)).ok()?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    Some(format!("data:{};base64,{}", mime_for_ext(&ext), encoded))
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
    // 路径穿越防护：id 经 safe_id 净化后拼在 avatars 目录内，与 write_data_url 统一
    let path = write_data_url(id, data_url)?;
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
    let mime = mime_for_ext(&ext);
    let data_url = format!("data:{};base64,{}", mime, encoded);
    Ok(json!({ "success": true, "dataUrl": data_url }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn avatar_id_cannot_escape_directory() {
        // 审计修复回归：含路径分隔符的 id 必须被 safe_id 过滤
        let malicious = "../../evil";
        let safe = paths::safe_id(malicious);
        assert!(!safe.contains('/'));
        assert!(!safe.contains('\\'));
        assert_eq!(safe, "______evil");
        // 拼出的路径仍在 avatars 目录内
        let path = paths::avatars_dir().join(format!("{}.png", safe));
        assert_eq!(path.parent().unwrap(), paths::avatars_dir());
    }

    #[test]
    fn parse_data_url_rejects_invalid() {
        assert!(parse_data_url("not-a-data-url").is_none());
        assert!(parse_data_url("data:image/png;base64,").is_none());
        let (mime, payload) = parse_data_url("data:image/png;base64,aGVsbG8=").unwrap();
        assert_eq!(mime, "png");
        assert_eq!(payload, "aGVsbG8=");
    }

    /// 审计回归：dataUrl 里的 mime 来自前端，不能当扩展名直接用。
    /// 原先 `data:image/../../evil;base64,...` 会拼出 avatars 目录之外的路径。
    #[test]
    fn mime_is_whitelisted_before_becoming_extension() {
        assert_eq!(extension_for_mime("png"), Some("png"));
        assert_eq!(extension_for_mime("jpeg"), Some("jpg"));
        assert_eq!(extension_for_mime("JPG"), Some("jpg"));
        assert_eq!(extension_for_mime("webp"), Some("webp"));
        assert_eq!(extension_for_mime("gif"), Some("gif"));

        assert_eq!(extension_for_mime("../../evil"), None);
        assert_eq!(extension_for_mime("svg+xml"), None);
        assert_eq!(extension_for_mime(""), None);
        // 拼路径时绝不会出现分隔符
        for mime in ["png", "jpeg", "gif", "webp"] {
            let ext = extension_for_mime(mime).unwrap();
            assert!(!ext.contains('/') && !ext.contains('\\') && !ext.contains(".."));
        }
    }

    /// 审计回归：回读时的 mime 必须跟扩展名一致，否则 webp/gif 头像在页面里是空白。
    #[test]
    fn stored_extension_maps_back_to_correct_mime() {
        assert_eq!(mime_for_ext("png"), "image/png");
        assert_eq!(mime_for_ext("jpg"), "image/jpeg");
        assert_eq!(mime_for_ext("jpeg"), "image/jpeg");
        assert_eq!(mime_for_ext("gif"), "image/gif");
        assert_eq!(mime_for_ext("webp"), "image/webp");
        assert_eq!(mime_for_ext("JPEG"), "image/jpeg");
    }
}
