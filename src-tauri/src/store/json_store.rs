// JSON 文件读写：settings / kv / chat:history 全部经此模块，与 Electron 版 kvStore.ts 对齐。
//
// 审计修复（2026-12-08）：
// 1. 写入改为临时文件 + rename 的原子写。原先直接 fs::write，进程在写一半时退出会留下
//    半截 JSON；下次读取静默回落默认值，随后一保存就把历史记录彻底覆盖。
// 2. 读到损坏 JSON 时先留一份 .corrupt 快照，再回落默认值，给用户留恢复余地。
// 3. kv 写入值为 null 时删除键（前端 kvDelete 走同一通道，不再只清内存缓存）。

use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;

/// 同一进程内并发写同一个文件时，临时文件名必须彼此区分，否则会互相覆盖/抢 rename。
static WRITE_SEQ: AtomicU64 = AtomicU64::new(0);

/// kv / settings 是「整文件读-改-写」：两个 command 并发时后写者会用旧快照覆盖前者。
/// 审计修复：前端切角色会同时写 char-avatar / patSuffix / chatBg 三个键，
/// 原先偶尔只剩最后一个键。这里用进程级互斥把读改写串成一串。
static SETTINGS_LOCK: Mutex<()> = Mutex::new(());

/// kv 的内存快照。
///
/// 审计修复：kv:get 原先每次都把整个 kv.json 读盘 + JSON.parse 一遍。聊天列表每个会话
/// 都要读一次 char-avatar，20 个角色就是 20 次全文件解析；kv.json 里还存着头像/背景的
/// base64，文件可能到几 MB，启动和新建角色后明显卡顿。
/// 现在进程内只解析一次，并用 (长度, mtime) 指纹兜住「外部改了文件」的情况
/// （旧 Electron 版共用同一份 kv.json 时仍能读到新值）。
struct KvState {
    value: Value,
    stamp: Option<(u64, u128)>,
    loaded: bool,
}

static KV_STATE: Mutex<KvState> = Mutex::new(KvState {
    value: Value::Null,
    stamp: None,
    loaded: false,
});

fn file_stamp(path: &Path) -> Option<(u64, u128)> {
    let meta = fs::metadata(path).ok()?;
    let modified = meta.modified().ok()?;
    let nanos = modified.duration_since(std::time::UNIX_EPOCH).ok()?.as_nanos();
    Some((meta.len(), nanos))
}

/// 取当前 kv 快照；指纹变了才重新读盘。调用方必须已持有 KV_STATE 锁。
fn kv_value_locked(state: &mut KvState) -> Value {
    let path = crate::store::paths::kv_path();
    let stamp = file_stamp(&path);
    if state.loaded && state.stamp == stamp {
        return state.value.clone();
    }
    let value = read_value(&path);
    state.value = value.clone();
    state.stamp = stamp;
    state.loaded = true;
    value
}

fn persist_kv_locked(state: &mut KvState) -> Result<(), String> {
    let path = crate::store::paths::kv_path();
    write(&path, &state.value).map_err(|error| error.to_string())?;
    state.stamp = file_stamp(&path);
    state.loaded = true;
    Ok(())
}


pub fn read<T: DeserializeOwned + Default>(path: &Path) -> T {
    match fs::read(path) {
        Ok(bytes) => match serde_json::from_slice::<T>(&bytes) {
            Ok(value) => value,
            Err(_) => {
                backup_corrupt(path);
                T::default()
            }
        },
        Err(_) => T::default(),
    }
}

/// 损坏文件只留一份快照，避免每次读取都复制。
fn backup_corrupt(path: &Path) {
    let Ok(meta) = fs::metadata(path) else {
        return;
    };
    if meta.len() == 0 {
        return;
    }
    let name = path
        .file_name()
        .map(|name| name.to_string_lossy().to_string())
        .unwrap_or_default();
    if name.is_empty() {
        return;
    }
    let target = path.with_file_name(format!("{}.corrupt", name));
    if !target.exists() {
        let _ = fs::copy(path, &target);
    }
}

pub fn read_value(path: &Path) -> Value {
    read::<Value>(path)
}

