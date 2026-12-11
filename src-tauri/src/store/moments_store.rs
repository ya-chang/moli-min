// 朋友圈动态（1.6.0 一期）：时间线持久化，微信式手动发动态。
// 一期只有「用户手动发布」（以「我」或角色身份模拟），AI 不自主发；点赞/评论留后续。
//
// 规则：
// 1. 发布：文字与图片至少有一样；图片 ≤ 9 张，单张 dataUrl ≤ 2.8M 字符（约 2MB）。
// 2. 只增不改，最多 200 条滚动裁剪（删最旧）。
// 3. 删除：按 id 删一条（前端只给自己看的动态提供删除入口）。

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

use crate::store::json_store;

pub const MAX_MOMENTS: usize = 200;
pub const MAX_IMAGES: usize = 9;
/// 单张图片 dataUrl 字符数上限（约 2MB 二进制）
pub const MAX_IMAGE_CHARS: usize = 2_800_000;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MomentEntry {
    pub id: String,
    pub author_name: String,
    pub author_avatar: String,
    pub content: String,
    /// 图片 dataUrl 列表
    pub images: Vec<String>,
    pub created_at: u64,
}

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_secs())
        .unwrap_or(0)
}

fn now_nanos() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_nanos())
        .unwrap_or(0)
}

fn path_in(root: &Path) -> PathBuf {
    root.join("moments.json")
}

/// 动态列表（最新在前）
pub fn list_in(root: &Path) -> Vec<MomentEntry> {
    json_store::read(&path_in(root))
}

fn save_in(root: &Path, entries: &Vec<MomentEntry>) -> Result<(), String> {
    if let Some(parent) = path_in(root).parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    json_store::write(&path_in(root), entries).map_err(|error| error.to_string())
}

/// 发布一条动态，返回更新后的列表（最新在前）。
pub fn publish_in(
    root: &Path,
    author_name: &str,
    author_avatar: &str,
    content: &str,
    images: Vec<String>,
) -> Result<Vec<MomentEntry>, String> {
    let name = author_name.trim();
    if name.is_empty() {
        return Err("发布者昵称不能为空".to_string());
    }
    let content = content.trim().to_string();
    if content.is_empty() && images.is_empty() {
        return Err("文字和图片至少要有一样".to_string());
    }
    if images.len() > MAX_IMAGES {
        return Err(format!("图片最多 {} 张", MAX_IMAGES));
    }
    for image in &images {
        if !image.starts_with("data:image/") {
            return Err("图片必须是 dataUrl 图片".to_string());
        }
        if image.len() > MAX_IMAGE_CHARS {
            return Err("单张图片太大，请压缩后再发".to_string());
        }
    }

    let mut entries = list_in(root);
    entries.insert(
        0,
        MomentEntry {
            id: format!("mom_{}_{}", now_secs(), now_nanos() % 1_000_000),
            author_name: name.to_string(),
            author_avatar: author_avatar.trim().to_string(),
            content,
            images,
            created_at: now_secs(),
        },
    );
    if entries.len() > MAX_MOMENTS {
        entries.truncate(MAX_MOMENTS);
    }
    save_in(root, &entries)?;
    Ok(entries)
}

/// 按 id 删除一条动态，返回更新后的列表。
pub fn delete_in(root: &Path, id: &str) -> Result<Vec<MomentEntry>, String> {
    let mut entries = list_in(root);
    let before = entries.len();
    entries.retain(|entry| entry.id != id);
    if entries.len() == before {
        return Err("动态不存在".to_string());
    }
    save_in(root, &entries)?;
    Ok(entries)
}

// ---------- 非 _in 包装（生产路径） ----------

pub fn list() -> Vec<MomentEntry> {
    list_in(&paths_base())
}

pub fn publish(
    author_name: &str,
    author_avatar: &str,
    content: &str,
    images: Vec<String>,
) -> Result<Vec<MomentEntry>, String> {
    publish_in(&paths_base(), author_name, author_avatar, content, images)
}

pub fn delete(id: &str) -> Result<Vec<MomentEntry>, String> {
    delete_in(&paths_base(), id)
}

fn paths_base() -> PathBuf {
    crate::store::paths::base()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_root(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "xuyu-moments-{}-{}-{}",
            tag,
            std::process::id(),
            now_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn sample_image() -> String {
        "data:image/png;base64,aGVsbG8=".to_string()
    }

    #[test]
    fn publish_prepends_and_persists() {
        let root = temp_root("publish");
        let entries = publish_in(&root, "絮", "🌸", "第一条", vec![sample_image()]).unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].content, "第一条");
        let entries = publish_in(&root, "我", "👤", "第二条", Vec::new()).unwrap();
        assert_eq!(entries.len(), 2);
        // 最新在前
        assert_eq!(entries[0].content, "第二条");
        assert_eq!(list_in(&root), entries, "落盘后可回读");
    }

    #[test]
    fn empty_post_rejected() {
        let root = temp_root("empty");
        assert!(publish_in(&root, "我", "👤", "   ", Vec::new()).is_err());
        assert!(publish_in(&root, "  ", "👤", "有内容", Vec::new()).is_err());
    }

    #[test]
    fn image_rules_enforced() {
        let root = temp_root("images");
        let mut images = Vec::new();
        for _ in 0..(MAX_IMAGES + 1) {
            images.push(sample_image());
        }
        assert!(publish_in(&root, "我", "👤", "图太多", images).is_err());

        assert!(
            publish_in(&root, "我", "👤", "坏图", vec!["file:///etc/passwd".to_string()]).is_err(),
            "非 dataUrl 图片应拒绝"
        );

        let huge = format!("data:image/png;base64,{}", "a".repeat(MAX_IMAGE_CHARS));
        assert!(publish_in(&root, "我", "👤", "超大图", vec![huge]).is_err());
    }

    #[test]
    fn delete_by_id_and_trim_overflow() {
        let root = temp_root("delete");
        let entries = publish_in(&root, "我", "👤", "待删除", Vec::new()).unwrap();
        let id = entries[0].id.clone();
        let entries = delete_in(&root, &id).unwrap();
        assert!(entries.is_empty());
        assert!(delete_in(&root, "not-exist").is_err(), "删不存在的应报错");

        for index in 0..(MAX_MOMENTS + 5) {
            publish_in(&root, "我", "👤", &format!("第{}条", index), Vec::new()).unwrap();
        }
        assert_eq!(list_in(&root).len(), MAX_MOMENTS, "动态限长滚动裁剪");
    }
}
