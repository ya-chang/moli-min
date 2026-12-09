// character:list / active / create / switch / update / delete / share-export / share-import
// 删除真实移除 config.yaml，不存在时返回 Err，绝不静默失败。
// 分享包（.xuyu-share）：人设 + 头像 + 提示词包内容；provider/model/apiKey/baseUrl 绝不外带。

use serde_json::{json, Value};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

use crate::commands::avatar;
use crate::plugin;
use crate::store::character_store;
use crate::store::{json_store, share_pack};

fn to_value(config: &character_store::CharacterConfig) -> Result<Value, String> {
    serde_json::to_value(config).map_err(|error| error.to_string())
}

fn required_id(params: &Value) -> Result<String, String> {
    params
        .get("id")
        .or_else(|| params.get("characterId"))
        .and_then(Value::as_str)
        .map(|value| value.to_string())
        .ok_or_else(|| "缺少角色 id".to_string())
}

#[tauri::command]
pub async fn character_list() -> Result<Vec<Value>, String> {
    character_store::manager()
        .list()?
        .iter()
        .map(to_value)
        .collect()
}

#[tauri::command]
pub async fn character_active() -> Result<Value, String> {
    match character_store::manager().active()? {
        Some(config) => to_value(&config),
        None => Ok(Value::Null),
    }
}

#[tauri::command]
pub async fn character_create(params: Value) -> Result<Value, String> {
    let config = character_store::manager().create(&params)?;
    to_value(&config)
}

#[tauri::command]
pub async fn character_switch(params: Value) -> Result<bool, String> {
    character_store::manager().switch(&required_id(&params)?)
}

#[tauri::command]
pub async fn character_update(params: Value) -> Result<Value, String> {
    let id = required_id(&params)?;
    let updates = params.get("updates").cloned().unwrap_or(json!({}));
    let config = character_store::manager().update(&id, &updates)?;
    to_value(&config)
}

#[tauri::command]
pub async fn character_delete(params: Value) -> Result<bool, String> {
    character_store::manager().delete(&required_id(&params)?)
}

/// 导出角色分享包 `.xuyu-share`（zip = share.json）。
/// 只带人设/头像/提示词包内容，绝不把 provider、model、baseUrl、apiKey 带出去。
#[tauri::command]
pub async fn character_share_export(app: AppHandle, params: Value) -> Result<Value, String> {
    let id = required_id(&params)?;
    let config = character_store::manager()
        .get(&id)?
        .ok_or_else(|| "角色不存在".to_string())?;

    // 头像优先取头像文件（图片），没有就退回 config 里的 emoji
    let avatar_data = avatar::avatar_data_url(&id).or_else(|| {
        let fallback = config.avatar.trim();
        if fallback.is_empty() {
            None
        } else {
            Some(fallback.to_string())
        }
    });

    // 提示词包内容：按 config.prompt_packs 的 id 从插件清单里取 prompt 载荷
    let plugins = plugin::list_plugins()?;
    let mut packs = Vec::new();
    for pack_id in &config.prompt_packs {
        if let Some(payload) = plugins
            .iter()
            .find(|item| item.id == *pack_id)
            .and_then(|item| item.prompt.clone())
        {
            packs.push(payload);
        }
    }

    let data = share_pack::ShareCharacter {
        name: config.name.clone(),
        avatar: avatar_data,
        persona: config.persona.clone(),
        traits: config.traits.clone(),
        catchphrase: config.catchphrase.clone(),
        prompt_packs: packs,
    };
    let bytes = share_pack::build_share_zip(&data)?;

    let suggested = params
        .get("fileName")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(&config.name)
        .to_string();
    let (sender, receiver) = tokio::sync::oneshot::channel::<Option<tauri_plugin_dialog::FilePath>>();
    app.dialog()
        .file()
        .set_title("导出角色分享包")
        .set_file_name(format!("{}.xuyu-share", suggested))
        .add_filter("絮语角色分享包", &["xuyu-share"])
        .save_file(move |chosen| {
            let _ = sender.send(chosen);
        });
    let chosen = receiver
        .await
        .map_err(|error| error.to_string())?
        .ok_or_else(|| "已取消导出".to_string())?;
    let path = chosen
        .into_path()
        .map_err(|error| format!("导出路径无效：{}", error))?;
    std::fs::write(&path, &bytes).map_err(|error| format!("写入分享包失败：{}", error))?;
    Ok(json!({ "path": path.to_string_lossy() }))
}

/// 导入角色分享包 `.xuyu-share`：校验通过后创建新角色 + 还原提示词包与头像。
/// 导入的角色不会带入任何服务商配置，走默认 provider/model，由用户自行设置。
#[tauri::command]
pub async fn character_share_import(app: AppHandle) -> Result<Value, String> {
    let (sender, receiver) = tokio::sync::oneshot::channel::<Option<tauri_plugin_dialog::FilePath>>();
    app.dialog()
        .file()
        .set_title("选择 .xuyu-share 角色分享包")
        .add_filter("絮语角色分享包", &["xuyu-share", "zip"])
        .pick_file(move |chosen| {
            let _ = sender.send(chosen);
        });
    let chosen = receiver
        .await
        .map_err(|error| error.to_string())?
        .ok_or_else(|| "已取消导入".to_string())?;
    let path = chosen
        .into_path()
        .map_err(|error| format!("分享包路径无效：{}", error))?;
    let bytes =
        std::fs::read(&path).map_err(|error| format!("读取分享包失败：{}", error))?;
    if bytes.len() as u64 > 20 * 1024 * 1024 {
        return Err("分享包超过 20 MB，已拒绝导入".to_string());
    }
    let data = share_pack::parse_share_zip(&bytes)?;

    // 1) 还原提示词包（每个包成为可编辑的本地包）
    let mut pack_ids: Vec<String> = Vec::new();
    for pack in &data.prompt_packs {
        let info = plugin::create_local_pack(&pack.name, &pack.rules, pack.order)?;
        pack_ids.push(info.id);
    }

    // 2) 创建角色：图片头像先用 emoji 兜底，随后落盘 + 写 kv，与新建角色同一条路径
    let avatar_value = data.avatar.clone().unwrap_or_else(|| "🌸".to_string());
    let image_avatar = avatar_value.starts_with("data:image");
    let created = character_store::manager().create(&json!({
        "name": data.name,
        "avatar": if image_avatar { "🌸" } else { avatar_value.as_str() },
        "persona": data.persona,
        "traits": data.traits,
        "catchphrase": data.catchphrase,
        "promptPacks": pack_ids,
    }))?;
    if image_avatar && avatar::write_data_url(&created.id, &avatar_value).is_ok() {
        let _ = json_store::set_kv(
            &format!("char-avatar-{}", created.id),
            &json!(avatar_value),
        );
    }

    Ok(json!({
        "id": created.id,
        "name": created.name,
        "promptPackCount": pack_ids.len(),
    }))
}
