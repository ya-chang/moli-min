// 统一数据路径：根为 tauri::Manager::app_data_dir()。
// 目录结构与最小版一致：global/{models.yaml,settings.json,kv.json,active_character.json}、
// characters/<id>/config.yaml、avatars/、messages/<id>.json、logs/。

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

static BASE: OnceLock<PathBuf> = OnceLock::new();

pub fn init(root_path: &Path) {
    let _ = BASE.set(root_path.to_path_buf());
    let root = base();
    let _ = fs::create_dir_all(&root);
    // v1.2.0 appId 迁移：com.moli.min → app.xuyu.desktop（NSIS 安装器先搬过一次，
    // 这里兜底覆盖免安装/绿色升级路径）。
    if let Some(parent) = root.parent() {
        migrate_from_legacy(&root, &parent.join("com.moli.min"));
    }
    seed_from_workspace(&root);
}

/// v1.2.0 appId 迁移：旧 identifier 数据目录 → 新 identifier 数据目录。
/// - 幂等：完成后写标记文件，重复启动直接跳过。
/// - 不覆盖：目标已有数据时跳过，保留两边原样。
/// - 失败保旧目录：搬移失败时旧目录原样保留，下次启动重试。
pub fn migrate_from_legacy(base: &Path, legacy: &Path) {
    let marker = base.join(".migrated-from-com.moli.min");
    if marker.exists() {
        return;
    }
    if !legacy.is_dir() {
        let _ = fs::write(&marker, b"no-legacy");
        return;
    }
    if dir_has_entries(base) {
        let _ = fs::write(&marker, b"target-not-empty");
        return;
    }
    // 新目录为空：删掉空壳后整目录 rename（同卷秒级）；失败回退逐目录复制。
    let _ = fs::remove_dir(base);
    if fs::rename(legacy, base).is_err() {
        let _ = fs::create_dir_all(base);
        copy_dir(legacy, base);
        if !dir_has_entries(base) {
            return; // 搬移失败：旧目录保留原样，下次启动重试
        }
    }
    let _ = fs::write(&marker, b"ok");
}

fn dir_has_entries(dir: &Path) -> bool {
    fs::read_dir(dir)
        .map(|mut entries| entries.next().is_some())
        .unwrap_or(false)
}

/// 开发态首次启动：把仓库内 data/ 的既有配置与角色迁移到 app_data_dir，
/// 保证“读取现有 YAML 角色配置与 models.yaml，不改格式”。
fn seed_from_workspace(base: &Path) {
    if base.join("global").join("models.yaml").exists() {
        return;
    }
    let workspace = std::env::current_dir().unwrap_or_default();
    let source = workspace.join("data");
    if !source.is_dir() {
        return;
    }
    for sub in ["global", "characters", "avatars", "messages"] {
        copy_dir(&source.join(sub), &base.join(sub));
    }
}

fn copy_dir(source: &Path, target: &Path) {
    let entries = match fs::read_dir(source) {
        Ok(entries) => entries,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        let from = entry.path();
        let to = target.join(entry.file_name());
        if from.is_dir() {
            copy_dir(&from, &to);
        } else {
            let _ = fs::create_dir_all(target);
            let _ = fs::copy(&from, &to);
        }
    }
}

pub fn base() -> PathBuf {
    BASE.get().cloned().unwrap_or_else(|| PathBuf::from("data"))
}

