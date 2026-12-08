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
    seed_from_workspace(&root);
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
