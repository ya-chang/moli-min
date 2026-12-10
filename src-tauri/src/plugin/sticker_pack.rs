// sticker-pack 插件子类型（1.5.0）：sticker.json 解析与校验。
//
// 机制参考 dsh-nekowhale-stickers（Apache-2.0）：标签随包离线分发、运行时纯文本检索，
// 只借鉴机制，不使用其素材；本文件为原创实现。
//
// 包结构：
//   plugin.json   type: "sticker-pack", entry: { "stickerPack": "sticker.json" }
//   sticker.json  { name, description?, stickers: [ { file, name, emotion[], scene[], keywords[], group? } ] }
//   图片文件      根目录扁平或 assets/ 一层（白名单 png/jpg/jpeg/webp/gif，单图 ≤ 2 MB）

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::Path;

use super::{mime_for_extension, validate_rel_asset_path};

const MAX_STICKERS: usize = 60;
const MAX_TAG_LEN: usize = 12;
const MAX_TAGS: usize = 10;
const IMAGE_EXTS: [&str; 5] = ["png", "jpg", "jpeg", "webp", "gif"];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct StickerItem {
    /// 包内图片相对路径
    pub file: String,
    pub name: String,
    #[serde(default)]
    pub emotion: Vec<String>,
    #[serde(default)]
    pub scene: Vec<String>,
    #[serde(default)]
    pub keywords: Vec<String>,
    #[serde(default)]
    pub group: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickerPackPayload {
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub stickers: Vec<StickerItem>,
}

fn clean_tags(values: &[String]) -> Result<Vec<String>, String> {
    let mut out: Vec<String> = Vec::new();
    for value in values {
        let trimmed = value.trim();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.chars().count() > MAX_TAG_LEN {
            return Err(format!("标签「{}」过长（最多 {} 字）", trimmed, MAX_TAG_LEN));
        }
        if !out.iter().any(|item| item == trimmed) {
            out.push(trimmed.to_string());
        }
        if out.len() > MAX_TAGS {
            return Err(format!("单张贴纸标签最多 {} 个", MAX_TAGS));
        }
    }
    Ok(out)
}

pub fn parse_and_validate(text: &str) -> Result<StickerPackPayload, String> {
    let value: Value =
        serde_json::from_str(text).map_err(|error| format!("sticker.json 不是合法 JSON：{}", error))?;
    let object = value
        .as_object()
        .ok_or_else(|| "sticker.json 必须是 JSON 对象".to_string())?;
    for key in object.keys() {
        if !["name", "description", "stickers"].contains(&key.as_str()) {
            return Err(format!("sticker.json 不支持字段「{}」", key));
        }
    }
    let payload: StickerPackPayload = serde_json::from_value(value)
        .map_err(|error| format!("sticker.json 结构不正确：{}", error))?;

    let name = payload.name.trim();
    if name.is_empty() || name.chars().count() > 40 {
        return Err("表情包名称必须为 1~40 个字符".to_string());
    }
    if payload.stickers.is_empty() {
        return Err("sticker.json 里至少要有一张贴纸".to_string());
    }
    if payload.stickers.len() > MAX_STICKERS {
        return Err(format!("贴纸数量超过上限（{}）", MAX_STICKERS));
    }
    let mut seen_files: Vec<String> = Vec::new();
    for item in &payload.stickers {
        validate_rel_asset_path(&item.file)?;
        let ext = item
            .file
            .rsplit_once('.')
            .map(|(_, ext)| ext.to_ascii_lowercase())
            .unwrap_or_default();
        if !IMAGE_EXTS.contains(&ext.as_str()) {
            return Err(format!("贴纸只支持 png / jpg / webp / gif，实际为 {}", item.file));
        }
        if seen_files.contains(&item.file) {
            return Err(format!("sticker.json 里图片重复：{}", item.file));
        }
        seen_files.push(item.file.clone());
        let sticker_name = item.name.trim();
        if sticker_name.is_empty() || sticker_name.chars().count() > 20 {
            return Err(format!("贴纸「{}」名称必须为 1~20 个字符", item.file));
        }
        clean_tags(&item.emotion)?;
        clean_tags(&item.scene)?;
        clean_tags(&item.keywords)?;
    }
    Ok(payload)
}

/// 校验图片文件真实存在且不超限（与 theme::validate_asset_paths 同思路）
pub fn validate_asset_paths(text: &str, dir: &Path) -> Result<(), String> {
    let payload = parse_and_validate(text)?;
    for item in &payload.stickers {
        let rel = validate_rel_asset_path(&item.file)?;
        let full = dir.join(&rel);
        let meta = fs::metadata(&full).map_err(|_| format!("贴纸图片不存在：{}", item.file))?;
        if !meta.is_file() {
            return Err(format!("贴纸图片不是文件：{}", item.file));
        }
        if meta.len() == 0 {
            return Err(format!("贴纸图片是空文件：{}", item.file));
        }
        if meta.len() > super::MAX_IMAGE_BYTES {
            return Err(format!(
                "贴纸图片 {} 超过 2 MB 上限（实际 {:.1} MB）",
                item.file,
                meta.len() as f64 / 1024.0 / 1024.0
            ));
        }
    }
    Ok(())
}

/// 安装时导入 sticker_store 的素材元组：(name, bytes, mime, emotion, scene, keywords, group)
pub fn import_items(
    text: &str,
    dir: &Path,
) -> Result<Vec<(String, Vec<u8>, String, Vec<String>, Vec<String>, Vec<String>, String)>, String> {
    let payload = parse_and_validate(text)?;
    let mut items = Vec::new();
    for item in &payload.stickers {
        let rel = validate_rel_asset_path(&item.file)?;
        let bytes = fs::read(dir.join(&rel)).map_err(|error| format!("读取 {} 失败：{}", item.file, error))?;
        if bytes.len() as u64 > super::MAX_IMAGE_BYTES {
            return Err(format!("贴纸图片 {} 超过 2 MB 上限", item.file));
        }
        let ext = item
            .file
            .rsplit_once('.')
            .map(|(_, ext)| ext.to_ascii_lowercase())
            .unwrap_or_default();
        let mime = mime_for_extension(&ext).ok_or_else(|| format!("贴纸格式不受支持：{}", item.file))?;
        items.push((
            item.name.trim().to_string(),
            bytes,
            mime.to_string(),
            clean_tags(&item.emotion)?,
            clean_tags(&item.scene)?,
            clean_tags(&item.keywords)?,
            item.group.trim().to_string(),
        ));
    }
    Ok(items)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn valid_pack_parses_with_tags() {
        let text = r#"{
            "name": "云朵精灵",
            "description": "内置同款",
            "stickers": [
                { "file": "happy.png", "name": "开心", "emotion": ["开心"], "scene": ["庆祝"], "keywords": ["耶"], "group": "日常" }
            ]
        }"#;
        let payload = parse_and_validate(text).unwrap();
        assert_eq!(payload.stickers[0].emotion, vec!["开心".to_string()]);
        assert_eq!(payload.stickers[0].group, "日常");
    }

    #[test]
    fn invalid_packs_rejected() {
        // 未知字段
        assert!(parse_and_validate(r#"{"name":"x","stickers":[{"file":"a.png","name":"a"}],"evil":1}"#).is_err());
        // 空列表
        assert!(parse_and_validate(r#"{"name":"x","stickers":[]}"#).is_err());
        // 路径穿越
        assert!(parse_and_validate(
            r#"{"name":"x","stickers":[{"file":"../a.png","name":"a"}]}"#
        )
        .is_err());
        // 非图片扩展名
        assert!(parse_and_validate(
            r#"{"name":"x","stickers":[{"file":"a.js","name":"a"}]}"#
        )
        .is_err());
        // 图片重复
        assert!(parse_and_validate(
            r#"{"name":"x","stickers":[{"file":"a.png","name":"a"},{"file":"a.png","name":"b"}]}"#
        )
        .is_err());
        // 标签过长
        assert!(parse_and_validate(
            r#"{"name":"x","stickers":[{"file":"a.png","name":"a","emotion":["一二三四五六七八九十一二三"]}]}"#
        )
        .is_err());
    }
}