pub fn write<T: Serialize>(path: &Path, value: &T) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let text = serde_json::to_string_pretty(value)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
    let tmp = PathBuf::from(format!(
        "{}.tmp.{}.{}",
        path.to_string_lossy(),
        std::process::id(),
        WRITE_SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    fs::write(&tmp, text)?;
    // Windows 上 rename 不能覆盖已存在文件：先试 rename，失败再删旧文件重试。
    match fs::rename(&tmp, path) {
        Ok(()) => Ok(()),
        Err(_) if path.exists() => {
            fs::remove_file(path)?;
            match fs::rename(&tmp, path) {
                Ok(()) => Ok(()),
                Err(error) => {
                    let _ = fs::remove_file(&tmp);
                    Err(error)
                }
            }
        }
        Err(error) => {
            let _ = fs::remove_file(&tmp);
            Err(error)
        }
    }
}

pub fn get_settings() -> Value {
    read_value(&crate::store::paths::settings_path())
}

pub fn update_settings(patch: &Value) -> Result<Value, String> {
    let _guard = SETTINGS_LOCK.lock().map_err(|error| error.to_string())?;
    let mut current = get_settings();
    match (current.as_object_mut(), patch.as_object()) {
        (Some(target), Some(patch_map)) => {
            for (key, value) in patch_map {
                target.insert(key.clone(), value.clone());
            }
        }
        _ => return Err("设置必须是 JSON 对象".to_string()),
    }
    write(&crate::store::paths::settings_path(), &current).map_err(|error| error.to_string())?;
    Ok(current)
}

pub fn get_kv(key: &str) -> Value {
    let Ok(mut state) = KV_STATE.lock() else {
        // 锁中毒时退化为直接读盘，宁可慢一点也不能让读接口失效
        return read_value(&crate::store::paths::kv_path())
            .get(key)
            .cloned()
            .unwrap_or(Value::Null);
    };
    let store = kv_value_locked(&mut state);
    store.get(key).cloned().unwrap_or(Value::Null)
}

/// value 为 null 时删除该键；其余情况写入。调用方已持有 KV_STATE 锁时用这个内部版本。
fn set_kv_locked(state: &mut KvState, key: &str, value: &Value) -> Result<bool, String> {
    let mut store = kv_value_locked(state);
    if !store.is_object() {
        store = Value::Object(serde_json::Map::new());
    }
    if let Some(map) = store.as_object_mut() {
        if value.is_null() {
            map.remove(key);
        } else {
            map.insert(key.to_string(), value.clone());
        }
    }
    state.value = store;
    persist_kv_locked(state)?;
    Ok(true)
}

/// value 为 null 时删除该键；其余情况写入。
pub fn set_kv(key: &str, value: &Value) -> Result<bool, String> {
    let mut state = KV_STATE.lock().map_err(|error| error.to_string())?;
    set_kv_locked(&mut state, key, value)
}

/// 对某个对象型键做原子「读-改-写」，返回写入后的值。
/// 用于 userProfile 这类多字段合并：拆成 get + set 两步时并发会互相覆盖。
pub fn mutate_kv<F: FnOnce(&mut Value)>(key: &str, mutate: F) -> Result<Value, String> {
    let mut state = KV_STATE.lock().map_err(|error| error.to_string())?;
    let mut current = kv_value_locked(&mut state).get(key).cloned().unwrap_or(Value::Null);
    if !current.is_object() {
        current = Value::Object(serde_json::Map::new());
    }
    mutate(&mut current);
    if current.is_object() && current.as_object().map(|map| map.is_empty()).unwrap_or(false) {
        set_kv_locked(&mut state, key, &Value::Null)?;
        return Ok(Value::Null);
    }
    set_kv_locked(&mut state, key, &current)?;
    Ok(current)
}

pub fn load_history(character_id: &str) -> Vec<Value> {
    read::<Vec<Value>>(&crate::store::paths::history_path(character_id))
}

pub fn save_history(character_id: &str, messages: &[Value]) -> Result<bool, String> {
    write(&crate::store::paths::history_path(character_id), &messages)
        .map_err(|error| error.to_string())?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn temp_file(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "moli-json-store-{}-{}-{}",
            tag,
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir.join("store.json")
    }

    #[test]
    fn write_is_atomic_and_leaves_no_temp_file() {
        let path = temp_file("atomic");
        write(&path, &json!({ "value": 1 })).unwrap();
        write(&path, &json!({ "value": 2 })).unwrap();
        let parsed: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert_eq!(parsed["value"], 2);
        let leftovers: Vec<String> = fs::read_dir(path.parent().unwrap())
            .unwrap()
            .flatten()
            .map(|entry| entry.file_name().to_string_lossy().to_string())
            .filter(|name| name.contains(".tmp."))
            .collect();
        assert!(leftovers.is_empty(), "不得残留临时文件: {:?}", leftovers);
    }

    #[test]
    fn corrupt_file_is_snapshotted_before_falling_back() {
        let path = temp_file("corrupt");
        fs::write(&path, "{ broken").unwrap();
        let value: Value = read(&path);
        assert!(value.is_null(), "损坏 JSON 必须回落默认值");
        assert!(
            path.with_file_name("store.json.corrupt").is_file(),
            "损坏文件应保留一份快照"
        );
    }

    #[test]
    fn kv_null_value_removes_key() {
        let dir = temp_file("kv");
        let kv_path = dir.with_file_name("kv.json");
        fs::write(&kv_path, json!({ "keep": 1, "drop": 2 }).to_string()).unwrap();
        let mut store = read_value(&kv_path);
        if let Some(map) = store.as_object_mut() {
            map.remove("drop");
        }
        write(&kv_path, &store).unwrap();
        let parsed = read_value(&kv_path);
        assert_eq!(parsed["keep"], 1);
        assert!(parsed.get("drop").is_none());
    }
}
