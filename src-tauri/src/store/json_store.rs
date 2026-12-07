// JSON 文件读写：settings / kv / chat:history 全部经此模块，与 Electron 版 kvStore.ts 对齐。

use serde::de::DeserializeOwned;
use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::io;
use std::path::Path;

pub fn read<T: DeserializeOwned + Default>(path: &Path) -> T {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice::<T>(&bytes).unwrap_or_default(),
        Err(_) => T::default(),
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
    fs::write(path, text)
}

pub fn get_settings() -> Value {
    read_value(&crate::store::paths::settings_path())
}

pub fn update_settings(patch: &Value) -> Result<Value, String> {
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
    let store = read_value(&crate::store::paths::kv_path());
    store.get(key).cloned().unwrap_or(Value::Null)
}

pub fn set_kv(key: &str, value: &Value) -> Result<bool, String> {
    let mut store = read_value(&crate::store::paths::kv_path());
    if !store.is_object() {
        store = Value::Object(serde_json::Map::new());
    }
    if let Some(map) = store.as_object_mut() {
        map.insert(key.to_string(), value.clone());
    }
    write(&crate::store::paths::kv_path(), &store).map_err(|error| error.to_string())?;
    Ok(true)
}

pub fn load_history(character_id: &str) -> Vec<Value> {
    read::<Vec<Value>>(&crate::store::paths::history_path(character_id))
}

pub fn save_history(character_id: &str, messages: &[Value]) -> Result<bool, String> {
    write(&crate::store::paths::history_path(character_id), &messages)
        .map_err(|error| error.to_string())?;
    Ok(true)
}