pub fn global_dir() -> PathBuf {
    let dir = base().join("global");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn settings_path() -> PathBuf {
    global_dir().join("settings.json")
}

pub fn kv_path() -> PathBuf {
    global_dir().join("kv.json")
}

pub fn active_character_path() -> PathBuf {
    global_dir().join("active_character.json")
}

pub fn models_path() -> PathBuf {
    global_dir().join("models.yaml")
}

pub fn characters_dir() -> PathBuf {
    let dir = base().join("characters");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn character_dir(id: &str) -> PathBuf {
    characters_dir().join(safe_id(id))
}

pub fn character_config_path(id: &str) -> PathBuf {
    character_dir(id).join("config.yaml")
}

pub fn avatars_dir() -> PathBuf {
    let dir = base().join("avatars");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn messages_dir() -> PathBuf {
    let dir = base().join("messages");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn history_path(character_id: &str) -> PathBuf {
    messages_dir().join(format!("{}.json", safe_id(character_id)))
}

pub fn logs_dir() -> PathBuf {
    let dir = base().join("logs");
    let _ = fs::create_dir_all(&dir);
    dir
}

/// 记忆系统根目录：app_data_dir()/memory/（不写项目内 data/）。
pub fn memory_dir() -> PathBuf {
    let dir = base().join("memory");
    let _ = fs::create_dir_all(&dir);
    dir
}

/// 单角色记忆目录，沿用 safe_id() 过滤角色名。
pub fn memory_character_dir(id: &str) -> PathBuf {
    let dir = memory_dir().join(safe_id(id));
    let _ = fs::create_dir_all(&dir);
    dir
}

/// 情感系统根目录：app_data_dir()/emotions/，与上游 PATHS.emotions 对齐。
pub fn emotions_dir() -> PathBuf {
    let dir = base().join("emotions");
    let _ = fs::create_dir_all(&dir);
    dir
}

/// 插件根目录：app_data_dir()/plugins/（1.1.0 插件系统）。
pub fn plugins_dir() -> PathBuf {
    let dir = base().join("plugins");
    let _ = fs::create_dir_all(&dir);
    dir
}

/// 单个插件目录：plugins/<plugin-id>/。
pub fn plugin_dir(id: &str) -> PathBuf {
    plugins_dir().join(safe_id(id))
}

/// 插件启停状态：plugins/state.json。
pub fn plugin_state_path() -> PathBuf {
    plugins_dir().join("state.json")
}

/// 全局资源目录：app_data_dir()/assets/（用户自传气泡图）。
pub fn assets_dir() -> PathBuf {
    let dir = base().join("assets");
    let _ = fs::create_dir_all(&dir);
    dir
}

/// 用户自传气泡图：assets/bubble.png（覆盖式只留一张）。
pub fn bubble_path() -> PathBuf {
    assets_dir().join("bubble.png")
}

/// 服务商覆盖表：global/provider-overrides.json。
pub fn provider_overrides_path() -> PathBuf {
    global_dir().join("provider-overrides.json")
}

/// 单角色情感状态文件：emotions/<character_id>.json。
pub fn emotion_path(id: &str) -> PathBuf {
    emotions_dir().join(format!("{}.json", safe_id(id)))
}

/// paths::init() 是否已经绑定 app_data_dir()；未绑定时记忆模块退到临时目录。
pub fn is_initialized() -> bool {
    BASE.get().is_some()
}

pub fn safe_id(id: &str) -> String {
    id.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '_' || c == '-' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_pair(name: &str) -> (PathBuf, PathBuf) {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("xuyu-paths-{}-{}", name, stamp));
        let base = root.join("app.xuyu.desktop");
        let legacy = root.join("com.moli.min");
        (base, legacy)
    }

    #[test]
    fn migrate_moves_legacy_into_empty_base() {
        let (base, legacy) = temp_pair("move");
        fs::create_dir_all(legacy.join("global")).unwrap();
        fs::write(legacy.join("global").join("kv.json"), b"{}").unwrap();
        fs::create_dir_all(&base).unwrap();

        migrate_from_legacy(&base, &legacy);

        assert!(base.join("global").join("kv.json").exists(), "数据应已搬入新目录");
        assert!(!legacy.exists(), "旧目录应已消失（整体 rename）");
        assert!(base.join(".migrated-from-com.moli.min").exists(), "幂等标记应写入");
        let _ = fs::remove_dir_all(base.parent().unwrap());
    }

    #[test]
    fn migrate_is_idempotent_after_marker() {
        let (base, legacy) = temp_pair("idem");
        fs::create_dir_all(&legacy).unwrap();
        fs::write(legacy.join("keep.txt"), b"x").unwrap();
        fs::create_dir_all(&base).unwrap();
        fs::write(base.join(".migrated-from-com.moli.min"), b"ok").unwrap();

        migrate_from_legacy(&base, &legacy);

        assert!(legacy.join("keep.txt").exists(), "标记存在时旧目录不动");
        assert!(!base.join("keep.txt").exists(), "不应搬移");
        let _ = fs::remove_dir_all(base.parent().unwrap());
    }

    #[test]
    fn migrate_keeps_both_when_target_not_empty() {
        let (base, legacy) = temp_pair("keep");
        fs::create_dir_all(&legacy).unwrap();
        fs::write(legacy.join("old.txt"), b"x").unwrap();
        fs::create_dir_all(&base).unwrap();
        fs::write(base.join("new.txt"), b"y").unwrap();

        migrate_from_legacy(&base, &legacy);

        assert!(legacy.join("old.txt").exists(), "旧目录保留");
        assert!(base.join("new.txt").exists(), "新目录数据不被覆盖");
        assert!(!base.join("old.txt").exists(), "不搬移");
        let _ = fs::remove_dir_all(base.parent().unwrap());
    }
}
